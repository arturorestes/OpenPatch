import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const OP_FSIM = 'D:/Users/artur.feijo/Documents/OpenPatch-0.2.0.fsim';
const FSR_FSIM = 'H:/Downloads/FootSim-Real-1.0.0.fsim';
const LUCS_FSIM = 'H:/Downloads/lucsfn-v2.0.fsim';

// 1. Compare ZIP headers, compression methods, manifest keys, and check ALL entry magic bytes & sizes in OpenPatch-0.2.0.fsim
const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Inspect-Zip($path, $label) {
  $z = [System.IO.Compression.ZipFile]::OpenRead($path)
  $m = $z.GetEntry('manifest.json')
  $sr = New-Object System.IO.StreamReader($m.Open())
  $mj = $sr.ReadToEnd(); $sr.Close()
  $compStored = 0; $compDeflate = 0
  $maxImgBytes = 0; $maxImgName = ''
  $minImgBytes = 999999999; $minImgName = ''
  $badMagic = @()
  $nonAscii = @()
  $exts = @{}
  foreach ($e in $z.Entries) {
    if ($e.Length -eq $e.CompressedLength) { $compStored++ } else { $compDeflate++ }
    if ($e.FullName -match '[^\\x20-\\x7E]') { $nonAscii += $e.FullName }
    if ($e.FullName -like 'assets/*') {
      $ext = [System.IO.Path]::GetExtension($e.FullName).ToLower()
      $exts[$ext] = ($exts[$ext] + 1)
      if ($e.Length -gt $maxImgBytes) { $maxImgBytes = $e.Length; $maxImgName = $e.FullName }
      if ($e.Length -lt $minImgBytes) { $minImgBytes = $e.Length; $minImgName = $e.FullName }
      if ($label -eq 'OpenPatch') {
        $s = $e.Open()
        $buf = New-Object byte[] 12
        $n = $s.Read($buf, 0, 12)
        $s.Close()
        $h1 = [System.Text.Encoding]::ASCII.GetString($buf, 0, 4)
        $h2 = [System.Text.Encoding]::ASCII.GetString($buf, 8, 4)
        if ($n -lt 12 -or $h1 -ne 'RIFF' -or $h2 -ne 'WEBP') {
          $badMagic += ($e.FullName + ' (' + $h1 + '/' + $h2 + ')')
        }
      }
    }
  }
  $z.Dispose()
  Write-Output "=== $label ==="
  Write-Output "Manifest: $mj"
  Write-Output "Entries: stored=$compStored, deflated=$compDeflate | nonAscii=$($nonAscii.Count)"
  Write-Output "Asset exts: $(($exts.GetEnumerator() | ForEach-Object { $_.Key + '=' + $_.Value }) -join ', ')"
  Write-Output "Max asset: $maxImgBytes B ($maxImgName) | Min asset: $minImgBytes B ($minImgName)"
  if ($label -eq 'OpenPatch') {
    Write-Output "Bad WEBP magic: $($badMagic.Count) $($badMagic -join ', ')"
  }
}
Inspect-Zip '${OP_FSIM}' 'OpenPatch'
Inspect-Zip '${FSR_FSIM}' 'FootSim-Real'
Inspect-Zip '${LUCS_FSIM}' 'lucsfn-v2.0'
`;
console.log(execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));

// 2. Check database.db inside OpenPatch-0.2.0.fsim for WAL files, schema diffs, orphaned references across ALL tables!
const dbPath = `${ROOT}/out/database.db`;
console.log('=== CHECKING OUT/DATABASE.DB WAL/SHM & ORPHAN REFS ===');
console.log('WAL exists:', fs.existsSync(`${dbPath}-wal`), 'SHM exists:', fs.existsSync(`${dbPath}-shm`));

const tables = JSON.parse(execFileSync(SQLITE3, ['-json', dbPath, "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"], { encoding: 'utf8' })).map(r => r.name);
const badRefs = [];
for (const t of tables) {
  const cols = JSON.parse(execFileSync(SQLITE3, ['-json', dbPath, `PRAGMA table_info("${t}");`], { encoding: 'utf8' })).map(c => c.name);
  if (cols.includes('player_id')) {
    const cnt = parseInt(execFileSync(SQLITE3, [dbPath, `SELECT COUNT(*) FROM "${t}" WHERE player_id IS NOT NULL AND player_id NOT IN (SELECT id FROM players);`], { encoding: 'utf8' }).trim(), 10);
    if (cnt > 0) badRefs.push(`${t}.player_id -> ${cnt} dangling`);
  }
  if (cols.includes('club_id')) {
    const cnt = parseInt(execFileSync(SQLITE3, [dbPath, `SELECT COUNT(*) FROM "${t}" WHERE club_id IS NOT NULL AND club_id NOT IN (SELECT id FROM clubs);`], { encoding: 'utf8' }).trim(), 10);
    if (cnt > 0) badRefs.push(`${t}.club_id -> ${cnt} dangling`);
  }
  if (cols.includes('stadium_id')) {
    const cnt = parseInt(execFileSync(SQLITE3, [dbPath, `SELECT COUNT(*) FROM "${t}" WHERE stadium_id IS NOT NULL AND stadium_id NOT IN (SELECT id FROM stadiums);`], { encoding: 'utf8' }).trim(), 10);
    if (cnt > 0) badRefs.push(`${t}.stadium_id -> ${cnt} dangling`);
  }
}
console.log('Dangling references across all tables:', badRefs.length, badRefs);

// 3. Check if any clubs/players/stadiums/managers/referees/sponsors have empty or NULL names
const emptyNames = execFileSync(SQLITE3, [dbPath, `
  SELECT 'empty_clubs', COUNT(*) FROM clubs WHERE name IS NULL OR TRIM(name)='';
  SELECT 'empty_stadiums', COUNT(*) FROM stadiums WHERE name IS NULL OR TRIM(name)='';
  SELECT 'empty_players', COUNT(*) FROM players WHERE display_name IS NULL OR TRIM(display_name)='';
  SELECT 'empty_managers', COUNT(*) FROM managers WHERE display_name IS NULL OR TRIM(display_name)='';
  SELECT 'empty_referees', COUNT(*) FROM referees WHERE name IS NULL OR TRIM(name)='';
  SELECT 'empty_sponsors', COUNT(*) FROM sponsors WHERE name IS NULL OR TRIM(name)='';
  SELECT 'clubs_lineup_missing', COUNT(*) FROM clubs c WHERE (SELECT COUNT(*) FROM club_lineup l WHERE l.club_id=c.id) < 11;
`], { encoding: 'utf8' });
console.log('\n=== DATA SANITY CHECKS ===\n' + emptyNames.trim());
