import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;
const OUT_DIR = `${ROOT}/assets/players_ea`;
const TMP_DIR = `${ROOT}/data/tmp_fotmob`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function parseCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

async function isTransparentOrWhite(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 }
  );
  if (stdout.length < 16 * 16 * 4) return false;
  const pts = [[0, 0], [15, 0]];
  return pts.every(([x, y]) => {
    const i = (y * 16 + x) * 4;
    return stdout[i + 3] < 40 || (stdout[i] > 235 && stdout[i + 1] > 235 && stdout[i + 2] > 235);
  });
}

async function processOne(item, tag) {
  const outPath = `${OUT_DIR}/${item.id}.webp`;
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) return 'skipped';

  const url = `https://images.fotmob.com/image_resources/playerimages/${item.fotmob_id}.png`;
  let buf = null;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return 'not_found';
    const ct = res.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return 'not_found';
    buf = Buffer.from(await res.arrayBuffer());
  } catch {
    return 'not_found';
  }
  if (!buf || buf.length < 1000) return 'not_found';

  const tmpIn = `${TMP_DIR}/in_${tag}.png`;
  const tmpOut = `${TMP_DIR}/out_${tag}.png`;
  fs.writeFileSync(tmpIn, buf);

  try {
    // Only keep native transparent / clean white-bg portraits (zero messy backgrounds!)
    const clean = await isTransparentOrWhite(tmpIn);
    if (!clean) return 'skipped_non_clean';

    const filter = [
      "color=c=white:s=256x256[bg]",
      "[0:v]scale=256:250:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg]",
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
  const existing = new Set(fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const dbPlayers = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT id, display_name, birth_date, s_id, current_ability
    FROM players
    ORDER BY current_ability DESC;
  `], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

  const fmBySofa = new Map();
  const fmByNameDob = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(`${EXT}/reep_people.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h = null, cFm, cSo, cName, cFull, cDob;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h) {
      h = cols;
      cFm = h.indexOf('key_fotmob');
      cSo = h.indexOf('key_sofascore');
      cName = h.indexOf('name');
      cFull = h.indexOf('full_name');
      cDob = h.indexOf('date_of_birth');
      continue;
    }
    const fm = (cols[cFm] || '').trim();
    if (!fm) continue;
    const so = (cols[cSo] || '').trim();
    const dob = (cols[cDob] || '').slice(0, 10);
    const name = (cols[cName] || '').replace(/^"+|"+$/g, '').trim();
    const full = (cols[cFull] || '').replace(/^"+|"+$/g, '').trim();
    if (so) fmBySofa.set(so, fm);
    if (dob && name) fmByNameDob.set(`${norm(name)}|${dob}`, fm);
    if (dob && full) fmByNameDob.set(`${norm(full)}|${dob}`, fm);
  }

  const targets = [];
  const usedFm = new Set();
  for (const p of dbPlayers) {
    if (existing.has(p.id)) continue;
    let fm = null;
    if (p.s_id && fmBySofa.has(String(p.s_id))) fm = fmBySofa.get(String(p.s_id));
    if (!fm && p.birth_date) fm = fmByNameDob.get(`${norm(p.display_name)}|${p.birth_date}`);
    if (fm && !usedFm.has(fm)) {
      usedFm.add(fm);
      targets.push({ id: p.id, real_name: p.display_name, fotmob_id: fm });
    }
  }

  console.log(`Missing players with FotMob ID: ${targets.length}`);
  let ok = 0, nf = 0, nonClean = 0, err = 0, idx = 0;
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      try {
        const st = await processOne(targets[i], `fm${wid}_${i}`);
        if (st === 'ok') ok++;
        else if (st === 'skipped_non_clean') nonClean++;
        else nf++;
      } catch { err++; }
      const done = ok + nf + nonClean + err;
      if (done % 200 === 0 || done === targets.length) {
        console.log(`  FotMob progress: ${done}/${targets.length} (${((Date.now() - t0) / 1000).toFixed(1)}s) | ok: +${ok}, nonClean: ${nonClean}, 404: ${nf}, err: ${err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: 10 }, (_, k) => worker(k + 1)));

  const totalOnDisk = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp')).length;
  console.log(`\nDone! FotMob added +${ok} clean transparent studio faces. TOTAL studio player faces: ${totalOnDisk}`);
}

run().catch(console.error);
