import fs from 'fs';
import zlib from 'zlib';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const OUT_DIR = `${ROOT}/data/v030_patches`;
const EXT = `${ROOT}/data/ext`;
fs.mkdirSync(OUT_DIR, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function normClub(s) {
  return norm(s).replace(/\b(fc|sc|ec|ac|cf|cd|ca|ud|sd|rc|rcd|as|us|ss|fk|sk|sv|vfl|vfb|tsg|fsv|de|do|da|dos|das|del|la|el|club|clube|futebol|futbol|football|atletico|sporting|real)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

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

async function main() {
  // 0. Fix ASA de Arapiraca crest (Transfermarkt 17195)
  try {
    const r = await fetch('https://tmssl.akamaized.net/images/wappen/head/17195.png', { headers: { 'User-Agent': UA } });
    if (r.ok) {
      const tmpIn = `${ROOT}/data/tmp_v030_crests/asa_in.png`;
      const tmpOut = `${ROOT}/data/tmp_v030_crests/asa_out.png`;
      fs.writeFileSync(tmpIn, Buffer.from(await r.arrayBuffer()));
      execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpIn, '-vf', 'scale=192:192:force_original_aspect_ratio=decrease', '-frames:v', '1', tmpOut]);
      execFileSync(CWEBP, ['-q', '78', '-m', '6', '-quiet', tmpOut, '-o', `${ROOT}/assets/clubs/atletico-arapiraca-br.webp`]);
      fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut);
      console.log('Fixed ASA de Arapiraca transparent crest!');
    }
  } catch {}

  // === PART A: ESPN SOCCER PUBLIC JSON API — 2026 LIVE TRANSFERS ===
  const LEAGUES = [
    ['bra.1', 'br'], ['bra.2', 'br'], ['arg.1', 'ar'],
    ['eng.1', 'uk'], ['esp.1', 'es'], ['ita.1', 'it'],
    ['ger.1', 'de'], ['fra.1', 'fr'], ['por.1', 'pt'],
    ['ned.1', 'nl'], ['tur.1', 'tr'], ['usa.1', 'us'],
  ];

  const clubs = q(DB, 'SELECT id, name, nation_id FROM clubs;');
  const clubByExact = new Map();
  const clubBySoft = new Map();
  for (const c of clubs) {
    clubByExact.set(`${c.nation_id}|${norm(c.name)}`, c);
    const k = `${c.nation_id}|${normClub(c.name)}`;
    if (!clubBySoft.has(k)) clubBySoft.set(k, []);
    clubBySoft.get(k).push(c);
  }

  // Index our real players by (norm(display_name) + birth_date) — ONLY unique pairs!
  const ourPlayers = q(DB, 'SELECT id, display_name, birth_date, club_id FROM players WHERE birth_date IS NOT NULL;');
  const plByNameDob = new Map();
  for (const p of ourPlayers) {
    const k = `${norm(p.display_name)}|${p.birth_date}`;
    if (!plByNameDob.has(k)) plByNameDob.set(k, []);
    plByNameDob.get(k).push(p);
  }

  const transfers = [];
  const movedIds = new Set();
  let teamsChecked = 0, espnAthletes = 0;

  console.log('\n=== PART A: Syncing 2026 Live Transfers via ESPN JSON API (12 leagues) ===');
  for (const [slug, nat] of LEAGUES) {
    let teams = [];
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const d = await r.json();
      teams = (d.sports?.[0]?.leagues?.[0]?.teams || []).map(x => x.team).filter(Boolean);
    } catch { continue; }

    for (const t of teams) {
      // Match ESPN team to our DB club
      const namesToTry = [t.displayName, t.shortDisplayName, t.name].filter(Boolean);
      let ourClub = null;
      for (const nm of namesToTry) {
        if (clubByExact.has(`${nat}|${norm(nm)}`)) { ourClub = clubByExact.get(`${nat}|${norm(nm)}`); break; }
      }
      if (!ourClub) {
        for (const nm of namesToTry) {
          const cands = clubBySoft.get(`${nat}|${normClub(nm)}`) || [];
          if (cands.length === 1) { ourClub = cands[0]; break; }
        }
      }
      if (!ourClub) continue;
      teamsChecked++;

      // Fetch live 2026 roster
      let athletes = [];
      try {
        const rr = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams/${t.id}/roster`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
        if (!rr.ok) continue;
        const rd = await rr.json();
        athletes = rd.athletes || [];
      } catch { continue; }

      for (const a of athletes) {
        espnAthletes++;
        const dob = (a.dateOfBirth || '').slice(0, 10);
        if (!dob || dob.length !== 10) continue;
        const aNames = [a.displayName, a.fullName].filter(Boolean);
        let hit = null;
        for (const an of aNames) {
          const cands = plByNameDob.get(`${norm(an)}|${dob}`) || [];
          if (cands.length === 1) { hit = cands[0]; break; }
        }
        if (!hit || movedIds.has(hit.id)) continue;
        if (hit.club_id !== ourClub.id) {
          // Ensure moving hit to ourClub won't create a (display_name, birth_date, club_id) duplicate
          const existingAtDest = ourPlayers.some(x => x.id !== hit.id && x.club_id === ourClub.id && x.birth_date === hit.birth_date && norm(x.display_name) === norm(hit.display_name));
          if (existingAtDest) continue;
          movedIds.add(hit.id);
          transfers.push({
            id: hit.id,
            display_name: hit.display_name,
            old_club_id: hit.club_id,
            new_club_id: ourClub.id,
            new_club_name: ourClub.name,
            league: slug
          });
        }
      }
    }
    console.log(`  [${slug}] teams_matched=${teamsChecked} | transfers_found_so_far=${transfers.length}`);
  }
  fs.writeFileSync(`${OUT_DIR}/transfers_v030_patch.json`, JSON.stringify(transfers, null, 2));
  console.log(`ESPN Live 2026 Transfers found: ${transfers.length} (checked ${teamsChecked} clubs, ${espnAthletes} athletes)`);
  for (const tr of transfers.slice(0, 15)) {
    console.log(`  TRANSFER: ${tr.display_name} -> ${tr.new_club_name} (${tr.league})`);
  }

  // === PART B: TRANSFERMARKT R2 games.csv.gz — MANAGERS & REFEREES BOOST ===
  console.log('\n=== PART B: Downloading Transfermarkt R2 games.csv.gz for Managers & Referees ===');
  const gamesGzPath = `${EXT}/tm_games.csv.gz`;
  if (!fs.existsSync(gamesGzPath)) {
    const r = await fetch('https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/games.csv.gz', { headers: { 'User-Agent': UA } });
    if (r.ok) fs.writeFileSync(gamesGzPath, Buffer.from(await r.arrayBuffer()));
  }
  const csvText = zlib.gunzipSync(fs.readFileSync(gamesGzPath)).toString('utf8');
  const lines = csvText.split(/\r?\n/);
  const hdr = parseCSVLine(lines[0]);
  const cComp = hdr.indexOf('competition_id');
  const cDate = hdr.indexOf('date');
  const cHomeMgr = hdr.indexOf('home_club_manager_name');
  const cAwayMgr = hdr.indexOf('away_club_manager_name');
  const cRef = hdr.indexOf('referee');
  const cHomeName = hdr.indexOf('home_club_name');
  const cAwayName = hdr.indexOf('away_club_name');

  // Map competition_id prefix -> FootSim nation_id
  const compToNat = {
    GB1: 'uk', ES1: 'es', IT1: 'it', L1: 'de', FR1: 'fr', PO1: 'pt', NL1: 'nl', BE1: 'be',
    TR1: 'tr', SC1: 'sc', GR1: 'gr', DK1: 'dk', RU1: 'ru', UKR1: 'ua', A1: 'at', C1: 'ch'
  };

  const refsByNat = new Map(); // nat -> Set(refName)
  const mgrsByClub = new Map(); // normClub -> Set(mgrName)
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cols = parseCSVLine(lines[i]);
    const dt = cols[cDate] || '';
    if (dt < '2021-01-01') continue;
    const comp = cols[cComp] || '';
    const nat = compToNat[comp];
    const ref = (cols[cRef] || '').trim();
    if (nat && ref && ref.includes(' ')) {
      if (!refsByNat.has(nat)) refsByNat.set(nat, new Set());
      refsByNat.get(nat).add(ref);
    }
    const hm = (cols[cHomeMgr] || '').trim();
    const am = (cols[cAwayMgr] || '').trim();
    const hn = (cols[cHomeName] || '').trim();
    const an = (cols[cAwayName] || '').trim();
    if (hm && hn) {
      const k = normClub(hn);
      if (!mgrsByClub.has(k)) mgrsByClub.set(k, new Set());
      mgrsByClub.get(k).add(hm);
    }
    if (am && an) {
      const k = normClub(an);
      if (!mgrsByClub.has(k)) mgrsByClub.set(k, new Set());
      mgrsByClub.get(k).add(am);
    }
  }

  // Match unrenamed referees by (nation + unique exact token initials >= 2 letters)
  const baseRefs = new Map(q(BASE_DB, 'SELECT id, name FROM referees;').map(r => [r.id, r.name]));
  const ourRefs = q(DB, 'SELECT id, name, nation_id FROM referees;');
  const usedRefPairs = new Set(ourRefs.filter(r => baseRefs.get(r.id) !== r.name).map(r => `${norm(r.name)}|${r.nation_id}`));
  const refPatches = [];

  for (const r of ourRefs) {
    if (baseRefs.get(r.id) !== r.name) continue;
    const pool = refsByNat.get(r.nation_id);
    if (!pool) continue;
    const ini = initialsFromSlug(r.id);
    if (ini.length < 2) continue;
    const cands = [...pool].filter(nm => initialsFromName(nm) === ini && !usedRefPairs.has(`${norm(nm)}|${r.nation_id}`));
    if (cands.length === 1) {
      usedRefPairs.add(`${norm(cands[0])}|${r.nation_id}`);
      refPatches.push({ id: r.id, real_name: cands[0] });
    }
  }

  // Match unrenamed managers by (club real name + unique exact token initials >= 2 letters)
  const baseMgrs = new Map(q(BASE_DB, 'SELECT id, display_name FROM managers;').map(m => [m.id, m.display_name]));
  const ourMgrs = q(DB, 'SELECT m.id, m.display_name, m.nation_id, c.name club_name FROM managers m LEFT JOIN clubs c ON c.id=m.club_id;');
  const usedMgrPairs = new Set(ourMgrs.filter(m => baseMgrs.get(m.id) !== m.display_name).map(m => `${norm(m.display_name)}|${m.nation_id}`));
  const mgrPatches = [];

  for (const m of ourMgrs) {
    if (baseMgrs.get(m.id) !== m.display_name || !m.club_name) continue;
    const pool = mgrsByClub.get(normClub(m.club_name));
    if (!pool) continue;
    const ini = initialsFromSlug(m.id);
    if (ini.length < 2) continue;
    const cands = [...pool].filter(nm => initialsFromName(nm) === ini && !usedMgrPairs.has(`${norm(nm)}|${m.nation_id}`));
    if (cands.length === 1) {
      usedMgrPairs.add(`${norm(cands[0])}|${m.nation_id}`);
      mgrPatches.push({ id: m.id, real_name: cands[0] });
    }
  }

  fs.writeFileSync(`${OUT_DIR}/referees_v030_patch.json`, JSON.stringify(refPatches, null, 2));
  fs.writeFileSync(`${OUT_DIR}/managers_v030_patch.json`, JSON.stringify(mgrPatches, null, 2));
  console.log(`Transfermarkt R2 Officials -> NEW Referees: +${refPatches.length} | NEW Managers: +${mgrPatches.length}`);
  if (refPatches.length) console.log('  Sample refs:', refPatches.slice(0, 8).map(x => `${x.id}->${x.real_name}`).join(', '));
  if (mgrPatches.length) console.log('  Sample mgrs:', mgrPatches.slice(0, 8).map(x => `${x.id}->${x.real_name}`).join(', '));
}

main().catch(console.error);
