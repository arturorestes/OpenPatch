import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/players_ea`;
const TMP_DIR = `${ROOT}/data/tmp_ea_faces`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

const limitArg = process.argv.find(a => a.startsWith('--limit='));
const minCaArg = process.argv.find(a => a.startsWith('--min-ca='));
const concurrencyArg = process.argv.find(a => a.startsWith('--concurrency='));

const LIMIT = limitArg ? Number(limitArg.split('=')[1]) : 999999;
const MIN_CA = minCaArg ? Number(minCaArg.split('=')[1]) : 65;
const CONCURRENCY = concurrencyArg ? Number(concurrencyArg.split('=')[1]) : 8;

async function processOne(item, tag) {
  const outPath = `${OUT_DIR}/${item.id}.webp`;
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) {
    return 'skipped';
  }

  // Try FC25 official transparent PNG CDN (fallback to FC24 if needed)
  let buf = null;
  const urls = [
    `https://ratings-images-prod.pulse.ea.com/FC25/full/player-portraits/p${item.ea_id}.png`,
    `https://ratings-images-prod.pulse.ea.com/FC24/full/player-portraits/p${item.ea_id}.png`,
  ];
  for (const u of urls) {
    try {
      const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.startsWith('image/')) {
          buf = Buffer.from(await res.arrayBuffer());
          break;
        }
      }
    } catch {}
  }
  if (!buf || buf.length < 1500) return 'not_found';

  const tmpIn = `${TMP_DIR}/in_${tag}.png`;
  const tmpOut = `${TMP_DIR}/out_${tag}.png`;
  fs.writeFileSync(tmpIn, buf);

  try {
    // Native transparent studio PNG -> composite onto pure white 256x256 (1:1), subtle studio color enhancement
    // EA FC portraits are already 1:1 studio head-and-shoulders cutouts with transparent alpha!
    const filter = [
      "color=c=white:s=256x256[bg]",
      "[0:v]scale=256:256:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg]",
      "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
    ].join(';');

    await execFileAsync(FFMPEG, [
      '-y', '-loglevel', 'error',
      '-i', tmpIn,
      '-filter_complex', filter,
      '-frames:v', '1',
      tmpOut
    ]);

    await execFileAsync(CWEBP, ['-q', '82', '-m', '5', '-quiet', tmpOut, '-o', outPath]);
    return 'ok';
  } finally {
    try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
    try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch {}
  }
}

async function run() {
  const all = JSON.parse(fs.readFileSync(`${DATA}/ea_face_targets.json`, 'utf8'));
  const targets = all.filter(x => x.ca >= MIN_CA).slice(0, LIMIT);
  console.log(`Processing ${targets.length} EA FC studio transparent PNG faces (minCA=${MIN_CA}, concurrency=${CONCURRENCY})...`);

  const t0 = Date.now();
  let ok = 0, skipped = 0, notFound = 0, failed = 0, idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      try {
        const st = await processOne(targets[i], `ea${wid}_${i}`);
        if (st === 'ok') ok++;
        else if (st === 'skipped') skipped++;
        else notFound++;
      } catch {
        failed++;
      }
      const done = ok + skipped + notFound + failed;
      if (done % 250 === 0 || done === targets.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        const rate = (done / Math.max(Number(el), 0.1)).toFixed(1);
        console.log(`  EA Faces progress: ${done}/${targets.length} (${el}s, ${rate}/s) | ok: ${ok}, skipped: ${skipped}, 404: ${notFound}, err: ${failed}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, (_, k) => worker(k + 1)));

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp'));
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
  console.log(`Total EA Studio WebP faces on disk: ${files.length} (${(totalBytes / 1024 / 1024).toFixed(2)} MB, avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/face)`);
}

run().catch(console.error);
