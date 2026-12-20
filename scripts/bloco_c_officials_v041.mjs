import fs from 'fs';
import zlib from 'zlib';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const OUT_DIR = `${ROOT}/data/v041_patches`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const UA = 'OpenPatchFootSim/0.4 (https://github.com/arturorestes/OpenPatch; non-commercial)';
fs.mkdirSync(OUT_DIR, { recursive: true });

const q = (db, s) => JSON.parse(execFileSync(SQLITE3, ['-json', db, s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normClub = s => norm(s).replace(/\b(fc|sc|ec|ac|cf|cd|ca|ud|sd|rc|rcd|as|us|ss|fk|sk|sv|vfl|vfb|tsg|fsv|de|do|da|dos|das|del|la|el|club|clube|futebol|futbol|football|atletico|sporting|real)\b/g, ' ').replace(/\s+/g, ' ').trim();

function initialsFromSlug(slug) {
  const parts = slug.split('-');
  if (parts.length > 1) parts.pop();
  const toks = parts.filter(t => t.length > 0 && !['da', 'de', 'do', 'dos', 'das', 'van', 'von', 'el', 'al', 'la', 'le', 'del', 'di', 'du'].includes(t));
  return toks.map(t => t[0]).join('');
}
function initialsFromName(name) {
  const toks = norm(name).split(' ').filter(t => t.length > 0 && !['da', 'de', 'do', 'dos', 'das', 'van', 'von', 'el', 'al', 'la', 'le', 'del', 'di', 'du'].includes(t));
  return toks.map(t => t[0]).join('');
}
function parseCSVLine(line) {
  const out = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
    else { if (ch === '"') inQ = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
  }
  out.push(cur); return out;
}
function isValidPersonName(nm) {
  if (!nm || !nm.includes(' ') || /\d/.test(nm) || /^Q\d+$/.test(nm)) return false;
  const parts = nm.trim().split(/\s+/);
  return parts.length >= 2 && parts.every(p => p.length >= 2 || /^[A-Z]\.?$/.test(p)) && parts[0].length >= 2 && parts[parts.length - 1].length >= 2;
}

const COMP_TO_NAT = {
  GB1: 'uk', FAC: 'uk', CGB: 'uk', GBCS: 'uk',
  ES1: 'es', CDR: 'es', SUC: 'es',
  IT1: 'it', CIT: 'it', SCI: 'it',
  L1: 'de', DFB: 'de', DFL: 'de',
  FR1: 'fr', FRCH: 'fr',
  PO1: 'pt', POBE: 'pt', POCP: 'pt', POSU: 'pt',
  NL1: 'nl', NLP: 'nl', NLSC: 'nl',
  BE1: 'be', BESC: 'be', BPO4: 'be',
  TR1: 'tr', SC1: 'sc', SFA: 'sc',
  GR1: 'gr', GRP: 'gr',
  DK1: 'dk', DKP: 'dk',
  RU1: 'ru', RUP: 'ru', RUSS: 'ru',
  UKR1: 'ua', UKRP: 'ua', UKRS: 'ua',
  A1: 'at', C1: 'ch',
  BRA1: 'br', ARG1: 'ar', COL1: 'co', MEX1: 'mx', MLS1: 'us',
  AUS1: 'au', JAP1: 'jp', KR1: 'kr', NO1: 'no', PL1: 'pl',
  RO1: 'ro', SA1: 'sa', SE1: 'se', SER1: 'rs', RSK1: 'kr',
};

const NATION_QID = {
  br: 'Q155', ar: 'Q414', co: 'Q739', uk: 'Q145', de: 'Q183', fr: 'Q142', nl: 'Q55',
  bo: 'Q750', pe: 'Q419', ve: 'Q717', ec: 'Q736', es: 'Q29', us: 'Q30', pt: 'Q45',
  py: 'Q733', cl: 'Q298', be: 'Q31', pl: 'Q36', se: 'Q34', it: 'Q38', tr: 'Q43',
  au: 'Q408', jp: 'Q17', kr: 'Q884', mx: 'Q96', uy: 'Q77', at: 'Q40', ch: 'Q39',
  dk: 'Q35', no: 'Q20', ro: 'Q218', ru: 'Q159', ua: 'Q212', gr: 'Q41', hr: 'Q224',
  rs: 'Q403', cz: 'Q213', sa: 'Q851', ae: 'Q878', eg: 'Q79', ma: 'Q1028', cn: 'Q148'
};

async function sparql(query, retries = 3) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let a = 1; a <= retries; a++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(22000) });
      if (r.status === 429 || r.status >= 500) { await new Promise(res => setTimeout(res, a * 3000)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (a === retries) throw e;
      await new Promise(res => setTimeout(res, a * 2000));
    }
  }
}

