import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function slugTokens(id) {
  const clean = id.replace(/-(?:[a-z]{2}(?:_[a-z]{2,3})?)$/, '');
  return clean.split('-').filter(t => t.length > 0 && !/^\d+$/.test(t));
}
function nameTokens(name) {
  return norm(name).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
}
function strictInitialsMatch(idSlug, fictName, realName) {
  const sToks = slugTokens(idSlug);
  const fToks = nameTokens(fictName);
  const rToks = nameTokens(realName);
  if (rToks.length < 2) return false;
  const r1 = rToks[0][0], rLast = rToks[rToks.length - 1][0];
  const fOk = fToks.length >= 2 && fToks[0][0] === r1 && fToks[fToks.length - 1][0] === rLast;
  const sOk = sToks.length >= 2 && sToks[0][0] === r1 && sToks[sToks.length - 1][0] === rLast;
  return fOk && sOk;
}

// Fast country QID map for top football nations (covers >90% of managers in FootSim!)
const NATION_QID = {
  br: 'Q155', ar: 'Q414', es: 'Q29', it: 'Q38', de: 'Q183', fr: 'Q142',
  uk: 'Q145', sc: 'Q145', wa: 'Q145', ni: 'Q145', pt: 'Q45', nl: 'Q55',
  be: 'Q31', co: 'Q739', uy: 'Q77', cl: 'Q298', pe: 'Q419', ec: 'Q736',
  py: 'Q733', ve: 'Q717', bo: 'Q750', mx: 'Q96', us: 'Q30', tr: 'Q43',
  pl: 'Q36', se: 'Q34', dk: 'Q35', no: 'Q20', ch: 'Q39', at: 'Q40',
  hr: 'Q224', rs: 'Q403', ro: 'Q218', cz: 'Q213', gr: 'Q41', kr: 'Q884',
  jp: 'Q17', cn: 'Q148', au: 'Q408', sa: 'Q851', ie: 'Q27',
};

async function sparql(query, retries = 3) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let a = 1; a <= retries; a++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' },
        signal: AbortSignal.timeout(25000)
      });
      if (res.status === 429 || res.status >= 500) { await new Promise(r => setTimeout(r, a * 2500)); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return JSON.parse(await res.text());
    } catch (e) {
      if (a === retries) throw e;
      await new Promise(r => setTimeout(r, a * 1500));
    }
  }
}

async function run() {
  const allMgrs = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    ATTACH DATABASE '${DATA}/base.db' AS base;
    SELECT d.id, d.display_name, b.display_name AS base_name, d.birth_date, d.nation_id, d.club_id, d.reputation
    FROM main.managers d JOIN base.managers b ON b.id = d.id;
  `], { encoding: 'utf8' }));

  const usedMgrNames = new Set();
  const unrenamed = [];
  for (const m of allMgrs) {
    if (m.display_name !== m.base_name) usedMgrNames.add(norm(m.display_name));
    else if (m.birth_date && NATION_QID[m.nation_id]) unrenamed.push(m);
  }
  const uniqueCountryQids = Array.from(new Set(unrenamed.map(m => NATION_QID[m.nation_id])));
  console.log(`Unrenamed managers in ${uniqueCountryQids.length} mapped countries: ${unrenamed.length}`);

  const wdByCountryYear = new Map(); // "QID|YYYY" -> Array<{ qid, name, dob }>
  for (let i = 0; i < uniqueCountryQids.length; i++) {
    const cQid = uniqueCountryQids[i];
    const q = `
      SELECT DISTINCT ?p ?pLabel ?dob WHERE {
        ?p wdt:P106 wd:Q628099 ;
           wdt:P27 wd:${cQid} ;
           wdt:P569 ?dob .
        FILTER(YEAR(?dob) >= 1952 && YEAR(?dob) <= 1998)
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es,fr,de,it". }
      }
    `;
    try {
      const data = await sparql(q);
      const seen = new Set();
      for (const b of data.results.bindings) {
        const qid = b.p.value.split('/').pop();
        if (seen.has(qid)) continue;
        seen.add(qid);
        const name = b.pLabel?.value || '';
        if (!name || /^Q\d+$/.test(name)) continue;
        const dob = b.dob.value.slice(0, 10);
        const k = `${cQid}|${dob.slice(0, 4)}`;
        if (!wdByCountryYear.has(k)) wdByCountryYear.set(k, []);
        wdByCountryYear.get(k).push({ qid, name, dob });
      }
      if ((i + 1) % 10 === 0) console.log(`  Queried ${i + 1}/${uniqueCountryQids.length} countries...`);
    } catch (e) {
      console.log(`  Country ${cQid} err: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 200));
  }

  unrenamed.sort((a, b) => (b.reputation || 0) - (a.reputation || 0));
  const patch = [];
  for (const m of unrenamed) {
    const cQid = NATION_QID[m.nation_id];
    const yr = m.birth_date.slice(0, 4);
    const cands = (wdByCountryYear.get(`${cQid}|${yr}`) || []).filter(c => !usedMgrNames.has(norm(c.name)));

    const exactDobHits = cands.filter(c => c.dob === m.birth_date && strictInitialsMatch(m.id, m.base_name, c.name));
    let winner = null, src = null;
    if (exactDobHits.length === 1) {
      winner = exactDobHits[0];
      src = 'wd_mgr_exact_dob';
    } else {
      const yrHits = cands.filter(c => strictInitialsMatch(m.id, m.base_name, c.name));
      if (yrHits.length === 1) {
        winner = yrHits[0];
        src = 'wd_mgr_year_unique';
      }
    }

    if (winner) {
      usedMgrNames.add(norm(winner.name));
      patch.push({
        id: m.id,
        club_id: m.club_id,
        fictional_name: m.base_name,
        real_name: winner.name,
        birth_date: m.birth_date,
        wd_dob: winner.dob,
        source: src
      });
    }
  }

  console.log(`\n=== MANAGER BOOST RESULTS ===`);
  console.log(`NEW MANAGERS RENAMED: +${patch.length}`);
  console.log('Sample 15:');
  for (const x of patch.slice(0, 15)) {
    console.log(`  [${x.source}] ${x.fictional_name} -> ${x.real_name} (fs:${x.birth_date} / wd:${x.wd_dob})`);
  }

  fs.mkdirSync(`${DATA}/v09_patches`, { recursive: true });
  fs.writeFileSync(`${DATA}/v09_patches/managers_v09_patch.json`, JSON.stringify(patch, null, 2));
}

run().catch(console.error);
