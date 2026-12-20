import fs from 'fs';
import { execFileSync } from 'child_process';
import crypto from 'crypto';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT = `${ROOT}/out`;
const CRESTS_DIR = `${ROOT}/assets/clubs`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

fs.mkdirSync(OUT, { recursive: true });

function sqlStr(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

function cleanDisplay(s) {
  return String(s || '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Parse optional --photo-template="clubs/{id}.webp" (if null, leave clubs.photo untouched)
const photoArg = process.argv.find(a => a.startsWith('--photo-template='));
const photoTemplate = photoArg ? photoArg.split('=').slice(1).join('=') : null;

const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
const players = JSON.parse(fs.readFileSync(`${DATA}/ultimate_players.json`, 'utf8'));
const managers = JSON.parse(fs.readFileSync(`${DATA}/ultimate_managers.json`, 'utf8'));

// Copy clean base.db -> out/database.db
const dbPath = `${OUT}/database.db`;
fs.copyFileSync(`${DATA}/base.db`, dbPath);

const sqlLines = ['PRAGMA foreign_keys = OFF;', 'BEGIN TRANSACTION;'];

let clubCount = 0, stadiumCount = 0, crestCount = 0;
const seenStadiums = new Set();

for (const c of clubs) {
  const name = cleanDisplay(c.real_name);
  if (!name) continue;
  const hasCrest = fs.existsSync(`${CRESTS_DIR}/${c.club_id}.webp`);
  if (photoTemplate && hasCrest) {
    const photoVal = photoTemplate.replace('{id}', c.club_id);
    sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)}, photo = ${sqlStr(photoVal)} WHERE id = ${sqlStr(c.club_id)};`);
    crestCount++;
  } else {
    sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)} WHERE id = ${sqlStr(c.club_id)};`);
  }
  clubCount++;

  if (c.stadium_id && c.real_stadium && !seenStadiums.has(c.stadium_id)) {
    const stName = cleanDisplay(c.real_stadium);
    if (stName) {
      sqlLines.push(`UPDATE stadiums SET name = ${sqlStr(stName)} WHERE id = ${sqlStr(c.stadium_id)};`);
      seenStadiums.add(c.stadium_id);
      stadiumCount++;
    }
  }
}

let playerCount = 0;
for (const p of players) {
  const name = cleanDisplay(p.real_name);
  if (!name) continue;
  sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(p.id)};`);
  playerCount++;
}

let managerCount = 0;
for (const m of managers) {
  const name = cleanDisplay(m.real_name);
  if (!name) continue;
  sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(m.id)};`);
  managerCount++;
}

