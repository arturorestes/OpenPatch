import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';
import { removeBackground } from '@imgly/background-removal-node';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
process.chdir(ROOT);
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/players`;
const TMP_DIR = `${ROOT}/data/tmp_faces_proc`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

const limitArg = process.argv.find(a => a.startsWith('--limit='));
const minCaArg = process.argv.find(a => a.startsWith('--min-ca='));
const concurrencyArg = process.argv.find(a => a.startsWith('--concurrency='));

const LIMIT = limitArg ? Number(limitArg.split('=')[1]) : 999999;
const MIN_CA = minCaArg ? Number(minCaArg.split('=')[1]) : 75;
const CONCURRENCY = concurrencyArg ? Number(concurrencyArg.split('=')[1]) : 3;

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
  const bigUrl = item.url.replace('/portrait/header/', '/portrait/big/');
  for (const u of [bigUrl, item.url]) {
    try {
      const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const c = res.headers.get('content-type') || '';
        if (c.startsWith('image/')) {
          buf = Buffer.from(await res.arrayBuffer());
          ct = c;
          break;
        }
      }
    } catch {}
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

    // Composite onto pure white 256x256 (1:1) canvas with studio color enhancement & 8px top breathing room
    const filter = [
      "color=c=white:s=256x256[bg]",
      "[0:v]crop=w=iw:h=min(ih\\,iw*1.32):x=0:y=0,scale=256:248:force_original_aspect_ratio=decrease,eq=contrast=1.06:brightness=0.015:saturation=1.10:gamma=1.02,unsharp=3:3:0.55:3:3:0.0[fg]",
      "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
    ].join(';');

    await execFileAsync(FFMPEG, [
      '-y', '-loglevel', 'error',
      '-i', srcForComposite,
      '-filter_complex', filter,
      '-frames:v', '1',
      tmpFinalPng
    ]);

    await execFileAsync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmpFinalPng, '-o', outPath]);
    return { status: alreadyWhite ? 'ok_fast_white' : 'ok_bg_removed' };
  } finally {
    for (const f of [tmpIn, tmpFg, tmpFinalPng]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
    }
  }
}

async function run() {
  const all = JSON.parse(fs.readFileSync(`${DATA}/face_targets.json`, 'utf8'));
  const targets = all.filter(x => x.ca >= MIN_CA).slice(0, LIMIT);
  console.log(`Processing ${targets.length} player faces (minCA=${MIN_CA}, limit=${LIMIT}, concurrency=${CONCURRENCY})...`);

  const t0 = Date.now();
  let okFast = 0, okBg = 0, skipped = 0, failed = 0;
  let idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      try {
        const res = await processOne(targets[i], `w${wid}_${i}`);
        if (res.status === 'skipped') skipped++;
        else if (res.status === 'ok_fast_white') okFast++;
        else if (res.status === 'ok_bg_removed') okBg++;
        else failed++;
      } catch (e) {
        if (failed < 3) console.error('ERR:', targets[i].id, e.message?.slice(0, 160));
        failed++;
      }
      const done = okFast + okBg + skipped + failed;
      if (done % 50 === 0 || done === targets.length) {
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        const rate = (done / Math.max(Number(elapsed), 0.1)).toFixed(1);
        console.log(`  Progress: ${done}/${targets.length} (${elapsed}s, ${rate}/s) | bgRemoved: ${okBg}, fastWhite: ${okFast}, skipped: ${skipped}, failed: ${failed}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, (_, k) => worker(k + 1)));

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp'));
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
  console.log(`Total WebP player faces on disk: ${files.length} (${(totalBytes / 1024 / 1024).toFixed(2)} MB, avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/face)`);
}

run().catch(console.error);
