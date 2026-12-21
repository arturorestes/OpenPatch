import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const FSIM = 'D:/Users/artur.feijo/Documents/OpenPatch-0.5.0.fsim';
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const td = new TextDecoder('utf-8', { fatal: true });

function q(sql) {
  return execFileSync(SQ, [DB, sql], { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 }).trim();
}
function qJson(sql) {
  const out = q(`-json`); // unused
}
function rows(sql) {
  const out = execFileSync(SQ, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 }).trim();
  return out ? JSON.parse(out) : [];
}

console.log('====================================================');
console.log('1. ZIP & COMPRESSION AUDIT (OpenPatch-0.5.0.fsim)');
console.log('====================================================');
const buf = fs.readFileSync(FSIM);
const eocd = buf.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
const cdOff = buf.readUInt32LE(eocd + 16);
const cdCount = buf.readUInt16LE(eocd + 10);

let p = cdOff;
const seenNames = new Set();
let dupNames = 0, nonAscii = 0, zeroBytes = 0, badFlags = 0, badMethod = 0, corruptWebp = 0, animWebp = 0;
let manifest = null, zipDbHash = null, dbUsize = 0, dbCsize = 0, dbMethod = -1;
const catStats = {};
const zipIdsByCat = {};

for (let i = 0; i < cdCount; i++) {
  const method = buf.readUInt16LE(p + 10);
  const flags = buf.readUInt16LE(p + 8);
  const csize = buf.readUInt32LE(p + 20);
  const usize = buf.readUInt32LE(p + 24);
  const nlen = buf.readUInt16LE(p + 28);
  const elen = buf.readUInt16LE(p + 30);
  const clen = buf.readUInt16LE(p + 32);
  const lOff = buf.readUInt32LE(p + 42);
  const name = buf.toString('utf8', p + 46, p + 46 + nlen);
  const ln = buf.readUInt16LE(lOff + 26);
  const le = buf.readUInt16LE(lOff + 28);
  const ds = lOff + 30 + ln + le;

  if (seenNames.has(name)) dupNames++;
  seenNames.add(name);
  if (/[^a-zA-Z0-9_\-./]/.test(name)) nonAscii++;
  if (usize === 0) zeroBytes++;
  if (flags !== 0) badFlags++;

  if (name === 'manifest.json') {
    if (method !== 8) badMethod++;
    const raw = zlib.inflateRawSync(buf.subarray(ds, ds + csize));
    manifest = JSON.parse(raw.toString('utf8'));
  } else if (name === 'database.db') {
    dbMethod = method;
    dbUsize = usize;
    dbCsize = csize;
    if (method !== 8) badMethod++;
    const raw = zlib.inflateRawSync(buf.subarray(ds, ds + csize));
    zipDbHash = 'sha256:' + crypto.createHash('sha256').update(raw).digest('hex');
  } else if (name.endsWith('.webp')) {
    if (method !== 0) badMethod++;
    const data = buf.subarray(ds, ds + csize);
    const riff = data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
    if (!riff) corruptWebp++;
    if (data.length >= 21 && data.toString('ascii', 12, 16) === 'VP8X' && (data[20] & 0x02)) animWebp++;

    const parts = name.split('/');
    const cat = parts[1] || 'other';
    const id = parts[2]?.slice(0, -5) || '';
    if (!catStats[cat]) catStats[cat] = { count: 0, bytes: 0, maxBytes: 0, maxFile: '', over20k: 0 };
    catStats[cat].count++;
    catStats[cat].bytes += usize;
    if (usize > catStats[cat].maxBytes) { catStats[cat].maxBytes = usize; catStats[cat].maxFile = id; }
    if (usize > 20480) catStats[cat].over20k++;
    if (!zipIdsByCat[cat]) zipIdsByCat[cat] = [];
    zipIdsByCat[cat].push(id);
  }
  p += 46 + nlen + elen + clen;
}

const diskDb = fs.readFileSync(DB);
const diskDbHash = 'sha256:' + crypto.createHash('sha256').update(diskDb).digest('hex');

console.log(`FSIM total size: ${(buf.length/1048576).toFixed(2)} MB | entries: ${cdCount}`);
console.log(`manifest.json: v=${manifest.version} rev=${manifest.revision} schema=${manifest.database_schema_version} pkg=${manifest.package_id}`);
console.log(`database.db: raw=${(dbUsize/1048576).toFixed(2)} MB | deflated=${(dbCsize/1048576).toFixed(2)} MB (ratio ${((1-dbCsize/dbUsize)*100).toFixed(1)}%) | <50MB=${dbUsize < 52428800}`);
console.log(`SHA-256 match (manifest == zip == disk): ${manifest.content_hash === zipDbHash && zipDbHash === diskDbHash}`);
console.log(`Issues: dupNames=${dupNames}, nonAscii=${nonAscii}, zeroBytes=${zeroBytes}, badFlags=${badFlags}, badMethod=${badMethod}, corruptWebp=${corruptWebp}, animWebp=${animWebp}`);
console.log('\nWebP Compression Breakdown by Category:');
for (const [cat, st] of Object.entries(catStats).sort((a,b) => b[1].bytes - a[1].bytes)) {
  console.log(`  ${cat.padEnd(14)} count=${String(st.count).padStart(5)}  total=${(st.bytes/1048576).toFixed(2).padStart(6)} MB  avg=${(st.bytes/st.count/1024).toFixed(1).padStart(5)} KB  max=${(st.maxBytes/1024).toFixed(1).padStart(6)} KB (${st.maxFile})  >20KB=${st.over20k}`);
}

