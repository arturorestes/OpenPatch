import { execFileSync } from 'child_process';

const DB = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/out/database.db';
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const td = new TextDecoder('utf-8', { fatal: true });

const tables = JSON.parse(execFileSync(SQ, ['-json', DB, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"], { encoding: 'utf8' }));
let totalBad = 0;

for (const { name: tbl } of tables) {
  const cols = JSON.parse(execFileSync(SQ, ['-json', DB, `PRAGMA table_info("${tbl}");`], { encoding: 'utf8' }));
  const textCols = cols.filter(c => /CHAR|TEXT|CLOB|^$/i.test(c.type || 'TEXT')).map(c => c.name);
  if (!textCols.length) continue;
  for (const col of textCols) {
    let out;
    try {
      out = execFileSync(SQ, [DB, `SELECT rowid || '|' || hex(CAST("${col}" AS BLOB)) FROM "${tbl}" WHERE typeof("${col}")='text';`], { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 });
    } catch { continue; }
    let bad = 0;
    for (const line of out.split(/\r?\n/)) {
      if (!line) continue;
      const idx = line.indexOf('|');
      const rowid = line.slice(0, idx);
      const hex = line.slice(idx + 1);
      if (!hex) continue;
      const buf = Buffer.from(hex, 'hex');
      try {
        td.decode(buf);
      } catch {
        if (bad < 5) console.log(`BAD UTF-8: ${tbl}.${col} rowid=${rowid} hex=${hex}`);
        bad++;
        totalBad++;
      }
    }
    if (bad > 0) console.log(`>>> ${tbl}.${col}: ${bad} bad rows`);
  }
}
console.log(`\nTOTAL INVALID UTF-8 CELLS ACROSS ENTIRE DB: ${totalBad}`);

// Also check the exact timestamp of the screenshot vs our fix:
// And check nations table directly!
console.log('\n=== CHECKING nations (all columns, first 10 rows with non-ASCII) ===');
const nOut = execFileSync(SQ, [DB, "SELECT id, name, hex(CAST(name AS BLOB)) FROM nations WHERE name LIKE '%ç%' OR name LIKE '%ã%' OR name LIKE '%é%' OR length(CAST(name AS BLOB)) != length(name) LIMIT 10;"], { encoding: 'utf8' });
console.log(nOut.trim());
