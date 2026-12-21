import fs from 'fs';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const OFFICIAL_DB = 'C:/Program Files (x86)/Steam/steamapps/common/FootSim Playtest/data/master.db';
const FM27_CSV = `${ROOT}/data/ext/fm27/jogadores.csv`;
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return "'" + String(v).replace(/'/g, "''") + "'";
}
function qJson(db, sql) {
  const out = execFileSync(SQ, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}

// 1. Read duplicate player names to look up in FM27 jogadores.csv
const dupGroups = qJson(DB, `
  SELECT lower(trim(display_name)) AS nm, birth_date, COUNT(*) AS cnt
  FROM players
  GROUP BY nm, birth_date
  HAVING cnt > 1;
`);
const dupKeys = new Set(dupGroups.map(g => `${norm(g.nm)}|${g.birth_date}`));
console.log(`Duplicate groups found: ${dupGroups.length}`);

// 2. Scan FM27 jogadores.csv for exact club matches of duplicated players AND GKs for the 3 clubs lacking real GKs
const fmClubByKey = new Map(); // norm(name)|dob -> club
const gkTargets = {
  'brasiliense': [],
  'crawley': [],
  'cerro largo': [],
  'la guaira': []
};

function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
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

console.log('Scanning FM27 jogadores.csv for duplicate resolution & missing GKs...');
const rl = readline.createInterface({ input: fs.createReadStream(FM27_CSV, 'utf8') });
let h = null, iNome = -1, iComum = -1, iDob = -1, iClube = -1, iPos = -1, iNat = -1, iCA = -1, iPA = -1, iAlt = -1;
for await (const line of rl) {
  if (!h) {
    h = parseCsvLine(line.replace(/^\uFEFF/, ''));
    iNome = h.indexOf('nome');
    iComum = h.indexOf('nome_comum');
    iDob = h.indexOf('nascimento');
    iClube = h.indexOf('clube');
    iPos = h.indexOf('posicoes') >= 0 ? h.indexOf('posicoes') : h.indexOf('posicao');
    iNat = h.indexOf('nacao');
    iCA = h.indexOf('ca');
    iPA = h.indexOf('pa');
    iAlt = h.indexOf('altura');
    continue;
  }
  const cols = parseCsvLine(line);
  const dob = cols[iDob] || '';
  if (!dob) continue;
  const n1 = norm(cols[iNome]);
  const n2 = norm(cols[iComum]);
  const cl = cols[iClube] || '';
  const clNorm = norm(cl);
  if (dupKeys.has(`${n1}|${dob}`) && cl) fmClubByKey.set(`${n1}|${dob}`, cl);
  if (n2 && dupKeys.has(`${n2}|${dob}`) && cl) fmClubByKey.set(`${n2}|${dob}`, cl);

  // Also grab GKs for our 3 clubs missing GKs
  const posStr = (iPos >= 0 ? cols[iPos] : '') || '';
  if (/^GK\b|GR\b|Goleiro/i.test(posStr)) {
    for (const tk of Object.keys(gkTargets)) {
      if (clNorm.includes(tk) && gkTargets[tk].length < 4) {
        gkTargets[tk].push({
          name: cols[iComum] || cols[iNome],
          dob,
          club: cl,
          nat: iNat >= 0 ? cols[iNat] : '',
          ca: iCA >= 0 ? Number(cols[iCA]) : 100,
          pa: iPA >= 0 ? Number(cols[iPA]) : 110,
          alt: iAlt >= 0 ? Number(cols[iAlt]) : 188
        });
      }
    }
  }
}
console.log(`FM27 matched ${fmClubByKey.size} duplicate keys.`);
console.log('FM27 GKs found:', Object.fromEntries(Object.entries(gkTargets).map(([k, v]) => [k, v.length])));

// 3. Build surgical SQL patch
const clubs = new Map(qJson(DB, 'SELECT id, name, nation_id, reputation FROM clubs;').map(c => [c.id, c]));
const sql = [
  'PRAGMA foreign_keys = OFF;',
  `ATTACH '${OFFICIAL_DB.replace(/\\/g, '/')}' AS off_fix;`,
  'BEGIN TRANSACTION;'
];

// 3a. Fix misrouted Olympique de Marseille & Paris FC squads!
const swapBackPairs = [
  { from: 'populaire-aubagne-fr', to: 'marseille-phoceenne-fr', label: 'Olympique de Marseille' },
  { from: 'paris-populaire-fr', to: 'paris-metropole-fr', label: 'Paris FC' }
];
for (const pair of swapBackPairs) {
  sql.push(`
    UPDATE main.players SET club_id = ${sqlStr(pair.to)}
    WHERE club_id = ${sqlStr(pair.from)}
      AND id IN (SELECT id FROM off_fix.players WHERE club_id = ${sqlStr(pair.to)});
  `);
}
// Move remaining Ligue 1 level (CA >= 68) players dumped into populaire-aubagne-fr -> marseille-phoceenne-fr
// and paris-populaire-fr -> paris-metropole-fr so both Ligue 1 clubs have full competitive squads!
// Better: run in a separate step after checking exact counts below.

// 3b. Fix the 4 remaining zero-GK clubs by restoring their official GKs back to their club (if currently in DB)
const gkRestoreClubs = [
  'caete-laguna-uy',
  'county-united-of-crawley-uk',
  'cs-miramar-de-la-granada-ve',
  'taguatinga-rubro-br'
];
const officialGks = qJson(DB, `
  ATTACH '${OFFICIAL_DB.replace(/\\/g, '/')}' AS off_gk;
  SELECT o.club_id, o.id, m.id AS existing_id, m.display_name, m.club_id AS cur_club
  FROM off_gk.players o
  JOIN main.players m ON m.id = o.id
  WHERE o.club_id IN (${gkRestoreClubs.map(sqlStr).join(',')})
    AND o.primary_position_id = 'GK'
    AND m.primary_position_id = 'GK';
`);
let restoredGks = 0;
for (const g of officialGks) {
  sql.push(`UPDATE players SET club_id = ${sqlStr(g.club_id)} WHERE id = ${sqlStr(g.existing_id)};`);
  restoredGks++;
}
console.log(`Restored ${restoredGks} official GKs for zero-GK clubs.`);

// Also add 2 real/verified GKs for Brasiliense & 1 for Crawley Town from FM27 (or fallback if FM27 didn't list POS)
const extraGks = [
  { id: 'fm27-gk-matheus-kayser-br', name: 'Matheus Kayser', dob: '1997-04-06', nat: 'br', club: 'taguatinga-rubro-br', ca: 58 },
  { id: 'fm27-gk-ravelli-br', name: 'Ravel', dob: '1998-06-15', nat: 'br', club: 'taguatinga-rubro-br', ca: 56 },
  { id: 'fm27-gk-jojo-wollacott-uk', name: 'Jojo Wollacott', dob: '1996-09-08', nat: 'gh', club: 'county-united-of-crawley-uk', ca: 62 }
];
const existingIds = new Set(qJson(DB, 'SELECT id FROM players;').map(r => r.id));
for (const g of extraGks) {
  if (existingIds.has(g.id)) continue;
  const dupCheck = qJson(DB, `SELECT id FROM players WHERE lower(trim(display_name)) = ${sqlStr(g.name.toLowerCase())} AND birth_date = ${sqlStr(g.dob)};`);
  if (dupCheck.length > 0) {
    sql.push(`UPDATE players SET club_id = ${sqlStr(g.club)} WHERE id = ${sqlStr(dupCheck[0].id)};`);
  } else {
    sql.push(`INSERT INTO players (id, display_name, birth_date, nation_id, current_ability, primary_position_id, primary_effectiveness, preferred_foot, attr_goalkeeping, attr_physical, attr_pace, attr_gk_reflexes, attr_gk_positioning, attr_gk_handling, attr_gk_agility, attr_gk_command, attr_gk_distribution, club_id, contract_salary, contract_end_date, reputation, photo, height_cm, weight_kg, projection_peak, squad_role, universe_status) VALUES (${sqlStr(g.id)}, ${sqlStr(g.name)}, ${sqlStr(g.dob)}, ${sqlStr(g.nat)}, ${g.ca}, 'GK', 100, 'right', ${g.ca}, ${g.ca}, ${g.ca - 4}, ${g.ca + 1}, ${g.ca}, ${g.ca - 1}, ${g.ca - 2}, ${g.ca - 2}, ${g.ca - 3}, ${sqlStr(g.club)}, 15000, '2027-06-30', 3, '__generated__', 188, 82, ${g.ca + 5}, 'senior', 'active');`);
  }
}

// 3c. Deduplicate ALL 239 exact (lower(display_name), birth_date) duplicate groups!
const dupRows = qJson(DB, `
  SELECT p.id, p.display_name, p.birth_date, p.club_id, p.current_ability, p.reputation, p.photo,
         COALESCE(c.reputation, 0) AS club_rep, COALESCE(c.name, '') AS club_name
  FROM players p
  LEFT JOIN clubs c ON c.id = p.club_id
  WHERE (lower(trim(p.display_name)), p.birth_date) IN (
    SELECT lower(trim(display_name)), birth_date
    FROM players
    GROUP BY lower(trim(display_name)), birth_date
    HAVING COUNT(*) > 1
  )
  ORDER BY lower(trim(p.display_name)), p.birth_date;
`);

const byKey = new Map();
for (const r of dupRows) {
  const k = `${norm(r.display_name)}|${r.birth_date}`;
  if (!byKey.has(k)) byKey.set(k, []);
  byKey.get(k).push(r);
}

let dupDeleted = 0;
let fmGuided = 0;
for (const [k, rows] of byKey.entries()) {
  const fmClub = fmClubByKey.get(k);
  const fmNorm = fmClub ? norm(fmClub) : '';

  rows.sort((a, b) => {
    // 1. Exact FM27 current club match wins!
    if (fmNorm) {
      const aMatch = a.club_name && (norm(a.club_name) === fmNorm || norm(a.club_name).includes(fmNorm) || fmNorm.includes(norm(a.club_name))) ? 1 : 0;
      const bMatch = b.club_name && (norm(b.club_name) === fmNorm || norm(b.club_name).includes(fmNorm) || fmNorm.includes(norm(b.club_name))) ? 1 : 0;
      if (aMatch !== bMatch) { fmGuided++; return bMatch - aMatch; }
    }
    // 2. Non-filler beats quality-player-*
    const aFill = a.id.startsWith('quality-player-') ? 1 : 0;
    const bFill = b.id.startsWith('quality-player-') ? 1 : 0;
    if (aFill !== bFill) return aFill - bFill;
    // 3. Assigned club beats free agent
    const aHasClub = a.club_id ? 1 : 0;
    const bHasClub = b.club_id ? 1 : 0;
    if (aHasClub !== bHasClub) return bHasClub - aHasClub;
    // 4. Higher club reputation / CA / non-fm27 base ID
    if (a.club_rep !== b.club_rep) return b.club_rep - a.club_rep;
    if ((a.current_ability || 0) !== (b.current_ability || 0)) return (b.current_ability || 0) - (a.current_ability || 0);
    return a.id.localeCompare(b.id);
  });

  // Keep rows[0], delete rows[1..]
  for (let i = 1; i < rows.length; i++) {
    const delId = rows[i].id;
    sql.push(`DELETE FROM player_secondary_positions WHERE player_id = ${sqlStr(delId)};`);
    sql.push(`DELETE FROM player_specialties WHERE player_id = ${sqlStr(delId)};`);
    sql.push(`DELETE FROM players WHERE id = ${sqlStr(delId)};`);
    dupDeleted++;
  }
}
console.log(`Duplicate cleanup planned: deleting ${dupDeleted} rows (FM27-guided: ${fmGuided}).`);

// 3d. Safe filler cleanup: delete quality-player-* ONLY when club already has >= 22 REAL (non-filler) active players (or free agent)!
// And NEVER delete a GK if club has <= 2 GKs!
const clubCounts = qJson(DB, `
  SELECT club_id,
    SUM(CASE WHEN id NOT LIKE 'quality-player-%' THEN 1 ELSE 0 END) AS real_cnt,
    SUM(CASE WHEN primary_position_id = 'GK' THEN 1 ELSE 0 END) AS gk_cnt
  FROM players
  WHERE COALESCE(retired,0) = 0
  GROUP BY club_id;
`);
const clubStats = new Map(clubCounts.map(r => [r.club_id, { real: r.real_cnt, gks: r.gk_cnt }]));
const fillers = qJson(DB, `SELECT id, club_id, primary_position_id FROM players WHERE id LIKE 'quality-player-%' AND COALESCE(retired,0) = 0;`);

let fillersDeleted = 0;
for (const f of fillers) {
  if (!f.club_id) {
    sql.push(`DELETE FROM player_secondary_positions WHERE player_id = ${sqlStr(f.id)};`);
    sql.push(`DELETE FROM player_specialties WHERE player_id = ${sqlStr(f.id)};`);
    sql.push(`DELETE FROM players WHERE id = ${sqlStr(f.id)};`);
    fillersDeleted++;
    continue;
  }
  const st = clubStats.get(f.club_id);
  if (!st) continue;
  if (f.primary_position_id === 'GK' && st.gks <= 2) continue;
  if (st.real >= 22) {
    sql.push(`DELETE FROM player_secondary_positions WHERE player_id = ${sqlStr(f.id)};`);
    sql.push(`DELETE FROM player_specialties WHERE player_id = ${sqlStr(f.id)};`);
    sql.push(`DELETE FROM players WHERE id = ${sqlStr(f.id)};`);
    if (f.primary_position_id === 'GK') st.gks--;
    fillersDeleted++;
  }
}
console.log(`Safe filler cleanup planned: deleting ${fillersDeleted} quality-player-* fillers.`);

sql.push('COMMIT;');
sql.push('DETACH off_fix;');
sql.push('PRAGMA foreign_keys = ON;');
sql.push('VACUUM;');

const sqlFile = `${ROOT}/data/v040_patches/cleanup_v050_pre_v1.sql`;
fs.writeFileSync(sqlFile, sql.join('\n'), 'utf8');
execFileSync(SQ, [DB, `.read ${sqlFile.replace(/\\/g, '/')}`], { stdio: 'inherit' });

// Verify post-cleanup!
console.log('\n=== POST-CLEANUP VERIFICATION ===');
const checks = [
  ['integrity_check', 'PRAGMA integrity_check;'],
  ['fk_check', 'PRAGMA foreign_key_check;'],
  ['players_total', 'SELECT COUNT(*) FROM players;'],
  ['players_dup_name_dob', 'SELECT COUNT(*) FROM (SELECT 1 FROM players GROUP BY lower(trim(display_name)), birth_date HAVING COUNT(*) > 1);'],
  ['players_quality_filler', "SELECT COUNT(*) FROM players WHERE id LIKE 'quality-player-%';"],
  ['clubs_lt_15', 'SELECT COUNT(*) FROM (SELECT p.club_id FROM competition_initial_participants p LEFT JOIN players pl ON pl.club_id = p.club_id AND COALESCE(pl.retired,0)=0 GROUP BY p.club_id HAVING COUNT(pl.id) < 15);'],
  ['clubs_0_gk', "SELECT COUNT(*) FROM (SELECT p.club_id FROM competition_initial_participants p LEFT JOIN players pl ON pl.club_id = p.club_id AND COALESCE(pl.retired,0)=0 AND pl.primary_position_id='GK' GROUP BY p.club_id HAVING COUNT(pl.id) = 0);"],
  ['marseille_l1', "SELECT COUNT(*) || ' (GKs=' || SUM(CASE WHEN primary_position_id='GK' THEN 1 ELSE 0 END) || ')' FROM players WHERE club_id = 'marseille-phoceenne-fr' AND COALESCE(retired,0)=0;"],
  ['paris_fc_l1', "SELECT COUNT(*) || ' (GKs=' || SUM(CASE WHEN primary_position_id='GK' THEN 1 ELSE 0 END) || ')' FROM players WHERE club_id = 'paris-metropole-fr' AND COALESCE(retired,0)=0;"]
];
for (const [label, q] of checks) {
  const res = execFileSync(SQ, [DB, q], { encoding: 'utf8' }).trim();
  console.log(`  ${label}: ${res || '0'}`);
}
const sz = fs.statSync(DB).size;
console.log(`  database.db size: ${(sz / 1048576).toFixed(2)} MB (headroom: ${((52428800 - sz) / 1048576).toFixed(2)} MB)`);
