import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';

// 1. Remove orphan player .webp files from assets/players_ea/
const dbPlayerIds = new Set(JSON.parse(execFileSync(SQ, ['-json', DB, 'SELECT id FROM players;'], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })).map(r => r.id));
const pDir = `${ROOT}/assets/players_ea`;
let orphansRemoved = 0, bytesSaved = 0;
for (const f of fs.readdirSync(pDir)) {
  if (!f.endsWith('.webp')) continue;
  const id = f.slice(0, -5);
  if (!dbPlayerIds.has(id)) {
    const fp = path.join(pDir, f);
    bytesSaved += fs.statSync(fp).size;
    fs.unlinkSync(fp);
    orphansRemoved++;
  }
}
console.log(`Removed ${orphansRemoved} orphan player WebP files (${(bytesSaved / 1024).toFixed(1)} KB saved).`);

// 2. Fix 2 preferred_foot='either' -> 'both' and inspect/fix 17 stadiums with capacity <= 0
const zeroCap = execFileSync(SQ, [DB, 'SELECT id, name, capacity FROM stadiums WHERE capacity IS NULL OR capacity <= 0;'], { encoding: 'utf8' }).trim();
console.log('Stadiums with capacity <= 0:\n' + zeroCap);

const sql = [
  'BEGIN TRANSACTION;',
  "UPDATE players SET preferred_foot = 'both' WHERE preferred_foot = 'either';",
  'UPDATE stadiums SET capacity = 5000 WHERE capacity IS NULL OR capacity <= 0;',
  'COMMIT;',
  'VACUUM;'
].join('\n');
const sqlFile = `${ROOT}/data/v040_patches/audit_polish_v050.sql`;
fs.writeFileSync(sqlFile, sql, 'utf8');
execFileSync(SQ, [DB, `.read ${sqlFile.replace(/\\/g, '/')}`], { stdio: 'inherit' });

console.log('Post-fix checks:');
console.log('  preferred_foot=either:', execFileSync(SQ, [DB, "SELECT COUNT(*) FROM players WHERE preferred_foot='either';"], { encoding: 'utf8' }).trim());
console.log('  stadiums capacity<=0:', execFileSync(SQ, [DB, 'SELECT COUNT(*) FROM stadiums WHERE capacity IS NULL OR capacity <= 0;'], { encoding: 'utf8' }).trim());
console.log('  integrity_check:', execFileSync(SQ, [DB, 'PRAGMA integrity_check;'], { encoding: 'utf8' }).trim());
console.log('  fk_check:', execFileSync(SQ, [DB, 'PRAGMA foreign_key_check;'], { encoding: 'utf8' }).trim() || '0');
console.log('  database.db MB:', (fs.statSync(DB).size / 1048576).toFixed(2));
