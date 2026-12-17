import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const clubs = JSON.parse(fs.readFileSync(`${ROOT}/data/phase1_clubs_map.json`, 'utf8'));
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crests`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

async function downloadBuffer(url, retries = 3) {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) {
        await new Promise(r => setTimeout(r, i * 2500));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      return { buf, ct };
    } catch (e) {
      if (i === retries) throw e;
      await new Promise(r => setTimeout(r, i * 1500));
    }
  }
}

async function run() {
  let ok = 0, skipped = 0, failed = [];
  for (let i = 0; i < clubs.length; i++) {
    const c = clubs[i];
    const outPath = `${OUT_DIR}/${c.club_id}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
      skipped++;
      ok++;
      continue;
    }
    if (!c.crest_url) {
      failed.push(`${c.club_id}: no url`);
      continue;
    }
    try {
      const { buf, ct } = await downloadBuffer(c.crest_url);
      let ext = '.png';
      if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg';
      else if (ct.includes('webp')) ext = '.webp';
      else if (ct.includes('svg')) ext = '.svg';

      if (ext === '.webp') {
        fs.writeFileSync(outPath, buf);
      } else {
        const tmpFile = `${TMP_DIR}/${c.club_id}${ext}`;
        fs.writeFileSync(tmpFile, buf);
        try {
          execFileSync(CWEBP, ['-q', '80', '-m', '6', '-quiet', tmpFile, '-o', outPath], { stdio: 'ignore' });
        } catch {
          // Fallback via ffmpeg (handles odd PNG/GIF/etc.)
          execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpFile, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' });
        }
        try { fs.unlinkSync(tmpFile); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
        ok++;
      } else {
        failed.push(`${c.club_id}: empty output`);
      }
    } catch (e) {
      failed.push(`${c.club_id}: ${e.message}`);
    }
    if ((i + 1) % 30 === 0) {
      console.log(`Progress: ${i + 1}/${clubs.length} (ok: ${ok}, failed: ${failed.length})`);
    }
    await new Promise(r => setTimeout(r, 180));
  }

  let totalBytes = 0;
  for (const f of fs.readdirSync(OUT_DIR)) {
    totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  }
  console.log(`\nDone! Crests converted to WebP: ${ok} / ${clubs.length} (skipped: ${skipped})`);
  console.log(`Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(ok, 1) / 1024).toFixed(1)} KB/crest)`);
  if (failed.length) console.log('Failed:', failed.slice(0, 20));
}

run().catch(console.error);
