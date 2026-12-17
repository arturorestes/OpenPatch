import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUT_DIR = `${ROOT}/assets/players`;
const TMP_DIR = `${ROOT}/data/tmp_faces_1to1`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';

async function upgradeOne(file, wid) {
  const inPath = path.join(OUT_DIR, file);
  const tmpPng = path.join(TMP_DIR, `u_${wid}_${file}.png`);
  const tmpWebp = path.join(TMP_DIR, `u_${wid}_${file}.webp`);

  // Studio color enhancement (gentle contrast/saturation/brightness + crisp unsharp)
  // Scale height to 246px (small 10px top breathing room so head never clips in circles),
  // pad left/right symmetrically on pure white 256x256 (1:1) canvas, anchored at bottom-center!
  const vf = [
    "eq=contrast=1.06:brightness=0.015:saturation=1.10:gamma=1.02",
    "unsharp=3:3:0.55:3:3:0.0",
    "scale=256:248:force_original_aspect_ratio=decrease",
    "pad=256:256:(256-iw)/2:256-ih:color=white"
  ].join(',');

  try {
    await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inPath, '-vf', vf, '-frames:v', '1', tmpPng]);
    await execFileAsync(CWEBP, ['-q', '82', '-m', '5', '-quiet', tmpPng, '-o', tmpWebp]);
    fs.renameSync(tmpWebp, inPath);
    return true;
  } finally {
    try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
    try { if (fs.existsSync(tmpWebp)) fs.unlinkSync(tmpWebp); } catch {}
  }
}

async function run() {
  const files = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp'));
  console.log(`Upgrading ${files.length} faces to 256x256 (1:1) + studio color filter...`);
  const t0 = Date.now();
  let ok = 0, failed = 0, idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= files.length) break;
      try {
        await upgradeOne(files[i], wid);
        ok++;
      } catch {
        failed++;
      }
      if ((ok + failed) % 200 === 0) {
        console.log(`  Upgraded ${ok + failed}/${files.length}...`);
      }
    }
  }

  await Promise.all(Array.from({ length: 8 }, (_, k) => worker(k + 1)));

  let totalBytes = 0;
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s! ok=${ok}, failed=${failed}, total=${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(ok, 1) / 1024).toFixed(1)} KB/face)`);
}

run().catch(console.error);
