import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const CRESTS_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_bgfix`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

async function checkCorners(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 }
  );
  if (stdout.length < 16 * 16 * 4) return { kind: 'error' };
  const idx = (x, y) => (y * 16 + x) * 4;
  const corners = [idx(0, 0), idx(15, 0), idx(0, 15), idx(15, 15)].map(i => ({
    r: stdout[i], g: stdout[i + 1], b: stdout[i + 2], a: stdout[i + 3]
  }));
  const opaque = corners.filter(c => c.a > 200);
  if (opaque.length < 3) return { kind: 'transparent' };
  const allBlack = opaque.every(c => c.r < 30 && c.g < 30 && c.b < 30);
  if (allBlack) return { kind: 'black', corners };
  const allWhite = opaque.every(c => c.r > 225 && c.g > 225 && c.b > 225);
  if (allWhite) return { kind: 'white', corners };
  return { kind: 'other_opaque', corners };
}

async function floodFillRemoveBg(filePath, targetKind) {
  // Decode full image to 256x256 RGBA (preserving aspect ratio)
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 }
  );
  // Get exact dimensions via ffprobe or infer from ffmpeg stderr — simpler: pad to 256x256 or probe dimensions
  // Actually, let's get w,h cleanly by scaling to exact 256x256? No, don't stretch! Read dimensions from webp header or probe via ffmpeg.
  const dimOut = execFileSync(FFMPEG, ['-i', filePath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  return dimOut;
}

function getDimensions(filePath) {
  try {
    execFileSync(FFMPEG, ['-i', filePath], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const err = (e.stderr || '').toString();
    const m = err.match(/,\s*(\d{2,4})x(\d{2,4})[\s,]/);
    if (m) return { w: Number(m[1]), h: Number(m[2]) };
  }
  return null;
}

function bfsStripBg(buf, w, h, kind) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const isBg = (p) => {
    const i = p * 4;
    const r = buf[i], g = buf[i + 1], b = buf[i + 2], a = buf[i + 3];
    if (a < 30) return true;
    if (kind === 'black') return r < 38 && g < 38 && b < 38;
    if (kind === 'white') return r > 220 && g > 220 && b > 220;
    return false;
  };

  const push = (x, y) => {
    const p = y * w + x;
    if (!visited[p] && isBg(p)) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  // Seed all 4 borders
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }

  while (head < tail) {
    const p = queue[head++];
    buf[p * 4 + 3] = 0; // set alpha = 0
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return tail;
}

async function fixViaTmCdn(tmClubId, outPath, tmpTag) {
  const url = `https://tmssl.akamaized.net/images/wappen/head/${tmClubId}.png`;
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpPng = `${TMP_DIR}/${tmpTag}.png`;
  fs.writeFileSync(tmpPng, buf);
  execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmpPng, '-o', outPath], { stdio: 'ignore' });
  try { fs.unlinkSync(tmpPng); } catch {}
  const check = await checkCorners(outPath);
  return check.kind === 'transparent';
}

async function fixViaFloodFill(filePath, kind, tmpTag) {
  const dim = getDimensions(filePath);
  if (!dim) return false;
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 }
  );
  if (stdout.length < dim.w * dim.h * 4) return false;
  const buf = Buffer.from(stdout);
  const removed = bfsStripBg(buf, dim.w, dim.h, kind);
  if (removed < 20) return false;

  const tmpRaw = `${TMP_DIR}/${tmpTag}.rgba`;
  const tmpPng = `${TMP_DIR}/${tmpTag}.png`;
  fs.writeFileSync(tmpRaw, buf);
  execFileSync(FFMPEG, [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${dim.w}x${dim.h}`, '-i', tmpRaw,
    tmpPng
  ], { stdio: 'ignore' });
  execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmpPng, '-o', filePath], { stdio: 'ignore' });
  try { fs.unlinkSync(tmpRaw); fs.unlinkSync(tmpPng); } catch {}
  return true;
}

async function run() {
  const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const clubById = new Map(clubs.map(c => [c.club_id, c]));
  // Ensure Fluminense has its TM ID (2462)
  const flu = clubById.get('laranjeiras-tricolor-br');
  if (flu && !flu.tm_club_id) flu.tm_club_id = '2462';

  const files = fs.readdirSync(CRESTS_DIR).filter(f => f.endsWith('.webp'));
  console.log(`Scanning ${files.length} club crests for opaque black/white backgrounds...`);

  const badBlack = [];
  const badWhite = [];
  const badOther = [];
  let idx = 0;

  async function scanWorker() {
    while (true) {
      const i = idx++;
      if (i >= files.length) break;
      const f = files[i];
      const cid = f.replace('.webp', '');
      try {
        const res = await checkCorners(path.join(CRESTS_DIR, f));
        if (res.kind === 'black') badBlack.push(cid);
        else if (res.kind === 'white') badWhite.push(cid);
        else if (res.kind === 'other_opaque') badOther.push(cid);
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: 8 }, () => scanWorker()));

  console.log(`Scan results:`);
  console.log(`  - Transparent (clean): ${files.length - badBlack.length - badWhite.length - badOther.length}`);
  console.log(`  - Solid BLACK bg:      ${badBlack.length} (includes Flu? ${badBlack.includes('laranjeiras-tricolor-br')})`);
  console.log(`  - Solid WHITE bg:      ${badWhite.length}`);
  console.log(`  - Other opaque bg:     ${badOther.length}`);

  let fixedTm = 0, fixedBfs = 0, stillBad = 0;
  const toFix = [
    ...badBlack.map(cid => ({ cid, kind: 'black' })),
    ...badWhite.map(cid => ({ cid, kind: 'white' })),
  ];

  for (let i = 0; i < toFix.length; i++) {
    const { cid, kind } = toFix[i];
    const outPath = path.join(CRESTS_DIR, `${cid}.webp`);
    const club = clubById.get(cid);
    let ok = false;
    if (club?.tm_club_id) {
      try {
        ok = await fixViaTmCdn(club.tm_club_id, outPath, `tm_${i}`);
        if (ok) fixedTm++;
      } catch {}
    }
    if (!ok) {
      try {
        ok = await fixViaFloodFill(outPath, kind, `bfs_${i}`);
        if (ok) fixedBfs++;
      } catch {}
    }
    if (!ok) stillBad++;
  }

  console.log(`\n=== CREST BACKGROUND FIX SUMMARY ===`);
  console.log(`Fixed via clean TM transparent PNG: ${fixedTm}`);
  console.log(`Fixed via edge BFS flood-fill:      ${fixedBfs}`);
  console.log(`Still unfixed:                      ${stillBad}`);
  if (fs.existsSync(path.join(CRESTS_DIR, 'laranjeiras-tricolor-br.webp'))) {
    const fluCheck = await checkCorners(path.join(CRESTS_DIR, 'laranjeiras-tricolor-br.webp'));
    console.log(`Fluminense final check:             ${fluCheck.kind}`);
  }
}

run().catch(console.error);
