import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const clubs = JSON.parse(fs.readFileSync(`${ROOT}/data/ultimate_clubs.json`, 'utf8'));
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crests`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

async function downloadBuffer(url, retries = 3) {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (res.status === 429 || res.status >= 500) {
        await new Promise(r => setTimeout(r, i * 2000));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get('content-type') || '';
      if (!ct.startsWith('image/')) throw new Error(`Not image: ${ct}`);
      return { buf: Buffer.from(await res.arrayBuffer()), ct };
    } catch (e) {
      if (i === retries) throw e;
      await new Promise(r => setTimeout(r, i * 1000));
    }
  }
}

async function run() {
  const targets = clubs.filter(c => c.logo_url);
  console.log(`Downloading & converting ${targets.length} club crests to WebP (skipping existing)...`);
  let ok = 0, skipped = 0, failed = 0;
  let idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      const c = targets[i];
      const outPath = `${OUT_DIR}/${c.club_id}.webp`;
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
        skipped++;
        ok++;
        continue;
      }
      try {
        const { buf, ct } = await downloadBuffer(c.logo_url);
        let ext = '.png';
        if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg';
        else if (ct.includes('webp')) ext = '.webp';
        else if (ct.includes('svg')) ext = '.svg';

        if (ext === '.webp') {
          fs.writeFileSync(outPath, buf);
        } else {
          const tmpFile = `${TMP_DIR}/w${wid}_${i}${ext}`;
          fs.writeFileSync(tmpFile, buf);
          try {
            execFileSync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmpFile, '-o', outPath], { stdio: 'ignore' });
          } catch {
            execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpFile, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' });
          }
          try { fs.unlinkSync(tmpFile); } catch {}
        }
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
        else failed++;
      } catch {
        failed++;
      }
      if ((ok + failed) % 100 === 0) {
        console.log(`  Crests progress: ${ok + failed}/${targets.length} (ok: ${ok}, skipped: ${skipped}, failed: ${failed})`);
      }
      await new Promise(r => setTimeout(r, 60));
    }
  }

  await Promise.all([worker(1), worker(2), worker(3), worker(4)]);

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR);
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone! Total WebP crests on disk: ${files.length} (ok: ${ok}, skipped: ${skipped}, failed: ${failed})`);
  console.log(`Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/crest)`);
}

run().catch(console.error);