let sponsorCount = 0;
const sponsorsPath = `${DATA}/ultimate_sponsors.json`;
if (fs.existsSync(sponsorsPath)) {
  const sponsors = JSON.parse(fs.readFileSync(sponsorsPath, 'utf8'));
  for (const s of sponsors) {
    const name = cleanDisplay(s.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE sponsors SET name = ${sqlStr(name)} WHERE id = ${sqlStr(s.id)};`);
    sponsorCount++;
  }
}

// Safely remove confirmed same-club duplicate clones that already existed in base.db
let deletedClones = 0;
const clonesPath = `${DATA}/same_club_clones_to_delete.json`;
if (fs.existsSync(clonesPath)) {
  const clones = JSON.parse(fs.readFileSync(clonesPath, 'utf8'));
  const childTables = [
    'player_secondary_positions', 'club_lineup', 'club_bench',
    'player_specialties', 'player_specialty_progress', 'player_market_values',
    'player_market_value_history', 'player_season_stats', 'player_events',
    'player_transfer_history', 'player_knowledge', 'player_suspensions',
    'player_training_focus', 'player_monthly_snapshots', 'player_scouting_snapshots',
    'player_transfer_assessment_snapshots'
  ];
  for (const cl of clones) {
    for (const tbl of childTables) {
      sqlLines.push(`DELETE FROM ${tbl} WHERE player_id = ${sqlStr(cl.id)};`);
    }
    sqlLines.push(`DELETE FROM players WHERE id = ${sqlStr(cl.id)};`);
    deletedClones++;
  }
}

// Manual transfer fix: Renê Sousa -> Vitória
sqlLines.push(`UPDATE players SET display_name = 'Renê Sousa', club_id = 'salvador-leao-clube-br' WHERE id = 'raulisson-silva-br';`);

// Apply Club-by-Club Roster Auditor patches (players, managers, referees)
let patchPlayers = 0, patchManagers = 0, patchReferees = 0;
const patchDir = `${DATA}/club_review_patches`;
if (fs.existsSync(`${patchDir}/players_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${patchDir}/players_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchPlayers++;
  }
}
if (fs.existsSync(`${patchDir}/managers_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${patchDir}/managers_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchManagers++;
  }
}
if (fs.existsSync(`${patchDir}/referees_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${patchDir}/referees_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE referees SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchReferees++;
  }
}

// Apply v0.9 boost patches (EA FC 26 + FM24 players, Wikidata year+initials managers)
const v09Dir = `${DATA}/v09_patches`;
if (fs.existsSync(`${v09Dir}/players_v09_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v09Dir}/players_v09_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchPlayers++;
  }
}
if (fs.existsSync(`${v09Dir}/managers_v09_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v09Dir}/managers_v09_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchManagers++;
  }
}
if (fs.existsSync(`${v09Dir}/clubs_v091_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v09Dir}/clubs_v091_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}
if (fs.existsSync(`${v09Dir}/clubs_v092_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v09Dir}/clubs_v092_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}
if (fs.existsSync(`${v09Dir}/stadiums_v092_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v09Dir}/stadiums_v092_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE stadiums SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}

// Apply v0.9.3 subagent patches (stadiums 100%, players, managers, referees)
const v093Dir = `${DATA}/v093_patches`;
if (fs.existsSync(`${v093Dir}/stadiums_v093_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v093Dir}/stadiums_v093_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE stadiums SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}
if (fs.existsSync(`${v093Dir}/players_v093_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v093Dir}/players_v093_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchPlayers++;
  }
}
if (fs.existsSync(`${v093Dir}/managers_v093_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v093Dir}/managers_v093_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchManagers++;
  }
}
if (fs.existsSync(`${v093Dir}/referees_v093_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v093Dir}/referees_v093_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE referees SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchReferees++;
  }
}

// Apply v0.9.5 name patches (closing remaining real players, managers, referees)
const v095Dir = `${DATA}/v095_patches`;
if (fs.existsSync(`${v095Dir}/players_v095_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v095Dir}/players_v095_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchPlayers++;
  }
}
if (fs.existsSync(`${v095Dir}/managers_v095_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v095Dir}/managers_v095_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchManagers++;
  }
}
if (fs.existsSync(`${v095Dir}/referees_v095_patch.json`)) {
  const arr = JSON.parse(fs.readFileSync(`${v095Dir}/referees_v095_patch.json`, 'utf8'));
  for (const x of arr) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE referees SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
    patchReferees++;
  }
}

// Apply v0.9.6 Priority E name quality audit fixes
const v096Path = `${DATA}/v096_patches/priority_e_audit_patch.json`;
if (fs.existsSync(v096Path)) {
  const p = JSON.parse(fs.readFileSync(v096Path, 'utf8'));
  for (const x of (p.clubs || [])) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
  for (const x of (p.stadiums || [])) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE stadiums SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
  for (const x of (p.players || [])) {
    const name = cleanDisplay(x.real_name);
    if (!name) continue;
    sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}

// Apply v0.3.0 patches (14 club fixes, 47 new referees, 604 ESPN 2026 live transfers, 3,839 safe fictional filler removals)
const v030Dir = `${DATA}/v030_patches`;
let v030Transfers = 0, v030FillersRemoved = 0;
if (fs.existsSync(`${v030Dir}/clubs_v030_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v030Dir}/clubs_v030_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) sqlLines.push(`UPDATE clubs SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`);
  }
}
if (fs.existsSync(`${v030Dir}/referees_v030_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v030Dir}/referees_v030_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) { sqlLines.push(`UPDATE referees SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`); patchReferees++; }
  }
}
if (fs.existsSync(`${v030Dir}/managers_v030_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v030Dir}/managers_v030_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) { sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`); patchManagers++; }
  }
}
if (fs.existsSync(`${v030Dir}/transfers_v030_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v030Dir}/transfers_v030_patch.json`, 'utf8'))) {
    if (x.id && x.new_club_id) {
      sqlLines.push(`UPDATE players SET club_id = ${sqlStr(x.new_club_id)} WHERE id = ${sqlStr(x.id)};`);
      v030Transfers++;
    }
  }
}
if (fs.existsSync(`${v030Dir}/fillers_v030_delete.json`)) {
  const childTables = [
    'player_secondary_positions', 'club_lineup', 'club_bench',
    'player_specialties', 'player_specialty_progress', 'player_market_values',
    'player_market_value_history', 'player_season_stats', 'player_events',
    'player_transfer_history', 'player_knowledge', 'player_suspensions',
    'player_training_focus', 'player_monthly_snapshots', 'player_scouting_snapshots',
    'player_transfer_assessment_snapshots'
  ];
  for (const fl of JSON.parse(fs.readFileSync(`${v030Dir}/fillers_v030_delete.json`, 'utf8'))) {
    for (const tbl of childTables) {
      sqlLines.push(`DELETE FROM ${tbl} WHERE player_id = ${sqlStr(fl.id)};`);
    }
    sqlLines.push(`DELETE FROM players WHERE id = ${sqlStr(fl.id)};`);
    v030FillersRemoved++;
  }
}

// Apply v0.3.1 FM27 converter patches (names + contract_end_date)
const v031Dir = `${DATA}/v031_patches`;
if (fs.existsSync(`${v031Dir}/fm27_names_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v031Dir}/fm27_names_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) { sqlLines.push(`UPDATE players SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`); patchPlayers++; }
  }
}
if (fs.existsSync(`${v031Dir}/fm27_contracts_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v031Dir}/fm27_contracts_patch.json`, 'utf8'))) {
    if (x.id && x.contract_end_date) {
      sqlLines.push(`UPDATE players SET contract_end_date = ${sqlStr(x.contract_end_date)} WHERE id = ${sqlStr(x.id)};`);
    }
  }
}

