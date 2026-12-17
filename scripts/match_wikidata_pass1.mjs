import fs from 'fs';

const BASE = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data';
const clubs = JSON.parse(fs.readFileSync(`${BASE}/phase1_clubs_map.json`, 'utf8'));
const players = JSON.parse(fs.readFileSync(`${BASE}/phase1_players.json`, 'utf8').replace(/^\uFEFF/, ''));
const managers = JSON.parse(fs.readFileSync(`${BASE}/phase1_managers.json`, 'utf8').replace(/^\uFEFF/, ''));

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CACHE_PATH = `${BASE}/wd_club_cache.json`;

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
  if (fWords === 1 && rWords === 1 && f1 === r1) score += 2;
  return score;
}

async function sparql(query, retries = 4) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          'Accept': 'application/sparql-results+json'
        }
      });
      if (res.status === 429 || res.status >= 500) {
        const wait = attempt * 3000;
        console.log(`  Wikidata HTTP ${res.status}, retrying in ${wait}ms...`);
        await new Promise(r => setTimeout(r, wait));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return JSON.parse(text);
    } catch (err) {
      console.log(`  Attempt ${attempt} error: ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, attempt * 2500));
    }
  }
}

async function run() {
  let cache = { clubs: {}, managers: {} };
  if (fs.existsSync(CACHE_PATH)) {
    cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
  }

  const uncachedClubs = clubs.filter(c => !cache.clubs[c.wikidata_qid]);
  console.log(`Clubs cached: ${clubs.length - uncachedClubs.length} / ${clubs.length}`);

  const batchSize = 5;
  for (let i = 0; i < uncachedClubs.length; i += batchSize) {
    const batch = uncachedClubs.slice(i, i + batchSize);
    const values = batch.map(c => `wd:${c.wikidata_qid}`).join(' ');
    const query = `
      SELECT DISTINCT ?club ?person ?personLabel ?dob ?img WHERE {
        VALUES ?club { ${values} }
        ?person wdt:P54 ?club .
        ?person wdt:P106 wd:Q937857 .
        ?person wdt:P569 ?dob .
        FILTER(YEAR(?dob) >= 1982)
        FILTER NOT EXISTS { ?person wdt:P21 wd:Q6581072 . }
        OPTIONAL { ?person wdt:P18 ?img . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    process.stdout.write(`Players batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(uncachedClubs.length / batchSize)}... `);
    const data = await sparql(query);
    console.log(`${data.results.bindings.length} rows`);

    for (const c of batch) cache.clubs[c.wikidata_qid] = {};
    for (const b of data.results.bindings) {
      const clubQid = b.club.value.split('/').pop();
      const personQid = b.person.value.split('/').pop();
      const name = b.personLabel?.value || '';
      if (!name || /^Q\d+$/.test(name)) continue;
      const dob = b.dob.value.slice(0, 10);
      const img = b.img?.value || null;

      const byDob = cache.clubs[clubQid];
      if (!byDob[dob]) byDob[dob] = [];
      const existing = byDob[dob].find(x => x.qid === personQid);
      if (!existing) {
        byDob[dob].push({ qid: personQid, name, dob, img });
      } else if (!existing.img && img) {
        existing.img = img;
      }
    }
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
    await new Promise(r => setTimeout(r, 350));
  }

  // Managers
  const uncachedMgrClubs = clubs.filter(c => !cache.managers[c.wikidata_qid]);
  for (let i = 0; i < uncachedMgrClubs.length; i += 15) {
    const batch = uncachedMgrClubs.slice(i, i + 15);
    const values = batch.map(c => `wd:${c.wikidata_qid}`).join(' ');
    const query = `
      SELECT DISTINCT ?club ?person ?personLabel ?dob ?img WHERE {
        VALUES ?club { ${values} }
        { ?club wdt:P286 ?person . } UNION { ?person wdt:P6087 ?club . }
        ?person wdt:P569 ?dob .
        OPTIONAL { ?person wdt:P18 ?img . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    const data = await sparql(query);
    for (const c of batch) cache.managers[c.wikidata_qid] = [];
    for (const b of data.results.bindings) {
      const clubQid = b.club.value.split('/').pop();
      const personQid = b.person.value.split('/').pop();
      const name = b.personLabel?.value || '';
      if (!name || /^Q\d+$/.test(name)) continue;
      const dob = b.dob.value.slice(0, 10);
      const img = b.img?.value || null;
      const arr = cache.managers[clubQid];
      const existing = arr.find(x => x.qid === personQid);
      if (!existing) arr.push({ qid: personQid, name, dob, img });
      else if (!existing.img && img) existing.img = img;
    }
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
    await new Promise(r => setTimeout(r, 300));
  }

  // Match players
  const clubQidById = new Map(clubs.map(c => [c.club_id, c.wikidata_qid]));
  const matchedPlayers = [];
  const unmatchedPlayers = [];

  for (const p of players) {
    const cQid = clubQidById.get(p.club_id);
    const byDob = cache.clubs[cQid] || {};
    const cands = byDob[p.birth_date] || [];
    if (cands.length > 0) {
      const sorted = [...cands].sort((a, b) => scoreNameMatch(p.display_name, b.name) - scoreNameMatch(p.display_name, a.name));
      const best = sorted[0];
      const sc = scoreNameMatch(p.display_name, best.name);
      if (sorted.length === 1 || sc >= 3) {
        matchedPlayers.push({
          id: p.id,
          club_id: p.club_id,
          fictional_name: p.display_name,
          real_name: best.name,
          birth_date: p.birth_date,
          wikidata_qid: best.qid,
          img: best.img,
          score: sc,
          pass: 1
        });
        continue;
      }
    }
    unmatchedPlayers.push(p);
  }

  // Match managers
  const matchedManagers = [];
  const unmatchedManagers = [];
  for (const m of managers) {
    const cQid = clubQidById.get(m.club_id);
    const arr = cache.managers[cQid] || [];
    const cands = arr.filter(x => x.dob === m.birth_date);
    if (cands.length > 0) {
      const sorted = [...cands].sort((a, b) => scoreNameMatch(m.display_name, b.name) - scoreNameMatch(m.display_name, a.name));
      const best = sorted[0];
      matchedManagers.push({
        id: m.id,
        club_id: m.club_id,
        fictional_name: m.display_name,
        real_name: best.name,
        birth_date: m.birth_date,
        wikidata_qid: best.qid,
        img: best.img,
        pass: 1
      });
      continue;
    }
    unmatchedManagers.push(m);
  }

  console.log(`\n=== PASS 1 RESULTS ===`);
  console.log(`Players matched: ${matchedPlayers.length} / ${players.length} (${((matchedPlayers.length / players.length) * 100).toFixed(1)}%)`);
  console.log(`Players with Wikimedia photo: ${matchedPlayers.filter(x => x.img).length}`);
  console.log(`Managers matched: ${matchedManagers.length} / ${managers.length} (${((matchedManagers.length / managers.length) * 100).toFixed(1)}%)`);
  console.log(`Sample top 15 matched players:`);
  for (const x of matchedPlayers.slice(0, 15)) {
    console.log(`  ${x.fictional_name} -> ${x.real_name} (${x.birth_date}) ${x.img ? '[IMG]' : ''}`);
  }

  fs.writeFileSync(`${BASE}/pass1_matched_players.json`, JSON.stringify(matchedPlayers, null, 2));
  fs.writeFileSync(`${BASE}/pass1_unmatched_players.json`, JSON.stringify(unmatchedPlayers, null, 2));
  fs.writeFileSync(`${BASE}/pass1_matched_managers.json`, JSON.stringify(matchedManagers, null, 2));
  fs.writeFileSync(`${BASE}/pass1_unmatched_managers.json`, JSON.stringify(unmatchedManagers, null, 2));
}

run().catch(console.error);
