import fs from 'fs';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const TMP = `${ROOT}/data/tmp_ab_diff`;
fs.mkdirSync(TMP, { recursive: true });

// 1. Diff ZIP entries between OpenPatch-0.1.0.fsim (PASSED) and OpenPatch-1.0.1.fsim (FAILED)
const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z1 = [System.IO.Compression.ZipFile]::OpenRead('D:\\Users\\artur.feijo\\Documents\\OpenPatch-0.1.0.fsim')
$z2 = [System.IO.Compression.ZipFile]::OpenRead('D:\\Users\\artur.feijo\\Documents\\OpenPatch-1.0.1.fsim')
$s1 = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($e in $z1.Entries) { [void]$s1.Add($e.FullName) }
$added = @()
foreach ($e in $z2.Entries) {
  if (-not $s1.Contains($e.FullName)) {
    $added += $e.FullName
    $out = '${TMP}/' + ($e.FullName -replace '/','__')
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $out, $true)
  }
}
$m1 = (New-Object System.IO.StreamReader($z1.GetEntry('manifest.json').Open())).ReadToEnd()
$m2 = (New-Object System.IO.StreamReader($z2.GetEntry('manifest.json').Open())).ReadToEnd()
$db1 = $z1.GetEntry('database.db').Length
$db2 = $z2.GetEntry('database.db').Length
$z1.Dispose(); $z2.Dispose()
Write-Output "=== MANIFEST 0.1.0 (PASSED) ==="
Write-Output $m1
Write-Output "=== MANIFEST 1.0.1 (FAILED) ==="
Write-Output $m2
Write-Output "=== DB SIZES: 0.1.0=$db1 vs 1.0.1=$db2 ==="
Write-Output "=== ADDED ENTRIES IN 1.0.1: $($added.Count) ==="
$added | Out-File -Encoding utf8 '${TMP}/added.txt'
`;
console.log(execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));

// 2. Full decode test via ffmpeg on EVERY SINGLE added .webp file + inspect metadata/colorspace/pixel format!
const added = fs.readFileSync(`${TMP}/added.txt`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
let decodeErrors = [];
let weirdFiles = [];
for (const rel of added) {
  const f = `${TMP}/${rel.replace(/\//g, '__')}`;
  const sz = fs.statSync(f).size;
  const buf = fs.readFileSync(f);
  const chunk = buf.slice(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const flags = buf[20];
    // check ICCP (0x20), EXIF (0x08), XMP (0x04), ANIM (0x02)
    if (flags & (0x20 | 0x08 | 0x04 | 0x02)) {
      weirdFiles.push(`${rel} (VP8X flags=0x${flags.toString(16)}, ${sz}B)`);
    }
  }
  try {
    await execFileAsync(FFMPEG, ['-v', 'error', '-i', f, '-f', 'null', '-']);
  } catch (e) {
    decodeErrors.push(`${rel}: ${e.stderr || e.message}`);
  }
}
console.log(`Decoded ${added.length} added files -> decodeErrors: ${decodeErrors.length}`);
if (decodeErrors.length) console.log('DECODE ERRORS:', decodeErrors);
console.log(`VP8X metadata flags (ICCP/EXIF/XMP/ANIM): ${weirdFiles.length}`);
if (weirdFiles.length) console.log('WEIRD VP8X:', weirdFiles.slice(0, 20));