// Apply v0.4.0 FM27 full expansion (transfers + 2,800 real players + extra filler replacements)
const v040Dir = `${DATA}/v040_patches`;
if (fs.existsSync(`${v040Dir}/fm27_transfers_v040_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v040Dir}/fm27_transfers_v040_patch.json`, 'utf8'))) {
    if (x.id && x.new_club_id) {
      sqlLines.push(`UPDATE players SET club_id = ${sqlStr(x.new_club_id)} WHERE id = ${sqlStr(x.id)};`);
    }
  }
}
if (fs.existsSync(`${v040Dir}/extra_fillers_v040_delete.json`)) {
  const childTables = [
    'player_secondary_positions', 'club_lineup', 'club_bench',
    'player_specialties', 'player_specialty_progress', 'player_market_values',
    'player_market_value_history', 'player_season_stats', 'player_events',
    'player_transfer_history', 'player_knowledge', 'player_suspensions',
    'player_training_focus', 'player_monthly_snapshots', 'player_scouting_snapshots',
    'player_transfer_assessment_snapshots'
  ];
  for (const fl of JSON.parse(fs.readFileSync(`${v040Dir}/extra_fillers_v040_delete.json`, 'utf8'))) {
    for (const tbl of childTables) {
      sqlLines.push(`DELETE FROM ${tbl} WHERE player_id = ${sqlStr(fl.id)};`);
    }
    sqlLines.push(`DELETE FROM players WHERE id = ${sqlStr(fl.id)};`);
  }
}
const v040YoungstersPath = `${v040Dir}/fm27_youngsters_insert.json`;
if (fs.existsSync(v040YoungstersPath)) {
  const sqlVal = (v) => (v === null || v === undefined) ? 'NULL' : (typeof v === 'number' ? String(v) : sqlStr(String(v)));
  const cols = [
    'id', 'display_name', 'birth_date', 'nation_id', 'current_ability',
    'primary_position_id', 'primary_effectiveness', 'preferred_foot',
    'attr_goalkeeping', 'attr_tackling', 'attr_physical', 'attr_positioning',
    'attr_pace', 'attr_passing', 'attr_technique', 'attr_finishing',
    'club_id', 'contract_salary', 'contract_end_date', 'reputation',
    'photo', 'f_id',
    'attr_gk_reflexes', 'attr_gk_positioning', 'attr_gk_handling',
    'attr_gk_agility', 'attr_gk_command', 'attr_gk_distribution',
    'height_cm', 'weight_kg', 'projection_peak', 'face_recipe'
  ];
  for (const row of JSON.parse(fs.readFileSync(v040YoungstersPath, 'utf8'))) {
    const vals = cols.map(c => sqlVal(row[c])).join(', ');
    sqlLines.push(`INSERT OR IGNORE INTO players (${cols.join(', ')}) VALUES (${vals});`);
  }
}

// Apply v0.4.1 Bloco C officials expansion (TM R2 + verified Wikidata P286/Q859528)
const v041Dir = `${DATA}/v041_patches`;
if (fs.existsSync(`${v041Dir}/managers_v041_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v041Dir}/managers_v041_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) { sqlLines.push(`UPDATE managers SET display_name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`); patchManagers++; }
  }
}
if (fs.existsSync(`${v041Dir}/referees_v041_patch.json`)) {
  for (const x of JSON.parse(fs.readFileSync(`${v041Dir}/referees_v041_patch.json`, 'utf8'))) {
    const name = cleanDisplay(x.real_name);
    if (name) { sqlLines.push(`UPDATE referees SET name = ${sqlStr(name)} WHERE id = ${sqlStr(x.id)};`); patchReferees++; }
  }
}

sqlLines.push('COMMIT;');
sqlLines.push('PRAGMA foreign_keys = ON;');
sqlLines.push('VACUUM;');

const sqlFile = `${OUT}/apply_updates.sql`;
fs.writeFileSync(sqlFile, sqlLines.join('\n'), 'utf8');

console.log(`Applying SQL updates (${sqlLines.length} statements) to ${dbPath}...`);
execFileSync(SQLITE3, [dbPath, `.read ${sqlFile.replace(/\\/g, '/')}`], { stdio: 'inherit' });

// Compute SHA256 of updated database.db
const hash = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');

console.log(`\n=== DATABASE UPDATED ===`);
console.log(`Clubs renamed:    ${clubCount}`);
console.log(`Stadiums renamed: ${stadiumCount}`);
console.log(`Club crests set:  ${crestCount} (template: ${photoTemplate || 'none'})`);
console.log(`Players renamed:  ${playerCount} (+${patchPlayers} club-review)`);
console.log(`Managers renamed: ${managerCount} (+${patchManagers} club-review)`);
console.log(`Referees renamed: ${patchReferees}`);
console.log(`Sponsors renamed: ${sponsorCount}`);
console.log(`Clones removed:   ${deletedClones}`);
console.log(`database.db SHA256: sha256:${hash}`);
