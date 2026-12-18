import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const STAD = `${ROOT}/assets/stadiums`;
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const outDir = 'C:/Users/artur.feijo/.gemini/antigravity/brain/4033b30d-2866-468f-88e7-d0302256986a/scratch';

const rep = JSON.parse(fs.readFileSync(`${ROOT}/data/stadiums_aerial_batch1_strict.json`, 'utf8'));
const badTitles = ['Berlin Luftbild Olympiastadion', 'Salford and Trafford Park', 'Vista do terreno'];
const toRevert = rep.filter(x => badTitles.some(b => x.title.includes(b)) || (x.nation === 'cl' && x.title.includes('Buenos Aires')));
console.log('Reverting:', toRevert.map(x => `${x.id}(${x.name})`).join(', '));

if (toRevert.length > 0) {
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
}

const good = ['arena-maracana-carioca-br', ...rep.filter(x => !toRevert.includes(x)).map(x => x.id)];
fs.writeFileSync(`${ROOT}/data/stadiums_aerial_done.json`, JSON.stringify(good, null, 2));
console.log('Verified clean aerial/exterior stadiums:', good.length);

const pick = good.slice(0, 15);
const args = [];
for (const id of pick) args.push('-i', `${STAD}/${id}.webp`);
const scales = pick.map((_, i) => `[${i}:v]scale=180:120[v${i}]`).join(';');
const inputs = pick.map((_, i) => `[v${i}]`).join('');
const layouts = pick.map((_, i) => `${(i % 3) * 180}_${Math.floor(i / 3) * 120}`).join('|');
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args, '-filter_complex', `${scales};${inputs}xstack=inputs=${pick.length}:layout=${layouts}`, `${outDir}/aerial_stadiums_sample.png`]);
console.log('Contact sheet created!');
