import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { removeBackground } from '@imgly/background-removal-node';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/managers`;
const TMP_DIR = `${ROOT}/data/tmp_mgr_faces`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';

const CONCURRENCY = 3;

async function isAlreadyWhiteBg(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 }
  );
  if (stdout.length < 16 * 16 * 4) return false;
  const pts = [[0, 0], [15, 0], [0, 4], [15, 4]];
  let whitePts = 0;
  for (const [x, y] of pts) {
    const i = (y * 16 + x) * 4;
    const r = stdout[i], g = stdout[i + 1], b = stdout[i + 2], a = stdout[i + 3];
    if (a < 20 || (r > 240 && g > 240 && b > 240)) whitePts++;
  }
  return whitePts >= 4;
}

async function processOne(item, tag) {
  const outPath = `${OUT_DIR}/${item.id}.webp`;
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) {
    return { status: 'skipped' };
  }

  let buf = null, ct = '';
  for (let a = 1; a <= 3; a++) {
    try {
      const res = await fetch(item.url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (res.status === 429) { await new Promise(r => setTimeout(r, a * 2500)); continue; }
      if (!res.ok) break;
      const c = res.headers.get('content-type') || '';
      if (!c.startsWith('image/')) break;
      buf = Buffer.from(await res.arrayBuffer());
      ct = c;
      break;
    } catch {
      await new Promise(r => setTimeout(r, a * 1200));
    }
  }
  if (!buf || buf.length < 500) return { status: 'download_fail' };

  const inExt = ct.includes('png') ? '.png' : (ct.includes('webp') ? '.webp' : '.jpg');
  const tmpIn = `${TMP_DIR}/in_${tag}${inExt}`;
  const tmpFg = `${TMP_DIR}/fg_${tag}.png`;
  const tmpFinalPng = `${TMP_DIR}/out_${tag}.png`;
  fs.writeFileSync(tmpIn, buf);

  try {
    const alreadyWhite = await isAlreadyWhiteBg(tmpIn);
    let srcForComposite = tmpIn;

    if (!alreadyWhite) {
      const blob = new Blob([buf], { type: ct.split(';')[0] || 'image/jpeg' });
      const outBlob = await removeBackground(blob, {
        model: 'small',
        output: { format: 'image/png', quality: 0.9 }
      });
      fs.writeFileSync(tmpFg, Buffer.from(await outBlob.arrayBuffer()));
      srcForComposite = tmpFg;
    }

    // Standardize to 256x256 (1:1) pure white canvas, head-and-shoulders crop from top, studio color enhancement
    const filter = [
      "color=c=white:s=256x256[bg]",
      "[0:v]crop=w=iw:h=min(ih\\,iw*1.20):x=0:y=0,scale=256:248:force_original_aspect_ratio=decrease,eq=contrast=1.06:brightness=0.015:saturation=1.10:gamma=1.02,unsharp=3:3:0.55:3:3:0.0[fg]",
      "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
    ].join(';');

    await execFileAsync(FFMPEG, [
      '-y', '-loglevel', 'error',
      '-i', srcForComposite,
      '-filter_complex', filter,
      '-frames:v', '1',
      tmpFinalPng
    ]);

    await execFileAsync(CWEBP, ['-q', '82', '-m', '5', '-quiet', tmpFinalPng, '-o', outPath]);
    return { status: alreadyWhite ? 'ok_fast_white' : 'ok_bg_removed' };
  } finally {
    for (const f of [tmpIn, tmpFg, tmpFinalPng]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
    }
  }
}

async function run() {
  const targets = JSON.parse(fs.readFileSync(`${DATA}/manager_face_targets.json`, 'utf8'));
  console.log(`Processing ${targets.length} manager faces (concurrency=${CONCURRENCY})...`);

  const t0 = Date.now();
  let okFast = 0, okBg = 0, skipped = 0, failed = 0;
  let idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      try {
        const res = await processOne(targets[i], `m${wid}_${i}`);
        if (res.status === 'skipped') skipped++;
        else if (res.status === 'ok_fast_white') okFast++;
        else if (res.status === 'ok_bg_removed') okBg++;
        else failed++;
      } catch {
        failed++;
      }
      const done = okFast + okBg + skipped + failed;
      if (done % 30 === 0 || done === targets.length) {
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  Managers progress: ${done}/${targets.length} (${elapsed}s) | bgRemoved: ${okBg}, fastWhite: ${okFast}, skipped: ${skipped}, failed: ${failed}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, (_, k) => worker(k + 1)));

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp'));
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
  console.log(`Total WebP manager faces on disk: ${files.length} (${(totalBytes / 1024 / 1024).toFixed(2)} MB, avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/face)`);
}

run().catch(console.error);
