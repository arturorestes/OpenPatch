import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const TMP = `${ROOT}/data/tmp_opt1`;
fs.mkdirSync(TMP, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';

const JOBS = [
  { name: 'stadiums',        dir: `${ROOT}/assets/stadiums`,        vf: 'scale=360:-2',                                   q: '72' },
  { name: 'clubs',           dir: `${ROOT}/assets/clubs`,           vf: 'scale=192:192:force_original_aspect_ratio=decrease', q: '78' },
  { name: 'nations_crests',  dir: `${ROOT}/assets/nations_crests`,  vf: 'scale=192:192:force_original_aspect_ratio=decrease', q: '78' },
  { name: 'competitions',    dir: `${ROOT}/assets/competitions`,    vf: 'scale=192:192:force_original_aspect_ratio=decrease', q: '78' },
  { name: 'sponsors',        dir: `${ROOT}/assets/sponsors`,        vf: 'scale=192:192:force_original_aspect_ratio=decrease', q: '78' },
  { name: 'managers_studio', dir: `${ROOT}/assets/managers_studio`, vf: 'scale=192:192',                                    q: '75' },
  { name: 'referees_studio', dir: `${ROOT}/assets/referees_studio`, vf: 'scale=192:192',                                    q: '75' },
  { name: 'players_ea',      dir: `${ROOT}/assets/players_ea`,      vf: 'scale=192:192',                                    q: '75' },
];

async function runJob(job) {
  const files = fs.readdirSync(job.dir).filter(f => f.endsWith('.webp'));
  let beforeBytes = 0, afterBytes = 0, idx = 0, done = 0;
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= files.length) break;
      const f = files[i];
      const full = path.join(job.dir, f);
      const origSize = fs.statSync(full).size;
      beforeBytes += origSize;

      const tmpPng = `${TMP}/p_${job.name}_${wid}_${i}.png`;
      const tmpWebp = `${TMP}/w_${job.name}_${wid}_${i}.webp`;
      try {
        await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', full, '-vf', job.vf, '-frames:v', '1', tmpPng]);
        await execFileAsync(CWEBP, ['-q', job.q, '-m', '6', '-quiet', tmpPng, '-o', tmpWebp]);
        const newSize = fs.statSync(tmpWebp).size;
        if (newSize > 150 && newSize < origSize) {
          fs.copyFileSync(tmpWebp, full);
          afterBytes += newSize;
        } else {
          afterBytes += origSize;
        }
      } catch {
        afterBytes += origSize;
      } finally {
        try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
        try { if (fs.existsSync(tmpWebp)) fs.unlinkSync(tmpWebp); } catch {}
      }

      done++;
      if (done % 2500 === 0 || done === files.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  [${job.name}] ${done}/${files.length} (${el}s) | ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB`);
      }
    }
  }

  await Promise.all(Array.from({ length: 16 }, (_, k) => worker(k + 1)));
  return { name: job.name, count: files.length, beforeBytes, afterBytes };
}

async function main() {
  let totB = 0, totA = 0;
  for (const job of JOBS) {
    const r = await runJob(job);
    totB += r.beforeBytes;
    totA += r.afterBytes;
  }
  console.log(`\n=== OPTIMIZATION COMPLETE ===`);
  console.log(`Total assets: ${(totB / 1048576).toFixed(2)} MB -> ${(totA / 1048576).toFixed(2)} MB (saved ${((totB - totA) / 1048576).toFixed(2)} MB, -${((1 - totA / totB) * 100).toFixed(1)}%)`);
}

main().catch(console.error);
