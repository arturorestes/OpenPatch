import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';

// 1. Write pure UTF-8 SQL file to fix the 11 managers
const fixes = [
  ['abdullah-balci-tr', 'Sergen Yalçın'],
  ['andres-bernedo-cl', 'Daniel Morón'],
  ['aaron-benitez-cl', 'Daniel Garnero'],
  ['adrian-bastias-cl', 'Fernando Gago'],
  ['alvaro-baldomar-bo', 'Alejandro Restrepo'],
  ['angelo-barba-pe', 'Pablo Guede'],
  ['alcides-barro-py', 'Vitamina Sánchez'],
  ['adalid-ballivian-bo', 'Eduardo Villegas'],
  ['aron-boyer-ve', 'Álvaro Recoba'],
  ['arijon-bungart-de', 'Sandro Wagner'],
  ['adam-bates-sc', 'Stephen Robinson']
];
const sqlLines = ['BEGIN TRANSACTION;'];
for (const [id, name] of fixes) {
  sqlLines.push(`UPDATE managers SET display_name = '${name.replace(/'/g, "''")}' WHERE id = '${id}';`);
}
sqlLines.push('COMMIT;');
sqlLines.push('VACUUM;');
const sqlFile = `${ROOT}/data/v040_patches/fix_managers_utf8_v050.sql`;
fs.writeFileSync(sqlFile, sqlLines.join('\n'), 'utf8');
execFileSync(SQ, [DB, `.read ${sqlFile.replace(/\\/g, '/')}`], { stdio: 'inherit' });

// 2. Verify ZERO invalid UTF-8 bytes in managers, players, clubs, stadiums, referees!
const checkTables = [
  ['managers', 'id', 'display_name'],
  ['players', 'id', 'display_name'],
  ['clubs', 'id', 'name'],
  ['stadiums', 'id', 'name'],
  ['referees', 'id', 'name']
];
const td = new TextDecoder('utf-8', { fatal: true });
for (const [tbl, idCol, nameCol] of checkTables) {
  // Query hex representation so sqlite3 CLI never mangles invalid bytes!
  const out = execFileSync(SQ, [DB, `SELECT ${idCol} || '|' || hex(CAST(${nameCol} AS BLOB)) FROM ${tbl} WHERE ${nameCol} IS NOT NULL;`], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  let bad = 0;
  for (const line of out.split(/\r?\n/)) {
    if (!line) continue;
    const [id, hex] = line.split('|');
    if (!hex) continue;
    const buf = Buffer.from(hex, 'hex');
    try {
      td.decode(buf);
    } catch {
      console.log(`INVALID UTF-8 in ${tbl}.${nameCol} id=${id} hex=${hex}`);
      bad++;
    }
  }
  console.log(`UTF-8 check ${tbl}.${nameCol}: ${bad} invalid rows`);
}

// 3. Confirm the 11 managers read back cleanly as UTF-8
const verifyOut = execFileSync(SQ, [DB, `SELECT id, display_name FROM managers WHERE id IN (${fixes.map(f => `'${f[0]}'`).join(',')});`], { encoding: 'utf8' });
console.log('Verified managers:\n' + verifyOut.trim());
