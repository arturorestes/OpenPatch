import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUR_DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const FSR_DB = `${ROOT}/data/tmp_footsim_real/database.db`;
const OUT_DIR = `${ROOT}/data/v095_patches`;
fs.mkdirSync(OUT_DIR, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function initialsFromSlug(slug) {
  // Remove trailing nation token (last segment)
  const parts = slug.split('-');
  if (parts.length > 1) parts.pop();
  const toks = parts.filter(t => t.length > 0 && !['da', 'de', 'do', 'dos', 'das', 'van', 'von', 'el', 'al', 'la', 'le', 'del', 'di', 'du'].includes(t));
  return toks.map(t => t[0]).join('');
}

function initialsFromName(name) {
  const toks = norm(name).split(' ').filter(t => t.length > 0 && !['da', 'de', 'do', 'dos', 'das', 'van', 'von', 'el', 'al', 'la', 'le', 'del', 'di', 'du'].includes(t));
  return toks.map(t => t[0]).join('');
}

function main() {
  // === 1. MAP CLUBS (our_id -> fsr_id) ===
  const ourClubs = q(OUR_DB, 'SELECT id, name, nation_id, founded, s_id, f_id, stadium_id FROM clubs;');
  const fsrClubs = q(FSR_DB, 'SELECT id, name, nation_id, founded, s_id, f_id, stadium_id FROM clubs;');

  const fsrClubBySid = new Map();
  const fsrClubByFid = new Map();
  const fsrClubByNatName = new Map();
  const fsrClubByNatYear = new Map();
  for (const c of fsrClubs) {
    if (c.s_id) fsrClubBySid.set(String(c.s_id), c);
    if (c.f_id) fsrClubByFid.set(String(c.f_id), c);
    fsrClubByNatName.set(`${c.nation_id}|${norm(c.name)}`, c);
    if (c.founded) {
      const k = `${c.nation_id}|${c.founded}`;
      if (!fsrClubByNatYear.has(k)) fsrClubByNatYear.set(k, []);
      fsrClubByNatYear.get(k).push(c);
    }
  }

  const clubMap = {}; // our_id -> fsr_id
  const stadMap = {}; // our_stadium_id -> fsr_stadium_id
  for (const c of ourClubs) {
    let m = null;
    if (c.s_id && fsrClubBySid.has(String(c.s_id))) m = fsrClubBySid.get(String(c.s_id));
    else if (c.f_id && fsrClubByFid.has(String(c.f_id))) m = fsrClubByFid.get(String(c.f_id));
    else if (fsrClubByNatName.has(`${c.nation_id}|${norm(c.name)}`)) m = fsrClubByNatName.get(`${c.nation_id}|${norm(c.name)}`);
    if (m) {
      clubMap[c.id] = m.id;
      if (c.stadium_id && m.stadium_id) stadMap[c.stadium_id] = m.stadium_id;
    }
  }
  console.log(`Clubs mapped (our -> fsr):    ${Object.keys(clubMap).length} / ${ourClubs.length}`);
  console.log(`Stadiums mapped (our -> fsr): ${Object.keys(stadMap).length}`);

  // === 2. PLAYERS ===
  const basePlayers = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const ourPlayers = q(OUR_DB, 'SELECT id, display_name, birth_date, nation_id, club_id, s_id, f_id, height_cm, primary_position_id, current_ability FROM players;');
  const fsrPlayers = q(FSR_DB, 'SELECT id, display_name, birth_date, nation_id, club_id, s_id, f_id, height_cm, primary_position_id, current_ability FROM players;');

  const fsrPlByFid = new Map();
  const fsrPlBySid = new Map();
  const fsrPlByClubDob = new Map();
  const fsrPlByDobNat = new Map();
  for (const p of fsrPlayers) {
    if (p.f_id) fsrPlByFid.set(String(p.f_id), p);
    if (p.s_id) fsrPlBySid.set(String(p.s_id), p);
    if (p.club_id && p.birth_date) {
      const k = `${p.club_id}|${p.birth_date}`;
      if (!fsrPlByClubDob.has(k)) fsrPlByClubDob.set(k, []);
      fsrPlByClubDob.get(k).push(p);
    }
    if (p.birth_date && p.nation_id) {
      const k = `${p.birth_date}|${p.nation_id}`;
      if (!fsrPlByDobNat.has(k)) fsrPlByDobNat.set(k, []);
      fsrPlByDobNat.get(k).push(p);
    }
  }

  // Track existing (display_name, birth_date, club_id) to guarantee 0 duplicates
  const usedPlTriples = new Set();
  for (const p of ourPlayers) {
    if (basePlayers.get(p.id) !== p.display_name) {
      usedPlTriples.add(`${norm(p.display_name)}|${p.birth_date}|${p.club_id || ''}`);
    }
  }

  const playerPatches = [];
  const playerAssetMap = {}; // our_id -> fsr_id (for ALL matched players, renamed or newly renamed!)
  const usedFsrPl = new Set();

  for (const p of ourPlayers) {
    const isUnrenamed = basePlayers.get(p.id) === p.display_name;
    let m = null;

    // 1) Exact f_id + exact birth_date
    if (p.f_id && fsrPlByFid.has(String(p.f_id))) {
      const cand = fsrPlByFid.get(String(p.f_id));
      if (cand.birth_date === p.birth_date && !usedFsrPl.has(cand.id)) m = cand;
    }
    // 2) Exact s_id + exact birth_date
    if (!m && p.s_id && fsrPlBySid.has(String(p.s_id))) {
      const cand = fsrPlBySid.get(String(p.s_id));
      if (cand.birth_date === p.birth_date && !usedFsrPl.has(cand.id)) m = cand;
    }
    // 3) Mapped club + exact birth_date (+ nation_id)
    if (!m && p.club_id && clubMap[p.club_id] && p.birth_date) {
      const cands = (fsrPlByClubDob.get(`${clubMap[p.club_id]}|${p.birth_date}`) || [])
        .filter(c => c.nation_id === p.nation_id && !usedFsrPl.has(c.id));
      if (cands.length === 1) m = cands[0];
      else if (cands.length > 1) {
        const byPos = cands.filter(c => c.primary_position_id === p.primary_position_id);
        if (byPos.length === 1) m = byPos[0];
      }
    }
    // 4) Exact birth_date + nation_id + exact height + exact position + close CA
    if (!m && p.birth_date && p.nation_id) {
      const cands = (fsrPlByDobNat.get(`${p.birth_date}|${p.nation_id}`) || [])
        .filter(c => !usedFsrPl.has(c.id) && c.height_cm === p.height_cm && c.primary_position_id === p.primary_position_id && Math.abs((c.current_ability || 0) - (p.current_ability || 0)) <= 2.5);
      if (cands.length === 1) m = cands[0];
      else if (cands.length > 1) {
        const ini = initialsFromSlug(p.id);
        const byIni = cands.filter(c => initialsFromName(c.display_name) === ini);
        if (byIni.length === 1) m = byIni[0];
      }
    }

    if (m) {
      usedFsrPl.add(m.id);
      playerAssetMap[p.id] = m.id;
      if (isUnrenamed && m.display_name && m.display_name !== p.display_name) {
        const triple = `${norm(m.display_name)}|${p.birth_date}|${p.club_id || ''}`;
        if (!usedPlTriples.has(triple)) {
          usedPlTriples.add(triple);
          playerPatches.push({ id: p.id, real_name: m.display_name });
        }
      }
    }
  }
  console.log(`Players mapped (our -> fsr):  ${Object.keys(playerAssetMap).length} / ${ourPlayers.length} | NEW real names: +${playerPatches.length}`);

  // === 3. MANAGERS ===
  const baseMgrs = new Map(q(BASE_DB, 'SELECT id, display_name FROM managers;').map(m => [m.id, m.display_name]));
  const ourMgrs = q(OUR_DB, 'SELECT id, display_name, birth_date, nation_id, club_id, s_id, reputation FROM managers;');
  const fsrMgrs = q(FSR_DB, 'SELECT id, display_name, birth_date, nation_id, club_id, s_id, reputation FROM managers;');

  const fsrMgrBySid = new Map();
  const fsrMgrByClub = new Map();
  const fsrMgrByNatYr = new Map();
  for (const m of fsrMgrs) {
    if (m.s_id) fsrMgrBySid.set(String(m.s_id), m);
    if (m.club_id) fsrMgrByClub.set(m.club_id, m);
    if (m.birth_date && m.nation_id) {
      const yr = m.birth_date.slice(0, 4);
      const k = `${m.nation_id}|${yr}`;
      if (!fsrMgrByNatYr.has(k)) fsrMgrByNatYr.set(k, []);
      fsrMgrByNatYr.get(k).push(m);
    }
  }

  const usedMgrPairs = new Set();
  for (const m of ourMgrs) {
    if (baseMgrs.get(m.id) !== m.display_name) usedMgrPairs.add(`${norm(m.display_name)}|${m.nation_id}`);
  }
  const managerPatches = [];
  const managerAssetMap = {};
  const usedFsrMgr = new Set();

  for (const m of ourMgrs) {
    const isUnrenamed = baseMgrs.get(m.id) === m.display_name;
    let hit = null;
    if (m.s_id && fsrMgrBySid.has(String(m.s_id)) && !usedFsrMgr.has(fsrMgrBySid.get(String(m.s_id)).id)) {
      hit = fsrMgrBySid.get(String(m.s_id));
    }
    if (!hit && m.club_id && clubMap[m.club_id] && fsrMgrByClub.has(clubMap[m.club_id])) {
      const c = fsrMgrByClub.get(clubMap[m.club_id]);
      if (c.nation_id === m.nation_id && !usedFsrMgr.has(c.id)) hit = c;
    }
    if (!hit && m.birth_date && m.nation_id) {
      const yr = parseInt(m.birth_date.slice(0, 4), 10);
      const cands = [
        ...(fsrMgrByNatYr.get(`${m.nation_id}|${yr}`) || []),
        ...(fsrMgrByNatYr.get(`${m.nation_id}|${yr - 1}`) || []),
        ...(fsrMgrByNatYr.get(`${m.nation_id}|${yr + 1}`) || []),
      ].filter(c => !usedFsrMgr.has(c.id));
      const ini = isUnrenamed ? initialsFromSlug(m.id) : initialsFromName(m.display_name);
      const exactName = !isUnrenamed ? cands.filter(c => norm(c.display_name) === norm(m.display_name)) : [];
      if (exactName.length === 1) hit = exactName[0];
      else {
        const byIni = cands.filter(c => initialsFromName(c.display_name) === ini);
        if (byIni.length === 1) hit = byIni[0];
      }
    }
    if (hit) {
      usedFsrMgr.add(hit.id);
      managerAssetMap[m.id] = hit.id;
      if (isUnrenamed && hit.display_name && hit.display_name !== m.display_name) {
        const pk = `${norm(hit.display_name)}|${m.nation_id}`;
        if (!usedMgrPairs.has(pk)) {
          usedMgrPairs.add(pk);
          managerPatches.push({ id: m.id, real_name: hit.display_name });
        }
      }
    }
  }
  console.log(`Managers mapped (our -> fsr): ${Object.keys(managerAssetMap).length} / ${ourMgrs.length} | NEW real names: +${managerPatches.length}`);

  // === 4. REFEREES ===
  const baseRefs = new Map(q(BASE_DB, 'SELECT id, name FROM referees;').map(r => [r.id, r.name]));
  const ourRefs = q(OUR_DB, 'SELECT id, name, birth_date, nation_id, fs_id FROM referees;');
  const fsrRefs = q(FSR_DB, 'SELECT id, name, birth_date, nation_id, fs_id FROM referees;');

  const fsrRefByFsid = new Map();
  const fsrRefByNatYr = new Map();
  for (const r of fsrRefs) {
    if (r.fs_id) fsrRefByFsid.set(String(r.fs_id), r);
    if (r.birth_date && r.nation_id) {
      const yr = r.birth_date.slice(0, 4);
      const k = `${r.nation_id}|${yr}`;
      if (!fsrRefByNatYr.has(k)) fsrRefByNatYr.set(k, []);
      fsrRefByNatYr.get(k).push(r);
    }
  }

  const usedRefPairs = new Set();
  for (const r of ourRefs) {
    if (baseRefs.get(r.id) !== r.name) usedRefPairs.add(`${norm(r.name)}|${r.nation_id}`);
  }
  const refPatches = [];
  const refAssetMap = {};
  const usedFsrRef = new Set();

  for (const r of ourRefs) {
    const isUnrenamed = baseRefs.get(r.id) === r.name;
    let hit = null;
    if (r.fs_id && fsrRefByFsid.has(String(r.fs_id)) && !usedFsrRef.has(fsrRefByFsid.get(String(r.fs_id)).id)) {
      hit = fsrRefByFsid.get(String(r.fs_id));
    }
    if (!hit && r.birth_date && r.nation_id) {
      const yr = parseInt(r.birth_date.slice(0, 4), 10);
      const cands = [
        ...(fsrRefByNatYr.get(`${r.nation_id}|${yr}`) || []),
        ...(fsrRefByNatYr.get(`${r.nation_id}|${yr - 1}`) || []),
        ...(fsrRefByNatYr.get(`${r.nation_id}|${yr + 1}`) || []),
      ].filter(c => !usedFsrRef.has(c.id));
      const ini = isUnrenamed ? initialsFromSlug(r.id) : initialsFromName(r.name);
      const exactName = !isUnrenamed ? cands.filter(c => norm(c.name) === norm(r.name)) : [];
      if (exactName.length === 1) hit = exactName[0];
      else {
        const byIni = cands.filter(c => initialsFromName(c.name) === ini);
        if (byIni.length === 1) hit = byIni[0];
      }
    }
    if (hit) {
      usedFsrRef.add(hit.id);
      refAssetMap[r.id] = hit.id;
      if (isUnrenamed && hit.name && hit.name !== r.name) {
        const pk = `${norm(hit.name)}|${r.nation_id}`;
        if (!usedRefPairs.has(pk)) {
          usedRefPairs.add(pk);
          refPatches.push({ id: r.id, real_name: hit.name });
        }
      }
    }
  }
  console.log(`Referees mapped (our -> fsr): ${Object.keys(refAssetMap).length} / ${ourRefs.length} | NEW real names: +${refPatches.length}`);

  fs.writeFileSync(`${OUT_DIR}/players_v095_patch.json`, JSON.stringify(playerPatches, null, 2));
  fs.writeFileSync(`${OUT_DIR}/managers_v095_patch.json`, JSON.stringify(managerPatches, null, 2));
  fs.writeFileSync(`${OUT_DIR}/referees_v095_patch.json`, JSON.stringify(refPatches, null, 2));
  fs.writeFileSync(`${OUT_DIR}/fsr_asset_maps.json`, JSON.stringify({
    clubs: clubMap,
    stadiums: stadMap,
    players: playerAssetMap,
    managers: managerAssetMap,
    referees: refAssetMap
  }));
  console.log('\nSaved all v0.9.5 name patches and asset ID maps to data/v095_patches/');
}

main();