async function main() {
  // Load TM R2 games.csv.gz
  const csvText = zlib.gunzipSync(fs.readFileSync(`${ROOT}/data/ext/tm_games.csv.gz`)).toString('utf8');
  const lines = csvText.split(/\r?\n/);
  const hdr = parseCSVLine(lines[0]);
  const cComp = hdr.indexOf('competition_id'), cDate = hdr.indexOf('date'), cRef = hdr.indexOf('referee');
  const cHomeMgr = hdr.indexOf('home_club_manager_name'), cAwayMgr = hdr.indexOf('away_club_manager_name');
  const cHomeName = hdr.indexOf('home_club_name'), cAwayName = hdr.indexOf('away_club_name');

  const tmRefsByNat = new Map();
  const tmLatestMgrByNatClub = new Map(); // `${nat}|${normClub}` -> { dt, name }

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cols = parseCSVLine(lines[i]);
    const dt = cols[cDate] || '';
    const comp = cols[cComp] || '';
    const nat = COMP_TO_NAT[comp];
    if (!nat) continue;

    if (dt >= '2016-01-01') {
      const ref = (cols[cRef] || '').trim();
      if (isValidPersonName(ref)) {
        if (!tmRefsByNat.has(nat)) tmRefsByNat.set(nat, new Set());
        tmRefsByNat.get(nat).add(ref);
      }
    }

    if (dt >= '2025-10-01') {
      for (const [nmCol, mgCol] of [[cHomeName, cHomeMgr], [cAwayName, cAwayMgr]]) {
        const cn = (cols[nmCol] || '').trim();
        const mn = (cols[mgCol] || '').trim();
        const nc = normClub(cn);
        if (nc.length >= 4 && isValidPersonName(mn)) {
          const k = `${nat}|${nc}`;
          const prev = tmLatestMgrByNatClub.get(k);
          if (!prev || dt > prev.dt) tmLatestMgrByNatClub.set(k, { dt, name: mn });
        }
      }
    }
  }

  // === PART 1: MANAGERS ===
  const bm = new Map(q(BASE_DB, 'SELECT id, display_name FROM managers;').map(x => [x.id, x.display_name]));
  const mgrs = q(DB, 'SELECT m.id, m.display_name, m.nation_id, m.club_id, c.name AS club_name, c.nation_id AS club_nat FROM managers m LEFT JOIN clubs c ON c.id=m.club_id;');
  const usedMgrGlobal = new Set(mgrs.filter(m => bm.get(m.id) !== m.display_name).map(m => norm(m.display_name)));
  const unrenM = mgrs.filter(m => bm.get(m.id) === m.display_name && m.club_id);

  // Build unique club index per (nation_id, normClub)
  const clubs = q(DB, 'SELECT id, name, nation_id FROM clubs;');
  const clubSoftCounts = new Map();
  for (const c of clubs) {
    const nc = normClub(c.name);
    if (nc.length < 4) continue;
    const k = `${c.nation_id}|${nc}`;
    clubSoftCounts.set(k, (clubSoftCounts.get(k) || 0) + 1);
  }

  const mgrPatches = [];
  const patchedMgrIds = new Set();

  // 1a. TM R2 recent managers (strict nation_id + unique normClub)
  for (const m of unrenM) {
    const nc = normClub(m.club_name);
    if (nc.length < 4) continue;
    const k = `${m.club_nat}|${nc}`;
    if (clubSoftCounts.get(k) !== 1) continue;
    const hit = tmLatestMgrByNatClub.get(k);
    if (hit && !usedMgrGlobal.has(norm(hit.name))) {
      usedMgrGlobal.add(norm(hit.name));
      patchedMgrIds.add(m.id);
      mgrPatches.push({ id: m.id, real_name: hit.name, club: m.club_name, source: `tm_r2(${hit.dt})` });
    }
  }
  console.log(`Managers matched via TM R2 (strict nation+club): +${mgrPatches.length}`);

  // 1b. Wikidata P286 current head coach for remaining clubs with verified QID
  const uc = JSON.parse(fs.readFileSync(`${ROOT}/data/ultimate_clubs.json`, 'utf8'));
  const clubNameMap = new Map(clubs.map(c => [c.id, c.name]));
  const qidByClub = new Map(
    uc.filter(c => c.wikidata_qid && norm(c.real_name) === norm(clubNameMap.get(c.club_id)))
      .map(c => [c.club_id, c.wikidata_qid])
  );
  const remMgrs = unrenM.filter(m => !patchedMgrIds.has(m.id) && qidByClub.has(m.club_id));
  let wdMgrAdded = 0;

  for (let i = 0; i < remMgrs.length; i += 35) {
    const batch = remMgrs.slice(i, i + 35);
    const values = batch.map(m => `wd:${qidByClub.get(m.club_id)}`).join(' ');
    const query = `
      SELECT ?club ?coachLabel WHERE {
        VALUES ?club { ${values} }
        ?club p:P286 ?st .
        ?st ps:P286 ?coach .
        ?coach wdt:P21 wd:Q6581097 .
        FILTER NOT EXISTS { ?st pq:P582 ?end . }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,es,en,de,fr,it". }
      }
    `;
    try {
      const d = await sparql(query);
      const byQid = new Map();
      for (const b of d.results.bindings) {
        const cq = b.club.value.split('/').pop();
        const nm = (b.coachLabel?.value || '').trim();
        if (!isValidPersonName(nm)) continue;
        if (!byQid.has(cq)) byQid.set(cq, []);
        byQid.get(cq).push(nm);
      }
      for (const m of batch) {
        const cands = [...new Set(byQid.get(qidByClub.get(m.club_id)) || [])];
        if (cands.length === 1 && !usedMgrGlobal.has(norm(cands[0]))) {
          usedMgrGlobal.add(norm(cands[0]));
          patchedMgrIds.add(m.id);
          mgrPatches.push({ id: m.id, real_name: cands[0], club: m.club_name, source: 'wikidata_p286' });
          wdMgrAdded++;
        }
      }
    } catch (e) { console.log(`  WD P286 err: ${e.message}`); }
    await new Promise(r => setTimeout(r, 800));
  }
  console.log(`Managers matched via Wikidata P286: +${wdMgrAdded} (Total new managers: +${mgrPatches.length})`);

  // === PART 2: REFEREES ===
  const br = new Map(q(BASE_DB, 'SELECT id, name FROM referees;').map(r => [r.id, r.name]));
  const refs = q(DB, 'SELECT id, name, nation_id, birth_date FROM referees;');
  const usedRefPairs = new Set(refs.filter(r => br.get(r.id) !== r.name).map(r => `${norm(r.name)}|${r.nation_id}`));
  const unrenR = refs.filter(r => br.get(r.id) === r.name);
  const refPatches = [];
  const patchedRefIds = new Set();

  // 2a. Expanded TM R2 referees (strict 1:1 initials + nation)
  for (const r of unrenR) {
    const pool = tmRefsByNat.get(r.nation_id);
    if (!pool) continue;
    const ini = initialsFromSlug(r.id);
    if (ini.length < 2) continue;
    const cands = [...pool].filter(nm => initialsFromName(nm) === ini && !usedRefPairs.has(`${norm(nm)}|${r.nation_id}`));
    if (cands.length === 1) {
      usedRefPairs.add(`${norm(cands[0])}|${r.nation_id}`);
      patchedRefIds.add(r.id);
      refPatches.push({ id: r.id, real_name: cands[0], nation_id: r.nation_id, source: 'tm_r2_games' });
    }
  }
  console.log(`\nReferees matched via TM R2 (expanded comps): +${refPatches.length}`);

  // 2b. Wikidata SPARQL (male Q859528, dob >= 1966) by country
  const remRefs = unrenR.filter(r => !patchedRefIds.has(r.id));
  const refNats = [...new Set(remRefs.map(r => r.nation_id).filter(n => NATION_QID[n]))];
  let wdRefAdded = 0;

  for (const nat of refNats) {
    const cQid = NATION_QID[nat];
    const query = `
      SELECT DISTINCT ?p ?pLabel ?dob WHERE {
        ?p wdt:P106 wd:Q859528 ;
           wdt:P27 wd:${cQid} ;
           wdt:P21 wd:Q6581097 ;
           wdt:P569 ?dob .
        FILTER(YEAR(?dob) >= 1966)
        SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,es,en,fr,de,it,nl". }
      }
    `;
    try {
      const d = await sparql(query);
      const pool = new Set();
      for (const b of d.results.bindings) {
        const nm = (b.pLabel?.value || '').trim();
        if (isValidPersonName(nm)) pool.add(nm);
      }
      let natHits = 0;
      for (const r of remRefs.filter(x => x.nation_id === nat)) {
        const ini = initialsFromSlug(r.id);
        if (ini.length < 2) continue;
        const cands = [...pool].filter(nm => initialsFromName(nm) === ini && !usedRefPairs.has(`${norm(nm)}|${nat}`));
        if (cands.length === 1) {
          usedRefPairs.add(`${norm(cands[0])}|${nat}`);
          patchedRefIds.add(r.id);
          refPatches.push({ id: r.id, real_name: cands[0], nation_id: nat, source: 'wikidata_q859528' });
          wdRefAdded++;
          natHits++;
        }
      }
      if (natHits > 0) console.log(`  [${nat}] WD male>=1966 pool=${pool.size} -> +${natHits}`);
    } catch (e) { console.log(`  [${nat}] WD ref err: ${e.message}`); }
    await new Promise(r => setTimeout(r, 700));
  }
  console.log(`Referees matched via Wikidata Q859528: +${wdRefAdded} (Total new referees: +${refPatches.length})`);

  fs.writeFileSync(`${OUT_DIR}/managers_v041_patch.json`, JSON.stringify(mgrPatches, null, 2));
  fs.writeFileSync(`${OUT_DIR}/referees_v041_patch.json`, JSON.stringify(refPatches, null, 2));
}

main().catch(console.error);
