import fs from 'fs';

const BASE = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data';
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CACHE_PATH = `${BASE}/wd_dob_cache.json`;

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

function scoreNameMatch(fictional, real) {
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

async function sparql(query, retries = 4) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' },
        signal: AbortSignal.timeout(30000)
      });
      if (res.status === 429 || res.status >= 500) {
        console.log(` [HTTP ${res.status}, retry ${attempt}]`);
        await new Promise(r => setTimeout(r, attempt * 3500));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(await res.text());
    } catch (err) {
      console.log(` [err: ${err.message}, retry ${attempt}]`);
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, attempt * 2500));
    }
  }
}

async function fetchDobs(dobs, occupationQid, cache, label) {
  const batchSize = 25;
  for (let i = 0; i < dobs.length; i += batchSize) {
    const batch = dobs.slice(i, i + batchSize);
    const values = batch.map(d => `"${d}T00:00:00Z"^^xsd:dateTime`).join(' ');
    const query = `
      SELECT DISTINCT ?person ?personLabel ?dob ?iso ?img WHERE {
        VALUES ?dob { ${values} }
        ?person wdt:P569 ?dob ;
                wdt:P106 wd:${occupationQid} ;
                wdt:P21 wd:Q6581097 .
        OPTIONAL { ?person wdt:P27/wdt:P297 ?iso . }
        OPTIONAL { ?person wdt:P18 ?img . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    process.stdout.write(`${label} batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(dobs.length / batchSize)}... `);
    try {
      const data = await sparql(query);
      console.log(`${data.results.bindings.length} rows`);
      for (const d of batch) if (!cache[d]) cache[d] = [];
      const byKey = new Map();
      for (const b of data.results.bindings) {
        const dob = b.dob.value.slice(0, 10);
        const qid = b.person.value.split('/').pop();
        const name = b.personLabel?.value || '';
        if (!name || /^Q\d+$/.test(name)) continue;
        const iso = b.iso?.value || '';
        const img = b.img?.value || null;
        const k = `${dob}|${qid}`;
        if (!byKey.has(k)) {
          byKey.set(k, { qid, name, dob, isos: iso ? [iso] : [], img });
        } else {
          const obj = byKey.get(k);
          if (iso && !obj.isos.includes(iso)) obj.isos.push(iso);
          if (!obj.img && img) obj.img = img;
        }
      }
      for (const obj of byKey.values()) {
        if (!cache[obj.dob]) cache[obj.dob] = [];
        if (!cache[obj.dob].some(x => x.qid === obj.qid)) {
          cache[obj.dob].push(obj);
        }
      }
      fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
    } catch (e) {
      console.log(`SKIPPED batch due to: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 250));
  }
}

async function run() {
  const unmatchedPlayers = JSON.parse(fs.readFileSync(`${BASE}/pass1_unmatched_players.json`, 'utf8'));
  const unmatchedManagers = JSON.parse(fs.readFileSync(`${BASE}/pass1_unmatched_managers.json`, 'utf8'));

  let cache = {};
  if (fs.existsSync(CACHE_PATH)) {
    cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
  }

  const playerDobs = Array.from(new Set(unmatchedPlayers.map(p => p.birth_date).filter(Boolean))).filter(d => !cache[d]);
  const mgrDobs = Array.from(new Set(unmatchedManagers.map(m => m.birth_date).filter(Boolean))).filter(d => !cache[d]);
  console.log(`Uncached player DOBs: ${playerDobs.length}, manager DOBs: ${mgrDobs.length}`);

  if (mgrDobs.length > 0) await fetchDobs(mgrDobs, 'Q628099', cache, 'MgrDOB');
  if (playerDobs.length > 0) await fetchDobs(playerDobs, 'Q937857', cache, 'PlayerDOB');

  function matchList(items) {
    const matched = [];
    const stillUnmatched = [];
    for (const p of items) {
      const iso = mapNationToIso2(p.nation_id);
      const cands = (cache[p.birth_date] || []).filter(c => c.isos.includes(iso));
      if (cands.length > 0) {
        const scored = cands.map(c => ({ c, sc: scoreNameMatch(p.display_name, c.name) }))
          .sort((a, b) => b.sc - a.sc);
        const best = scored[0];
        if (best.sc >= 6 || (cands.length === 1 && best.sc >= 3)) {
          matched.push({
            id: p.id,
            club_id: p.club_id,
            fictional_name: p.display_name,
            real_name: best.c.name,
            birth_date: p.birth_date,
            wikidata_qid: best.c.qid,
            img: best.c.img,
            score: best.sc,
            pass: 2
          });
          continue;
        }
      }
      stillUnmatched.push(p);
    }
    return { matched, stillUnmatched };
  }

  const pRes = matchList(unmatchedPlayers);
  const mRes = matchList(unmatchedManagers);

  const p1Players = JSON.parse(fs.readFileSync(`${BASE}/pass1_matched_players.json`, 'utf8'));
  const p1Managers = JSON.parse(fs.readFileSync(`${BASE}/pass1_matched_managers.json`, 'utf8'));

  const allPlayers = [...p1Players, ...pRes.matched];
  const allManagers = [...p1Managers, ...mRes.matched];

  console.log(`\n=== COMBINED PASS 1 + PASS 2 RESULTS ===`);
  console.log(`Players matched: ${allPlayers.length} / ${allPlayers.length + pRes.stillUnmatched.length} (${((allPlayers.length / (allPlayers.length + pRes.stillUnmatched.length)) * 100).toFixed(1)}%, +${pRes.matched.length} in pass 2)`);
  console.log(`Managers matched: ${allManagers.length} / ${allManagers.length + mRes.stillUnmatched.length} (${((allManagers.length / (allManagers.length + mRes.stillUnmatched.length)) * 100).toFixed(1)}%, +${mRes.matched.length} in pass 2)`);

  fs.writeFileSync(`${BASE}/all_matched_players.json`, JSON.stringify(allPlayers, null, 2));
  fs.writeFileSync(`${BASE}/final_unmatched_players.json`, JSON.stringify(pRes.stillUnmatched, null, 2));
  fs.writeFileSync(`${BASE}/all_matched_managers.json`, JSON.stringify(allManagers, null, 2));
  fs.writeFileSync(`${BASE}/final_unmatched_managers.json`, JSON.stringify(mRes.stillUnmatched, null, 2));
}

run().catch(console.error);