console.log('\n====================================================');
console.log('2. ORPHAN ASSETS CHECK (ZIP vs database.db)');
console.log('====================================================');
const tableForCat = {
  clubs: 'clubs',
  stadiums: 'stadiums',
  players: 'players',
  managers: 'managers',
  referees: 'referees',
  nations: 'nations',
  competitions: 'competitions',
  sponsors: 'sponsors'
};
let totalOrphans = 0;
for (const [cat, tbl] of Object.entries(tableForCat)) {
  const dbIds = new Set(rows(`SELECT id FROM ${tbl};`).map(r => r.id));
  const zIds = zipIdsByCat[cat] || [];
  const orphans = zIds.filter(id => !dbIds.has(id));
  totalOrphans += orphans.length;
  console.log(`  ${cat.padEnd(14)} zip=${zIds.length} | db=${dbIds.size} | orphans=${orphans.length}` + (orphans.length ? ` (e.g. ${orphans.slice(0,5).join(', ')})` : ''));
}

console.log('\n====================================================');
console.log('3. DATABASE INTEGRITY, UTF-8 & RUNTIME SAFETY');
console.log('====================================================');
console.log(`PRAGMA quick_check:       ${q('PRAGMA quick_check;')}`);
console.log(`PRAGMA integrity_check:   ${q('PRAGMA integrity_check;')}`);
console.log(`PRAGMA foreign_key_check: ${q('PRAGMA foreign_key_check;') || '0'}`);

// Check every text column of every table for invalid UTF-8
const tables = rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';");
let utf8Bad = 0;
for (const { name: tbl } of tables) {
  const cols = rows(`PRAGMA table_info("${tbl}");`).filter(c => /CHAR|TEXT|CLOB|^$/i.test(c.type || 'TEXT'));
  for (const c of cols) {
    const out = execFileSync(SQ, [DB, `SELECT hex(CAST("${c.name}" AS BLOB)) FROM "${tbl}" WHERE typeof("${c.name}")='text';`], { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 });
    for (const hex of out.split(/\r?\n/)) {
      if (!hex) continue;
      try { td.decode(Buffer.from(hex, 'hex')); } catch { utf8Bad++; }
    }
  }
}
console.log(`UTF-8 invalid cells across ALL tables: ${utf8Bad}`);

