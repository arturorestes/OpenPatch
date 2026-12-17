import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const DREAM = `${ROOT}/out/database.db`;
const BASE = `${ROOT}/data/base.db`;
const LUCS = `${ROOT}/data/tmp_lucsfn/lucsfn.db`;

function q(sql) {
  const full = `ATTACH DATABASE '${BASE}' AS base; ATTACH DATABASE '${LUCS}' AS lucs; ${sql}`;
  const out = execFileSync(SQLITE3, ['-json', DREAM, full], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}

console.log('=== 1. JOIN BY f_id / s_id / fs_id ===');
console.log(q(`
  SELECT 'players_by_fid' AS k, COUNT(*) AS cnt FROM main.players d JOIN lucs.players l ON d.f_id = l.f_id WHERE d.f_id IS NOT NULL
  UNION ALL
  SELECT 'players_by_sid', COUNT(*) FROM main.players d JOIN lucs.players l ON d.s_id = l.s_id WHERE d.s_id IS NOT NULL
  UNION ALL
  SELECT 'players_by_fsid', COUNT(*) FROM main.players d JOIN lucs.players l ON d.fs_id = l.fs_id WHERE d.fs_id IS NOT NULL
  UNION ALL
  SELECT 'clubs_by_fid', COUNT(*) FROM main.clubs d JOIN lucs.clubs l ON d.f_id = l.f_id WHERE d.f_id IS NOT NULL
  UNION ALL
  SELECT 'clubs_by_fsid', COUNT(*) FROM main.clubs d JOIN lucs.clubs l ON d.fs_id = l.fs_id WHERE d.fs_id IS NOT NULL
  UNION ALL
  SELECT 'managers_by_sid', COUNT(*) FROM main.managers d JOIN lucs.managers l ON d.s_id = l.s_id WHERE d.s_id IS NOT NULL
  UNION ALL
  SELECT 'managers_by_fsid', COUNT(*) FROM main.managers d JOIN lucs.managers l ON d.fs_id = l.fs_id WHERE d.fs_id IS NOT NULL
  UNION ALL
  SELECT 'referees_by_fsid', COUNT(*) FROM main.referees d JOIN lucs.referees l ON d.fs_id = l.fs_id WHERE d.fs_id IS NOT NULL;
`));

console.log('\n=== 2. CHECK 2 DUPLICATE CLUBS IN DREAMPATCH ===');
console.log(q(`
  SELECT LOWER(name) as n, nation_id, COUNT(*) as cnt, GROUP_CONCAT(id, ', ') as ids
  FROM main.clubs GROUP BY LOWER(name), nation_id HAVING cnt > 1;
`));

console.log('\n=== 3. CHECK SAMPLE REAL STARS & INCOHERENCES IN lucsfn.db ===');
console.log(q(`
  SELECT id, display_name, birth_date, nation_id, club_id FROM lucs.players
  WHERE display_name IN ('Neymar', 'Robert Lewandowski', 'Kylian Mbappé', 'Lionel Messi', 'Cristiano Ronaldo')
  ORDER BY display_name, birth_date;
`));

console.log('\n=== 4. CHECK HOW MANY STILL-UNRENAMED PLAYERS IN DREAMPATCH MATCH lucsfn.db BY f_id OR s_id ===');
console.log(q(`
  SELECT
    COUNT(*) AS unrenamed_in_dream_with_ext,
    SUM(CASE WHEN l_fid.id IS NOT NULL THEN 1 ELSE 0 END) AS match_lucs_by_fid,
    SUM(CASE WHEN l_sid.id IS NOT NULL THEN 1 ELSE 0 END) AS match_lucs_by_sid
  FROM main.players d
  JOIN base.players b ON b.id = d.id
  LEFT JOIN lucs.players l_fid ON d.f_id IS NOT NULL AND l_fid.f_id = d.f_id
  LEFT JOIN lucs.players l_sid ON d.s_id IS NOT NULL AND l_sid.s_id = d.s_id
  WHERE d.display_name = b.display_name AND (d.f_id IS NOT NULL OR d.s_id IS NOT NULL);
`));
