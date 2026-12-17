import fs from 'fs';
import readline from 'readline';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';

function parseCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function streamCSV(filePath, onRow) {
  const rl = readline.createInterface({ input: fs.createReadStream(filePath, { encoding: 'utf8' }), crlfDelay: Infinity });
  let header = null;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!header) { header = cols; continue; }
    onRow(cols, header);
  }
}

function stripAccents(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function cleanName(s) {
  return (s || '').replace(/\s*\(\d+\)\s*$/, '').replace(/^"+|"+$/g, '').trim();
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

const COUNTRY_ALIASES = {
  'united states': 'usa', 'united states of america': 'usa',
  'south korea': 'korea, south', 'korea republic': 'korea, south',
  'ivory coast': "cote d'ivoire", 'czech republic': 'czechia',
  'republic of ireland': 'ireland', 'bosnia and herzegovina': 'bosnia-herzegovina',
  'turkey': 'turkiye', 'türkiye': 'turkiye', 'united kingdom': 'uk',
};
function normCountry(c) {
  const s = stripAccents(c).trim();
  return COUNTRY_ALIASES[s] || s;
}
function countryMatches(extCountry, fsNation) {
  if (!extCountry || !fsNation) return false;
  const f = normCountry(fsNation);
  const parts = extCountry.split(/[\/,;]/).map(normCountry);
  if (parts.includes(f)) return true;
  if (['england', 'scotland', 'wales', 'northern ireland'].includes(f) && parts.includes('uk')) return true;
  return normCountry(extCountry).includes(f);
}

async function sparql(query) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return JSON.parse(await res.text());
}

async function run() {
  const matched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_managers.json`, 'utf8'));
  const unmatched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_unmatched_managers.json`, 'utf8'));
  const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const clubQidById = new Map(clubs.filter(c => c.wikidata_qid).map(c => [c.club_id, c.wikidata_qid]));

  // 1) Query Wikidata P286/P6087 for all unmatched managers whose club has a wikidata_qid
  const targetQids = Array.from(new Set(unmatched.map(m => clubQidById.get(m.club_id)).filter(Boolean)));
  console.log(`Querying Wikidata coaches for ${targetQids.length} clubs...`);
  const wdCoachByClub = new Map();
  for (let i = 0; i < targetQids.length; i += 40) {
    const batch = targetQids.slice(i, i + 40);
    const values = batch.map(q => `wd:${q}`).join(' ');
    const q = `
      SELECT DISTINCT ?club ?person ?personLabel ?dob WHERE {
        VALUES ?club { ${values} }
        { ?club wdt:P286 ?person . } UNION { ?person wdt:P6087 ?club . }
        ?person wdt:P569 ?dob .
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    try {
      const data = await sparql(q);
      for (const b of data.results.bindings) {
        const cq = b.club.value.split('/').pop();
        const name = b.personLabel?.value || '';
        if (!name || /^Q\d+$/.test(name)) continue;
        const dob = b.dob.value.slice(0, 10);
        if (!wdCoachByClub.has(cq)) wdCoachByClub.set(cq, []);
        wdCoachByClub.get(cq).push({ name, dob });
      }
    } catch (e) {
      console.log(`  Batch ${i} err: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 250));
  }

  // 2) Also stream reep_people.csv for exact DOBs of unmatched managers (allowing slightly relaxed unique DOB+nat+1 initial)
  const neededDobs = new Set(unmatched.map(m => m.birth_date).filter(Boolean));
  const reepByDob = new Map();
  await streamCSV(`${EXT}/reep_people.csv`, (cols) => {
    const dob = (cols[5] || '').slice(0, 10);
    if (!dob || !neededDobs.has(dob)) return;
    const name = cleanName(cols[3]);
    if (!name) return;
    if (!reepByDob.has(dob)) reepByDob.set(dob, []);
    reepByDob.get(dob).push({ name, nat: cols[6], type: cols[2] });
  });

  let addedWd = 0, addedReep = 0;
  const stillUnmatched = [];
  for (const m of unmatched) {
    const cq = clubQidById.get(m.club_id);
    const wdCands = (cq ? wdCoachByClub.get(cq) : null) || [];
    const wdExact = wdCands.filter(x => x.dob === m.birth_date);
    if (wdExact.length > 0) {
      wdExact.sort((a, b) => scoreName(m.display_name, b.name) - scoreName(m.display_name, a.name));
      matched.push({ id: m.id, real_name: wdExact[0].name, fictional_name: m.display_name, source: 'wd_club_coach' });
      addedWd++;
      continue;
    }

    const rCands = (reepByDob.get(m.birth_date) || []).filter(c => countryMatches(c.nat, m.nation_name));
    if (rCands.length > 0) {
      const scored = rCands.map(c => ({ c, nSc: scoreName(m.display_name, c.name), sc: scoreName(m.display_name, c.name) + (c.type === 'manager' ? 2 : 0) }))
        .sort((a, b) => b.sc - a.sc);
      const best = scored[0];
      const second = scored[1];
      if (best.nSc >= 6 || (best.nSc >= 3 && (!second || best.sc - second.sc >= 2))) {
        matched.push({ id: m.id, real_name: best.c.name, fictional_name: m.display_name, source: 'reep_dob_relaxed' });
        addedReep++;
        continue;
      }
    }
    stillUnmatched.push(m);
  }

  console.log(`Managers added: +${addedWd} (Wikidata club coaches), +${addedReep} (REEP DOB)`);
  console.log(`TOTAL MANAGERS MATCHED: ${matched.length} / ${matched.length + stillUnmatched.length} (${((matched.length / (matched.length + stillUnmatched.length)) * 100).toFixed(1)}%)`);
  fs.writeFileSync(`${DATA}/ultimate_managers.json`, JSON.stringify(matched, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_managers.json`, JSON.stringify(stillUnmatched, null, 2));
}

run().catch(console.error);