const checks = [
  ['players: empty/null display_name', "SELECT COUNT(*) FROM players WHERE display_name IS NULL OR trim(display_name)='';"],
  ['players: invalid birth_date format', "SELECT COUNT(*) FROM players WHERE birth_date IS NULL OR birth_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';"],
  ['players: invalid month/day in birth_date', "SELECT COUNT(*) FROM players WHERE CAST(substr(birth_date,6,2) AS INT) NOT BETWEEN 1 AND 12 OR CAST(substr(birth_date,9,2) AS INT) NOT BETWEEN 1 AND 31;"],
  ['players: age < 14 on 2027-01-01', "SELECT COUNT(*) FROM players WHERE COALESCE(retired,0)=0 AND CAST(substr(birth_date,1,4) AS INT) >= 2013;"],
  ['players: age > 48 on 2027-01-01', "SELECT COUNT(*) FROM players WHERE COALESCE(retired,0)=0 AND CAST(substr(birth_date,1,4) AS INT) <= 1978;"],
  ['players: CA out of [1, 100] or NULL', "SELECT COUNT(*) FROM players WHERE current_ability IS NULL OR current_ability < 1 OR current_ability > 100;"],
  ['players: invalid preferred_foot', "SELECT COUNT(*) FROM players WHERE preferred_foot NOT IN ('left','right','both');"],
  ['players: GK with NULL attr_gk_reflexes', "SELECT COUNT(*) FROM players WHERE primary_position_id='GK' AND attr_gk_reflexes IS NULL;"],
  ['players: outfield with NULL attr_pace', "SELECT COUNT(*) FROM players WHERE primary_position_id!='GK' AND attr_pace IS NULL;"],
  ['players: duplicate (lower(name), birth_date)', "SELECT COUNT(*) FROM (SELECT 1 FROM players GROUP BY lower(trim(display_name)), birth_date HAVING COUNT(*) > 1);"],
  ['players: invalid contract_end_date format', "SELECT COUNT(*) FROM players WHERE contract_end_date IS NOT NULL AND contract_end_date != '' AND contract_end_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';"],
  ['managers: empty/null display_name', "SELECT COUNT(*) FROM managers WHERE display_name IS NULL OR trim(display_name)='';"],
  ['managers: duplicate club_id (2+ managers)', "SELECT COUNT(*) FROM (SELECT 1 FROM managers WHERE club_id IS NOT NULL GROUP BY club_id HAVING COUNT(*) > 1);"],
  ['managers: invalid birth_date format', "SELECT COUNT(*) FROM managers WHERE birth_date IS NOT NULL AND birth_date != '' AND birth_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';"],
  ['managers: overall out of [1, 100]', "SELECT COUNT(*) FROM managers WHERE overall < 1 OR overall > 100;"],
  ['clubs: empty/null name', "SELECT COUNT(*) FROM clubs WHERE name IS NULL OR trim(name)='';"],
  ['clubs: duplicate (name, nation_id)', "SELECT COUNT(*) FROM (SELECT 1 FROM clubs GROUP BY lower(trim(name)), nation_id HAVING COUNT(*) > 1);"],
  ['clubs: reputation out of [1, 10]', "SELECT COUNT(*) FROM clubs WHERE reputation < 1 OR reputation > 10;"],
  ['clubs: missing stadium_id', "SELECT COUNT(*) FROM clubs WHERE stadium_id IS NULL OR stadium_id='';"],
  ['stadiums: empty/null name', "SELECT COUNT(*) FROM stadiums WHERE name IS NULL OR trim(name)='';"],
  ['stadiums: capacity <= 0', "SELECT COUNT(*) FROM stadiums WHERE capacity IS NULL OR capacity <= 0;"],
  ['referees: empty/null name', "SELECT COUNT(*) FROM referees WHERE name IS NULL OR trim(name)='';"],
  ['referees: invalid birth_date format', "SELECT COUNT(*) FROM referees WHERE birth_date IS NOT NULL AND birth_date != '' AND birth_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';"],
  ['playable clubs: < 15 active players', "SELECT COUNT(*) FROM (SELECT p.club_id FROM competition_initial_participants p LEFT JOIN players pl ON pl.club_id=p.club_id AND COALESCE(pl.retired,0)=0 GROUP BY p.club_id HAVING COUNT(pl.id) < 15);"],
  ['playable clubs: 0 active GKs', "SELECT COUNT(*) FROM (SELECT p.club_id FROM competition_initial_participants p LEFT JOIN players pl ON pl.club_id=p.club_id AND COALESCE(pl.retired,0)=0 AND pl.primary_position_id='GK' GROUP BY p.club_id HAVING COUNT(pl.id) = 0);"],
  ['playable clubs: only 1 active GK', "SELECT COUNT(*) FROM (SELECT p.club_id FROM competition_initial_participants p LEFT JOIN players pl ON pl.club_id=p.club_id AND COALESCE(pl.retired,0)=0 AND pl.primary_position_id='GK' GROUP BY p.club_id HAVING COUNT(pl.id) = 1);"],
  ['clubs in 2+ league tiers of same nation', "SELECT COUNT(*) FROM (SELECT ip.club_id, c.nation_id FROM competition_initial_participants ip JOIN competitions c ON c.id=ip.competition_id WHERE c.format='league' AND c.scope='national' AND c.level IS NOT NULL GROUP BY ip.club_id, c.nation_id HAVING COUNT(DISTINCT c.level) > 1);"],
  ['game_state rows (should be 0)', "SELECT COUNT(*) FROM game_state;"],
  ['sponsors: non-ASCII photo/id', "SELECT COUNT(*) FROM sponsors WHERE photo GLOB '*[^ -~]*' OR id GLOB '*[^ -~]*';"]
];
console.log('\nData Quality & Runtime Safety Checks:');
for (const [label, sql] of checks) {
  const val = q(sql);
  const flag = (val === '0') ? 'PASS' : 'WARN';
  console.log(`  [${flag}] ${label.padEnd(46)} = ${val}`);
}

console.log('\n--- Extra detail for any WARN ---');
console.log('preferred_foot values:', q('SELECT preferred_foot, COUNT(*) FROM players GROUP BY preferred_foot;'));
console.log('clubs with age <= 1978:', q("SELECT id, display_name, birth_date, club_id FROM players WHERE COALESCE(retired,0)=0 AND CAST(substr(birth_date,1,4) AS INT) <= 1978 LIMIT 10;"));
console.log('clubs with 1 GK (sample 10):', q("SELECT c.id, c.name, c.nation_id, COUNT(pl.id) AS gks FROM competition_initial_participants p JOIN clubs c ON c.id=p.club_id LEFT JOIN players pl ON pl.club_id=p.club_id AND COALESCE(pl.retired,0)=0 AND pl.primary_position_id='GK' GROUP BY p.club_id HAVING gks = 1 LIMIT 10;"));
console.log('multi-tier clubs:', q("SELECT ip.club_id, c.nation_id, group_concat(c.id || '(L' || c.level || ')') FROM competition_initial_participants ip JOIN competitions c ON c.id=ip.competition_id WHERE c.format='league' AND c.scope='national' AND c.level IS NOT NULL GROUP BY ip.club_id, c.nation_id HAVING COUNT(DISTINCT c.level) > 1 LIMIT 10;"));
