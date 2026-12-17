import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const DREAM = `${ROOT}/out/database.db`;
const BASE = `${ROOT}/data/base.db`;
const LUCS = `${ROOT}/data/tmp_lucsfn/lucsfn.db`;

function q(sql) {
  const full = `
    ATTACH DATABASE '${BASE.replace(/\\/g, '/')}' AS base;
    ATTACH DATABASE '${LUCS.replace(/\\/g, '/')}' AS lucs;
    ${sql}
  `;
  const out = execFileSync(SQLITE3, ['-json', DREAM, full], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}

console.log('=====================================================');
console.log('   COMPARAÇÃO: DreamPatch v1.0 vs lucsfn-v2.0');
console.log('=====================================================\n');

// 1. Counts in both DBs
console.log('1. CONTAGEM DE REGISTROS:');
console.log(q(`
  SELECT 'players' AS tbl,
    (SELECT COUNT(*) FROM main.players) AS dream,
    (SELECT COUNT(*) FROM lucs.players) AS lucsfn,
    (SELECT COUNT(*) FROM base.players) AS official_1532
  UNION ALL SELECT 'clubs', (SELECT COUNT(*) FROM main.clubs), (SELECT COUNT(*) FROM lucs.clubs), (SELECT COUNT(*) FROM base.clubs)
  UNION ALL SELECT 'managers', (SELECT COUNT(*) FROM main.managers), (SELECT COUNT(*) FROM lucs.managers), (SELECT COUNT(*) FROM base.managers)
  UNION ALL SELECT 'referees', (SELECT COUNT(*) FROM main.referees), (SELECT COUNT(*) FROM lucs.referees), (SELECT COUNT(*) FROM base.referees)
  UNION ALL SELECT 'stadiums', (SELECT COUNT(*) FROM main.stadiums), (SELECT COUNT(*) FROM lucs.stadiums), (SELECT COUNT(*) FROM base.stadiums)
  UNION ALL SELECT 'sponsors', (SELECT COUNT(*) FROM main.sponsors), (SELECT COUNT(*) FROM lucs.sponsors), (SELECT COUNT(*) FROM base.sponsors);
`));

// 2. Duplicates inside lucsfn.db vs DreamPatch
console.log('\n2. DUPLICATAS (lucsfn vs DreamPatch):');
console.log(q(`
  SELECT 'dup_players_global' AS metric,
    (SELECT COUNT(*) FROM (SELECT display_name, birth_date FROM main.players GROUP BY display_name, birth_date HAVING COUNT(*) > 1)) AS dream,
    (SELECT COUNT(*) FROM (SELECT display_name, birth_date FROM lucs.players GROUP BY display_name, birth_date HAVING COUNT(*) > 1)) AS lucsfn
  UNION ALL
  SELECT 'dup_players_same_club',
    (SELECT COUNT(*) FROM (SELECT club_id, display_name, birth_date FROM main.players WHERE club_id IS NOT NULL GROUP BY club_id, display_name, birth_date HAVING COUNT(*) > 1)),
    (SELECT COUNT(*) FROM (SELECT club_id, display_name, birth_date FROM lucs.players WHERE club_id IS NOT NULL GROUP BY club_id, display_name, birth_date HAVING COUNT(*) > 1))
  UNION ALL
  SELECT 'dup_clubs_same_nation',
    (SELECT COUNT(*) FROM (SELECT LOWER(name), nation_id FROM main.clubs GROUP BY LOWER(name), nation_id HAVING COUNT(*) > 1)),
    (SELECT COUNT(*) FROM (SELECT LOWER(name), nation_id FROM lucs.clubs GROUP BY LOWER(name), nation_id HAVING COUNT(*) > 1))
  UNION ALL
  SELECT 'dup_managers',
    (SELECT COUNT(*) FROM (SELECT display_name, birth_date FROM main.managers GROUP BY display_name, birth_date HAVING COUNT(*) > 1)),
    (SELECT COUNT(*) FROM (SELECT display_name, birth_date FROM lucs.managers GROUP BY display_name, birth_date HAVING COUNT(*) > 1));
`));

// 3. How many renamed vs base.db (joining by ID)
console.log('\n3. COBERTURA DE NOMES RENOMEADOS (por ID em comum com base.db):');
console.log(q(`
  SELECT 'clubs' AS entity,
    COUNT(*) AS common_ids,
    SUM(CASE WHEN d.name != b.name THEN 1 ELSE 0 END) AS dream_renamed,
    SUM(CASE WHEN l.name != b.name THEN 1 ELSE 0 END) AS lucs_renamed,
    SUM(CASE WHEN d.name != b.name AND l.name != b.name AND LOWER(d.name) = LOWER(l.name) THEN 1 ELSE 0 END) AS exact_match,
    SUM(CASE WHEN d.name = b.name AND l.name != b.name THEN 1 ELSE 0 END) AS only_lucs,
    SUM(CASE WHEN d.name != b.name AND l.name = b.name THEN 1 ELSE 0 END) AS only_dream
  FROM base.clubs b
  JOIN main.clubs d ON d.id = b.id
  LEFT JOIN lucs.clubs l ON l.id = b.id
  UNION ALL
  SELECT 'players',
    COUNT(*),
    SUM(CASE WHEN d.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND l.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND d.display_name != b.display_name AND l.display_name != b.display_name AND LOWER(d.display_name) = LOWER(l.display_name) THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND d.display_name = b.display_name AND l.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN d.display_name != b.display_name AND (l.display_name IS NULL OR l.display_name = b.display_name) THEN 1 ELSE 0 END)
  FROM base.players b
  JOIN main.players d ON d.id = b.id
  LEFT JOIN lucs.players l ON l.id = b.id
  UNION ALL
  SELECT 'managers',
    COUNT(*),
    SUM(CASE WHEN d.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND l.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND d.display_name != b.display_name AND l.display_name != b.display_name AND LOWER(d.display_name) = LOWER(l.display_name) THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.display_name IS NOT NULL AND d.display_name = b.display_name AND l.display_name != b.display_name THEN 1 ELSE 0 END),
    SUM(CASE WHEN d.display_name != b.display_name AND (l.display_name IS NULL OR l.display_name = b.display_name) THEN 1 ELSE 0 END)
  FROM base.managers b
  JOIN main.managers d ON d.id = b.id
  LEFT JOIN lucs.managers l ON l.id = b.id
  UNION ALL
  SELECT 'referees',
    COUNT(*),
    SUM(CASE WHEN d.name != b.name THEN 1 ELSE 0 END),
    SUM(CASE WHEN l.name IS NOT NULL AND l.name != b.name THEN 1 ELSE 0 END),
    0,
    SUM(CASE WHEN l.name IS NOT NULL AND d.name = b.name AND l.name != b.name THEN 1 ELSE 0 END),
    0
  FROM base.referees b
  JOIN main.referees d ON d.id = b.id
  LEFT JOIN lucs.referees l ON l.id = b.id;
`));

// 4. Sample club disagreements between DreamPatch and lucsfn (both renamed, different names)
console.log('\n4. AMOSTRA DE DIVERGÊNCIAS EM CLUBES (ambos renomeados, nomes diferentes - top 20 por reputação):');
const clubDiffs = q(`
  SELECT b.nation_id, b.id, b.name AS official_fict, d.name AS dream, l.name AS lucsfn
  FROM base.clubs b
  JOIN main.clubs d ON d.id = b.id
  JOIN lucs.clubs l ON l.id = b.id
  WHERE d.name != b.name AND l.name != b.name AND LOWER(d.name) != LOWER(l.name)
  ORDER BY b.reputation DESC
  LIMIT 20;
`);
for (const r of clubDiffs) {
  console.log(`  [${r.nation_id}] ${r.id} | Dream: ${r.dream}  <=>  lucsfn: ${r.lucsfn}`);
}

// 5. Sample clubs that ONLY lucsfn renamed (DreamPatch left fictional)
console.log('\n5. AMOSTRA DE CLUBES QUE SÓ O lucsfn RENOMEOU (top 15):');
const onlyLucsClubs = q(`
  SELECT b.nation_id, b.id, b.name AS dream_fict, l.name AS lucsfn
  FROM base.clubs b
  JOIN main.clubs d ON d.id = b.id
  JOIN lucs.clubs l ON l.id = b.id
  WHERE d.name = b.name AND l.name != b.name
  ORDER BY b.reputation DESC
  LIMIT 15;
`);
for (const r of onlyLucsClubs) {
  console.log(`  [${r.nation_id}] ${r.id} (${r.dream_fict}) -> lucsfn: ${r.lucsfn}`);
}

// 6. Sample player disagreements (top 15 by CA)
console.log('\n6. AMOSTRA DE DIVERGÊNCIAS EM JOGADORES (top 15 por CA):');
const pDiffs = q(`
  SELECT b.id, b.birth_date, b.nation_id, ROUND(b.current_ability,0) AS ca, d.display_name AS dream, l.display_name AS lucsfn
  FROM base.players b
  JOIN main.players d ON d.id = b.id
  JOIN lucs.players l ON l.id = b.id
  WHERE d.display_name != b.display_name AND l.display_name != b.display_name AND LOWER(d.display_name) != LOWER(l.display_name)
  ORDER BY b.current_ability DESC
  LIMIT 15;
`);
for (const r of pDiffs) {
  console.log(`  CA ${r.ca} | ${r.birth_date} | Dream: ${r.dream}  <=>  lucsfn: ${r.lucsfn}`);
}

// 7. Check Renê Sousa in lucsfn.db!
console.log('\n7. RENÊ SOUSA NO lucsfn.db:');
console.log(q(`
  SELECT p.id, p.display_name, p.birth_date, p.club_id, c.name AS club
  FROM lucs.players p
  LEFT JOIN lucs.clubs c ON c.id = p.club_id
  WHERE p.id = 'raulisson-silva-br' OR (p.birth_date = '2003-10-07' AND p.nation_id = 'br');
`));

// 8. Check lucsfn.db duplicate players sample
console.log('\n8. AMOSTRA DE DUPLICATAS NO lucsfn.db:');
console.log(q(`
  SELECT display_name, birth_date, COUNT(*) as cnt
  FROM lucs.players
  GROUP BY display_name, birth_date
  HAVING cnt > 1
  ORDER BY cnt DESC
  LIMIT 10;
`));
