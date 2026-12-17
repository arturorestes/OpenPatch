import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const TMP_DIR = `${ROOT}/data/tmp_faces`;
fs.mkdirSync(TMP_DIR, { recursive: true });

function toThumbUrl(imgUrl, width = 160) {
  if (!imgUrl) return null;
  let u = imgUrl.replace(/^http:\/\//, 'https://');
  if (u.includes('Special:FilePath/') && !u.includes('width=')) {
    u += (u.includes('?') ? '&' : '?') + `width=${width}`;
  }
  return u;
}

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
      if (!ct.startsWith('image/')) throw new Error(`Non-image CT: ${ct}`);
      return { buf: Buffer.from(await res.arrayBuffer()), ct };
    } catch (e) {
      if (i === retries) throw e;
      await new Promise(r => setTimeout(r, i * 1500));
    }
  }
}

async function processList(items, outDir, label) {
  fs.mkdirSync(outDir, { recursive: true });
  const withImg = items.filter(x => x.img);
  console.log(`\n=== Downloading ${label}: ${withImg.length} with Wikimedia photos ===`);
  let ok = 0, skipped = 0, failed = 0;

  let idx = 0;
  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= withImg.length) break;
      const item = withImg[i];
      const outPath = `${outDir}/${item.id}.webp`;
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
        skipped++;
        ok++;
        continue;
      }
      try {
        const url = toThumbUrl(item.img, 160);
        const { buf, ct } = await downloadBuffer(url);
        let ext = '.jpg';
        if (ct.includes('png')) ext = '.png';
        else if (ct.includes('webp')) ext = '.webp';

        if (ext === '.webp') {
          fs.writeFileSync(outPath, buf);
        } else {
          const tmpFile = `${TMP_DIR}/${label}_${i}${ext}`;
          fs.writeFileSync(tmpFile, buf);
          try {
            execFileSync(CWEBP, ['-q', '75', '-m', '4', '-quiet', tmpFile, '-o', outPath], { stdio: 'ignore' });
          } catch {
            execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpFile, '-vf', 'scale=160:-1', '-c:v', 'libwebp', '-q:v', '75', outPath], { stdio: 'ignore' });
          }
          try { fs.unlinkSync(tmpFile); } catch {}
        }
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
        else failed++;
      } catch {
        failed++;
      }
      if ((ok + failed) % 100 === 0) {
        console.log(`  [${label}] ${ok + failed}/${withImg.length} (ok: ${ok}, skipped: ${skipped}, failed: ${failed})`);
      }
      await new Promise(r => setTimeout(r, 120));
    }
  }

  await Promise.all([worker(), worker()]);

  let totalBytes = 0;
  for (const f of fs.readdirSync(outDir)) {
    totalBytes += fs.statSync(path.join(outDir, f)).size;
  }
  console.log(`Done [${label}]: ${ok}/${withImg.length} ok (failed: ${failed}), total ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(ok, 1) / 1024).toFixed(1)} KB)`);
}

async function run() {
  const players = JSON.parse(fs.readFileSync(`${ROOT}/data/all_matched_players.json`, 'utf8'));
  const managers = JSON.parse(fs.readFileSync(`${ROOT}/data/all_matched_managers.json`, 'utf8'));
  await processList(managers, `${ROOT}/assets/managers`, 'managers');
  await processList(players, `${ROOT}/assets/players`, 'players');
}

run().catch(console.error);
