import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const STAD = `${ROOT}/assets/stadiums`;
const rep = JSON.parse(fs.readFileSync(`${ROOT}/data/stadiums_aerial_round3.json`, 'utf8'));
const badIdx = new Set([3, 10, 18, 27, 29, 35, 44, 64]); // 0-based indices of the 8 mismatches
const toRevert = rep.filter((_, i) => badIdx.has(i));
console.log('Reverting 8 from Round 3:', toRevert.map(x => x.name).join(', '));

const idsStr = toRevert.map(x => `'assets/stadiums/${x.id}.webp'`).join(',');
const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead('D:\\Users\\artur.feijo\\Documents\\OpenPatch-0.3.0.fsim')
foreach ($w in @(${idsStr})) {
  $e = $z.GetEntry($w)
  if ($null -ne $e) {
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, '${STAD}/' + $e.Name, $true)
  }
}
$z.Dispose()
`;
execFileSync('powershell', ['-NoProfile', '-Command', ps]);

const done = JSON.parse(fs.readFileSync(`${ROOT}/data/stadiums_aerial_done.json`, 'utf8'));
const revertSet = new Set(toRevert.map(x => x.id));
const cleaned = done.filter(id => !revertSet.has(id));
fs.writeFileSync(`${ROOT}/data/stadiums_aerial_done.json`, JSON.stringify(cleaned, null, 2));
console.log('Clean verified aerial/exterior stadiums total:', cleaned.length);
