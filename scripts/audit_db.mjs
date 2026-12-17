import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const DB = `${ROOT}/out/database.db`;
const BASE = `${ROOT}/data/base.db`;

function q(db, sql) {
  const out = execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}

console.log('====================================================');
console.log('         DREAMPATCH FULL DATABASE AUDIT');
console.log('====================================================\n');

// 1. DUPLICATE PLAYERS (same display_name + birth_date)
const dupPlayersOut = q(DB, `
  SELECT display_name, birth_date, COUNT(*) as cnt, GROUP_CONCAT(id, ', ') as ids, GROUP_CONCAT(COALESCE(club_id,'FREE'), ', ') as clubs
  FROM players
  GROUP BY display_name, birth_date
  HAVING cnt > 1
  ORDER BY cnt DESC, display_name
`);
const dupPlayersBase = q(BASE, `
  SELECT display_name, birth_date, COUNT(*) as cnt
  FROM players
  GROUP BY display_name, birth_date
  HAVING cnt > 1
`);
console.log(`1. DUPLICATE PLAYERS (same name + DOB):`);
console.log(`   - In official base.db:     ${dupPlayersBase.length} groups`);
console.log(`   - In DreamPatch database:  ${dupPlayersOut.length} groups`);
console.log(`   - Same-club duplicates in DreamPatch:`);
const sameClubDups = q(DB, `
  SELECT p.display_name, p.birth_date, c.name as club_name, COUNT(*) as cnt, GROUP_CONCAT(p.id, ', ') as ids
  FROM players p
  LEFT JOIN clubs c ON c.id = p.club_id
  WHERE p.club_id IS NOT NULL
  GROUP BY p.club_id, p.display_name, p.birth_date
  HAVING cnt > 1
  ORDER BY cnt DESC
`);
console.log(`     Total same-club duplicate groups: ${sameClubDups.length}`);
for (const d of sameClubDups.slice(0, 15)) {
  console.log(`     * ${d.display_name} (${d.birth_date}) @ ${d.club_name} x${d.cnt} [${d.ids}]`);
}

// Also check exact same (club_id, birth_date, nation_id, primary_position_id) in BASE.DB!
const baseTrueDups = q(BASE, `
  SELECT club_id, birth_date, nation_id, primary_position_id, COUNT(*) as cnt, GROUP_CONCAT(display_name, ' / ') as names, GROUP_CONCAT(COALESCE(f_id,'') || ':' || COALESCE(s_id,''), ' | ') as ext_ids
  FROM players
  WHERE club_id IS NOT NULL
  GROUP BY club_id, birth_date, nation_id, primary_position_id
  HAVING cnt > 1
`);
console.log(`   - Exact (club+DOB+nation+pos) duplicates ALREADY inside official base.db: ${baseTrueDups.length} groups`);
for (const d of baseTrueDups.slice(0, 10)) {
  console.log(`     * ${d.club_id} | ${d.birth_date} | ${d.nation_id} | ${d.primary_position_id} -> ${d.names} [${d.ext_ids}]`);
}

// 2. DUPLICATE CLUBS (same name + nation_id)
const dupClubsOut = q(DB, `
  SELECT name, nation_id, COUNT(*) as cnt, GROUP_CONCAT(id, ', ') as ids
  FROM clubs
  GROUP BY LOWER(name), nation_id
  HAVING cnt > 1
  ORDER BY cnt DESC
`);
const dupClubsBase = q(BASE, `
  SELECT name, nation_id, COUNT(*) as cnt
  FROM clubs
  GROUP BY LOWER(name), nation_id
  HAVING cnt > 1
`);
console.log(`\n2. DUPLICATE CLUB NAMES (same name + nation):`);
console.log(`   - In official base.db:    ${dupClubsBase.length}`);
console.log(`   - In DreamPatch database: ${dupClubsOut.length}`);
for (const c of dupClubsOut.slice(0, 20)) {
  console.log(`   * [${c.nation_id}] ${c.name} x${c.cnt} -> ${c.ids}`);
}

// 3. DUPLICATE MANAGERS (same name + DOB)
const dupMgrs = q(DB, `
  SELECT display_name, birth_date, COUNT(*) as cnt, GROUP_CONCAT(id, ', ') as ids
  FROM managers
  GROUP BY display_name, birth_date
  HAVING cnt > 1
`);
console.log(`\n3. DUPLICATE MANAGERS (same name + DOB): ${dupMgrs.length}`);
for (const m of dupMgrs.slice(0, 10)) {
  console.log(`   * ${m.display_name} (${m.birth_date}) x${m.cnt} -> ${m.ids}`);
}

