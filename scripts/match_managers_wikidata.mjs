import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';

function mapNationToIso2(nationId) {
  const n = (nationId || '').toLowerCase();
  if (['uk', 'sc', 'wa', 'ni'].includes(n)) return 'GB';
  if (n === 'ge_nat') return 'GE';
  if (n === 'ne_nat') return 'NE';
  if (n === 'ni_ca') return 'NI';
  return n.toUpperCase();
}
function stripAccents(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function getInitials(name) {
  const parts = stripAccents(name).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['', ''];
  if (parts.length === 1) return [parts[0][0] || '', ''];
  return [parts[0][0] || '', parts[parts.length - 1][0] || ''];
}
function scoreName(fictional, real) {
  const [f1, f2] = getInitials(fictional);
  const [r1, r2] = getInitials(real);
  let score = 0;
  if (f1 && r1 && f1 === r1) score += 3;
  if (f2 && r2 && f2 === r2) score += 3;
  const fWords = fictional.trim().split(/\s+/).length;
  const rWords = real.trim().split(/\s+/).length;
  if (fWords === 1 && rWords === 1 && f1 === r1) score += 3;
  return score;
}

async function sparql(query, retries = 3) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' },
        signal: AbortSignal.timeout(25000)
      });
      if (res.status === 429 || res.status >= 500) {
        await new Promise(r => setTimeout(r, attempt * 3000));
        continue;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return JSON.parse(await res.text());
    } catch (e) {
      if (attempt === retries) throw e;
      await new Promise(r => setTimeout(r, attempt * 2000));
    }
  }
}

async function run() {
  const matched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_managers.json`, 'utf8'));
  const unmatched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_unmatched_managers.json`, 'utf8'));

  const uniqueDobs = Array.from(new Set(unmatched.map(m => m.birth_date).filter(Boolean)));
  console.log(`Querying Wikidata Q628099 (football managers) for ${uniqueDobs.length} unique DOBs...`);

  const byDob = new Map();
  const batchSize = 30;
  for (let i = 0; i < uniqueDobs.length; i += batchSize) {
    const batch = uniqueDobs.slice(i, i + batchSize);
    const values = batch.map(d => `"${d}T00:00:00Z"^^xsd:dateTime`).join(' ');
    const query = `
      SELECT DISTINCT ?person ?personLabel ?dob ?iso WHERE {
        VALUES ?dob { ${values} }
        ?person wdt:P569 ?dob ;
                wdt:P106 wd:Q628099 .
        OPTIONAL { ?person wdt:P27/wdt:P297 ?iso . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    try {
      const data = await sparql(query);
      const byKey = new Map();
      for (const b of data.results.bindings) {
        const dob = b.dob.value.slice(0, 10);
        const qid = b.person.value.split('/').pop();
        const name = b.personLabel?.value || '';
        if (!name || /^Q\d+$/.test(name)) continue;
        const iso = b.iso?.value || '';
        const k = `${dob}|${qid}`;
        if (!byKey.has(k)) byKey.set(k, { qid, name, dob, isos: iso ? [iso] : [] });
        else if (iso && !byKey.get(k).isos.includes(iso)) byKey.get(k).isos.push(iso);
      }
      for (const obj of byKey.values()) {
        if (!byDob.has(obj.dob)) byDob.set(obj.dob, []);
        byDob.get(obj.dob).push(obj);
      }
    } catch (e) {
      console.log(`  Batch ${Math.floor(i / batchSize) + 1} err: ${e.message}`);
    }
    if ((Math.floor(i / batchSize) + 1) % 10 === 0) {
      console.log(`  Done ${Math.floor(i / batchSize) + 1}/${Math.ceil(uniqueDobs.length / batchSize)} batches...`);
    }
    await new Promise(r => setTimeout(r, 250));
  }

  let added = 0;
  const stillUnmatched = [];
  for (const m of unmatched) {
    const iso = mapNationToIso2(m.nation_id);
    const cands = (byDob.get(m.birth_date) || []).filter(c => c.isos.includes(iso));
    if (cands.length > 0) {
      const scored = cands.map(c => ({ c, sc: scoreName(m.display_name, c.name) }))
        .sort((a, b) => b.sc - a.sc);
      const best = scored[0];
      const second = scored[1];
      if (best.sc >= 6 || (best.sc >= 3 && (!second || best.sc - second.sc >= 3))) {
        matched.push({ id: m.id, real_name: best.c.name, fictional_name: m.display_name, source: 'wd_mgr_dob' });
        added++;
        continue;
      }
    }
    stillUnmatched.push(m);
  }

  console.log(`\nWikidata Q628099 added: +${added} managers`);
  console.log(`TOTAL MANAGERS MATCHED: ${matched.length} / ${matched.length + stillUnmatched.length} (${((matched.length / (matched.length + stillUnmatched.length)) * 100).toFixed(1)}%)`);
  console.log('Sample 10 newly matched managers:');
  for (const x of matched.filter(x => x.source === 'wd_mgr_dob').slice(0, 10)) {
    console.log(`  ${x.fictional_name} -> ${x.real_name}`);
  }

  fs.writeFileSync(`${DATA}/ultimate_managers.json`, JSON.stringify(matched, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_managers.json`, JSON.stringify(stillUnmatched, null, 2));
}

run().catch(console.error);
