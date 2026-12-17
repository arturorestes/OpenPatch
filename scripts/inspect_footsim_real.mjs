import fs from 'fs';
import { execFileSync } from 'child_process';

const FSIM = 'H:/Downloads/FootSim-Real-1.0.0.fsim';
const TMP = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data/tmp_footsim_real';
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
fs.mkdirSync(TMP, { recursive: true });

// Use PowerShell ZipFile to summarize entries and extract manifest.json + database.db
const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead('${FSIM}')
$stats = @{}
$samples = @{}
foreach ($e in $zip.Entries) {
  if ($e.FullName -eq 'manifest.json' -or $e.FullName -eq 'database.db') {
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, '${TMP}/' + $e.Name, $true)
  }
  $parts = $e.FullName -split '/'
  $cat = if ($parts.Length -ge 2 -and $parts[0] -eq 'assets') { 'assets/' + $parts[1] } else { $parts[0] }
  if (-not $stats.ContainsKey($cat)) { $stats[$cat] = @{ count = 0; bytes = [int64]0; comp = [int64]0 } }
  $stats[$cat].count++
  $stats[$cat].bytes += $e.Length
  $stats[$cat].comp += $e.CompressedLength
  if (-not $samples.ContainsKey($cat)) { $samples[$cat] = @() }
  if ($samples[$cat].Count -lt 4) { $samples[$cat] += $e.FullName }
}
$zip.Dispose()
foreach ($k in ($stats.Keys | Sort-Object)) {
  $s = $stats[$k]
  $mb = [math]::Round($s.bytes / 1MB, 2)
  $avg = if ($s.count -gt 0) { [math]::Round($s.bytes / $s.count / 1KB, 1) } else { 0 }
  Write-Output ("$k | count=$($s.count) | size=" + $mb + "MB | avg=" + $avg + "KB | sample=" + ($samples[$k] -join ', '))
}
`;
const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
console.log('=== ZIP STRUCTURE ===');
console.log(out.trim());

console.log('\n=== MANIFEST.JSON ===');
console.log(fs.readFileSync(`${TMP}/manifest.json`, 'utf8'));

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

const OTHER_DB = `${TMP}/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const OUR_DB = `${ROOT}/out/database.db`;

function compareTable(tbl, col) {
  const b = new Map(q(BASE_DB, `SELECT id, ${col} AS v FROM ${tbl};`).map(r => [r.id, r.v]));
  const o = new Map(q(OTHER_DB, `SELECT id, ${col} AS v FROM ${tbl};`).map(r => [r.id, r.v]));
  const u = new Map(q(OUR_DB, `SELECT id, ${col} AS v FROM ${tbl};`).map(r => [r.id, r.v]));
  let oRen = 0, uRen = 0, both = 0, same = 0, onlyO = 0, onlyU = 0;
  for (const [id, bv] of b.entries()) {
    const ov = o.get(id), uv = u.get(id);
    const oCh = ov !== undefined && ov !== bv;
    const uCh = uv !== undefined && uv !== bv;
    if (oCh) oRen++;
    if (uCh) uRen++;
    if (oCh && uCh) { both++; if (ov === uv) same++; }
    if (oCh && !uCh) onlyO++;
    if (!oCh && uCh) onlyU++;
  }
  console.log(`${tbl.padEnd(14)} | base=${b.size} | FootSim-Real=${oRen} | DreamPatch=${uRen} | both=${both} (exact_same=${same}) | only_FSR=${onlyO} | only_DP=${onlyU}`);
}

console.log('\n=== DATABASE COMPARISON (vs base.db) ===');
compareTable('clubs', 'name');
compareTable('stadiums', 'name');
compareTable('sponsors', 'name');
compareTable('players', 'display_name');
compareTable('managers', 'display_name');
compareTable('referees', 'name');
compareTable('competitions', 'name');

// Integrity & duplicate check on FootSim-Real
const checks = execFileSync(SQLITE3, [OTHER_DB, `
  SELECT 'integrity', (SELECT * FROM pragma_integrity_check LIMIT 1);
  SELECT 'dup_players', COUNT(*) FROM (SELECT display_name, birth_date, club_id FROM players GROUP BY display_name, birth_date, club_id HAVING COUNT(*) > 1);
  SELECT 'dup_clubs', COUNT(*) FROM (SELECT name, nation_id FROM clubs GROUP BY name, nation_id HAVING COUNT(*) > 1);
  SELECT 'dup_managers', COUNT(*) FROM (SELECT display_name, nation_id FROM managers GROUP BY display_name, nation_id HAVING COUNT(*) > 1);
  SELECT 'dup_referees', COUNT(*) FROM (SELECT name, nation_id FROM referees GROUP BY name, nation_id HAVING COUNT(*) > 1);
`], { encoding: 'utf8' });
console.log('\n=== FOOTSIM-REAL INTEGRITY & DUPLICATES ===');
console.log(checks.trim());