// 4. REAL PLAYERS STILL UNRENAMED (have f_id or s_id, so NOT regens!)
const attachAudit = execFileSync(SQLITE3, ['-json', DB, `
  ATTACH DATABASE '${BASE.replace(/\\/g, '/')}' AS base;
  SELECT
    COUNT(*) as total_with_ext_id,
    SUM(CASE WHEN p.display_name = b.display_name THEN 1 ELSE 0 END) as still_fictional,
    SUM(CASE WHEN p.display_name = b.display_name AND p.club_id IS NOT NULL THEN 1 ELSE 0 END) as still_fictional_in_club,
    SUM(CASE WHEN p.display_name = b.display_name AND p.current_ability >= 65 THEN 1 ELSE 0 END) as still_fictional_ca65,
    SUM(CASE WHEN p.display_name = b.display_name AND p.f_id IS NOT NULL AND p.f_id >= 2000000000 THEN 1 ELSE 0 END) as still_fictional_new_fid
  FROM players p
  JOIN base.players b ON b.id = p.id
  WHERE p.f_id IS NOT NULL OR p.s_id IS NOT NULL;
`], { encoding: 'utf8' });
console.log(`\n4. REAL PLAYERS (with f_id or s_id) STILL UNRENAMED:`);
console.log('  ', JSON.parse(attachAudit)[0]);

// Breakdown of still_fictional_in_club by top leagues
const unrenByLeague = JSON.parse(execFileSync(SQLITE3, ['-json', DB, `
  ATTACH DATABASE '${BASE.replace(/\\/g, '/')}' AS base;
  SELECT comp.name AS league, comp.nation_id,
         COUNT(*) AS total_players,
         SUM(CASE WHEN p.display_name != b.display_name THEN 1 ELSE 0 END) AS renamed,
         SUM(CASE WHEN p.display_name = b.display_name AND (p.f_id IS NOT NULL OR p.s_id IS NOT NULL) THEN 1 ELSE 0 END) AS unrenamed_real,
         SUM(CASE WHEN p.display_name = b.display_name AND p.f_id IS NULL AND p.s_id IS NULL THEN 1 ELSE 0 END) AS unrenamed_no_id
  FROM players p
  JOIN base.players b ON b.id = p.id
  JOIN competition_initial_participants cip ON cip.club_id = p.club_id
  JOIN competitions comp ON comp.id = cip.competition_id
  WHERE comp.id IN (
    'br-brasileirao-serie-a','br-brasileirao-serie-b',
    'premier-league-uk','laliga-es','serie-a-it','bundesliga-de','ligue-1-fr',
    'ar-liga-profesional','liga-portugal-pt'
  )
  GROUP BY comp.id
  ORDER BY comp.reputation DESC;
`], { encoding: 'utf8' }));
console.log(`\n5. COVERAGE IN TOP 9 LEAGUES:`);
for (const r of unrenByLeague) {
  const pct = ((r.renamed / r.total_players) * 100).toFixed(1);
  console.log(`   ${r.league.padEnd(22)} | ${String(r.renamed).padStart(4)}/${String(r.total_players).padStart(4)} (${pct}%) | unrenamed real(ext_id): ${String(r.unrenamed_real).padStart(3)} | no ext_id: ${String(r.unrenamed_no_id).padStart(3)}`);
}

// 6. Check clubs matched via wiki_search (Part B) for potential false positives
const matchedClubs = JSON.parse(fs.readFileSync(`${ROOT}/data/ultimate_clubs.json`, 'utf8'));
const wikiClubs = matchedClubs.filter(c => c.source === 'wiki_search');
console.log(`\n6. CLUBS MATCHED VIA WIKI_SEARCH (Part B): ${wikiClubs.length} (sample 20 to verify quality):`);
for (const c of wikiClubs.slice(0, 20)) {
  console.log(`   [${c.nation_id}] ${c.fictional_name} (${c.club_id}) -> ${c.real_name}`);
}

// 7. Check players where same real_name+DOB was assigned to MULTIPLE distinct players (matcher collisions!)
const matcherCollisions = JSON.parse(execFileSync(SQLITE3, ['-json', DB, `
  ATTACH DATABASE '${BASE.replace(/\\/g, '/')}' AS base;
  SELECT p.display_name, p.birth_date, COUNT(*) as cnt,
         GROUP_CONCAT(b.display_name || '@' || COALESCE(p.club_id,'FREE'), ' || ') as originals
  FROM players p
  JOIN base.players b ON b.id = p.id
  WHERE p.display_name != b.display_name
  GROUP BY p.display_name, p.birth_date
  HAVING cnt > 1
  ORDER BY cnt DESC
  LIMIT 20;
`], { encoding: 'utf8' }));
console.log(`\n7. TOP 20 MATCHER COLLISIONS (multiple FootSim rows mapped to same real player):`);
for (const c of matcherCollisions) {
  console.log(`   * ${c.display_name} (${c.birth_date}) x${c.cnt}: ${c.originals}`);
}
