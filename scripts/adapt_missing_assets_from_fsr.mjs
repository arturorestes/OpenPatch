import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const FSIM = 'H:/Downloads/FootSim-Real-1.0.0.fsim';
const MAPS = JSON.parse(fs.readFileSync(`${ROOT}/data/v095_patches/fsr_asset_maps.json`, 'utf8'));
const STAGE = `${ROOT}/data/tmp_fsr_stage`;
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';

const DIRS = {
  clubs: `${ROOT}/assets/clubs`,
  stadiums: `${ROOT}/assets/stadiums`,
  players: `${ROOT}/assets/players_ea`,
  managers: `${ROOT}/assets/managers_studio`,
  referees: `${ROOT}/assets/referees_studio`,
};
for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(STAGE, { recursive: true });

// 1. Build reverse map (fsr_zip_path -> { cat, ourId }) ONLY for assets missing in DreamPatch
const want = {};
for (const cat of ['clubs', 'stadiums', 'players', 'managers', 'referees']) {
  const existing = new Set(fs.readdirSync(DIRS[cat]).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  let missingCount = 0;
  for (const [ourId, fsrId] of Object.entries(MAPS[cat])) {
    if (existing.has(ourId)) continue;
    const zPath = `assets/${cat}/${fsrId}.webp`;
    if (!want[zPath]) {
      want[zPath] = { cat, ourId };
      missingCount++;
    }
  }
  console.log(`Missing candidates in ${cat}: ${missingCount}`);
}

const wantPath = `${STAGE}/want.json`;
fs.writeFileSync(wantPath, JSON.stringify(want));

// 2. Single fast PowerShell pass to extract ONLY wanted entries from the ZIP
console.log('\nExtracting only missing candidate assets from FootSim-Real ZIP...');
const psScript = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$want = Get-Content -Raw '${wantPath}' | ConvertFrom-Json
$zip = [System.IO.Compression.ZipFile]::OpenRead('${FSIM}')
$extracted = 0
foreach ($e in $zip.Entries) {
  $hit = $want.PSObject.Properties[$e.FullName]
  if ($null -ne $hit) {
    $v = $hit.Value
    $sub = '${STAGE}/' + $v.cat
    if (-not (Test-Path $sub)) { New-Item -ItemType Directory -Force -Path $sub | Out-Null }
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, ($sub + '/' + $v.ourId + '.webp'), $true)
    $extracted++
  }
}
$zip.Dispose()
Write-Output "Extracted $extracted missing candidate files."
`;
const psFile = `${STAGE}/extract.ps1`;
fs.writeFileSync(psFile, psScript, 'utf8');
console.log(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile], { encoding: 'utf8' }).trim());

async function checkAlpha(filePath) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG, ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 32 * 32 * 4) return false;
    let t = 0;
    for (let i = 3; i < stdout.length; i += 4) if (stdout[i] < 240) t++;
    return t >= 20;
  } catch { return false; }
}

async function isCleanStudioBg(filePath) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG, ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 16 * 16 * 4) return false;
    // Strict studio check: all 4 upper corner/side pixels must be transparent OR near-white
    const pts = [[0, 0], [15, 0], [0, 2], [15, 2]];
    return pts.every(([x, y]) => {
      const i = (y * 16 + x) * 4;
      const r = stdout[i], g = stdout[i + 1], b = stdout[i + 2], a = stdout[i + 3];
      return a < 40 || (r > 232 && g > 232 && b > 232);
    });
  } catch { return false; }
}

async function processCategory(cat, mode) {
  const srcDir = `${STAGE}/${cat}`;
  if (!fs.existsSync(srcDir)) return { added: 0, rejected: 0 };
  const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.webp'));
  console.log(`\nProcessing ${files.length} candidates for ${cat} (${mode})...`);
  let added = 0, rejected = 0, idx = 0;
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= files.length) break;
      const f = files[i];
      const inPath = path.join(srcDir, f);
      const outPath = path.join(DIRS[cat], f);
      const tmpPng = `${STAGE}/tmp_${cat}_${wid}_${i}.png`;

      try {
        if (mode === 'crest') {
          if (!(await checkAlpha(inPath))) { rejected++; continue; }
          await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inPath, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-frames:v', '1', tmpPng]);
          await execFileAsync(CWEBP, ['-q', '85', '-m', '5', '-quiet', tmpPng, '-o', outPath]);
          added++;
        } else if (mode === 'stadium') {
          await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inPath, '-vf', 'scale=400:-2', '-frames:v', '1', tmpPng]);
          await execFileAsync(CWEBP, ['-q', '78', '-m', '5', '-quiet', tmpPng, '-o', outPath]);
          added++;
        } else if (mode === 'face') {
          if (!(await isCleanStudioBg(inPath))) { rejected++; continue; }
          const filter = [
            "color=c=white:s=256x256[bg]",
            "[0:v]scale=256:250:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg]",
            "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
          ].join(';');
          await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inPath, '-filter_complex', filter, '-frames:v', '1', tmpPng]);
          await execFileAsync(CWEBP, ['-q', '82', '-m', '5', '-quiet', tmpPng, '-o', outPath]);
          added++;
        }
      } catch {
        rejected++;
      } finally {
        try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
      }

      const done = added + rejected;
      if (done % 1000 === 0 || done === files.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  [${cat}] ${done}/${files.length} (${el}s) | added: +${added}, rejected(non-standard): ${rejected}`);
      }
    }
  }

  await Promise.all(Array.from({ length: 16 }, (_, k) => worker(k + 1)));
  return { added, rejected };
}

async function run() {
  const rClubs = await processCategory('clubs', 'crest');
  const rStads = await processCategory('stadiums', 'stadium');
  const rMgrs = await processCategory('managers', 'face');
  const rRefs = await processCategory('referees', 'face');
  const rPls = await processCategory('players', 'face');

  console.log('\n=== ADAPTATION COMPLETE (100% DREAMPATCH GOLD STANDARD) ===');
  console.log(`Clubs added:    +${rClubs.added} (rejected opaque: ${rClubs.rejected})`);
  console.log(`Stadiums added: +${rStads.added}`);
  console.log(`Managers added: +${rMgrs.added} (rejected non-studio: ${rMgrs.rejected})`);
  console.log(`Referees added: +${rRefs.added} (rejected non-studio: ${rRefs.rejected})`);
  console.log(`Players added:  +${rPls.added} (rejected non-studio: ${rPls.rejected})`);
}

run().catch(console.error);
