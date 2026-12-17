import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;
const PL_DIR = `${ROOT}/assets/players_ea`;
const MG_DIR = `${ROOT}/assets/managers_studio`;
const TMP_DIR = `${ROOT}/data/tmp_sofa_apifb`;
fs.mkdirSync(PL_DIR, { recursive: true });
fs.mkdirSync(MG_DIR, { recursive: true });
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

async function isCleanStudioBg(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 }
  );
  if (stdout.length < 16 * 16 * 4) return false;
  // Check top-left and top-right corners: transparent OR near-white
  const pts = [[0, 0], [15, 0]];
  return pts.every(([x, y]) => {
    const i = (y * 16 + x) * 4;
    const r = stdout[i], g = stdout[i + 1], b = stdout[i + 2], a = stdout[i + 3];
    return a < 40 || (r > 232 && g > 232 && b > 232);
  });
}

async function downloadAndStandardize(urls, outPath, tag) {
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) return 'skipped';

  for (const url of urls) {
    let buf = null, ct = '';
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      ct = res.headers.get('content-type') || '';
      if (!ct.startsWith('image/')) continue;
      buf = Buffer.from(await res.arrayBuffer());
    } catch { continue; }
    // Skip tiny/placeholder images (< 1200 bytes)
    if (!buf || buf.length < 1200) continue;

    const ext = ct.includes('webp') ? '.webp' : (ct.includes('png') ? '.png' : '.jpg');
    const tmpIn = `${TMP_DIR}/in_${tag}${ext}`;
    const tmpOut = `${TMP_DIR}/out_${tag}.png`;
    fs.writeFileSync(tmpIn, buf);

    try {
      const clean = await isCleanStudioBg(tmpIn);
      if (!clean) continue;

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
    } catch {
      continue;
    } finally {
      try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
      try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch {}
    }
  }
  return 'miss';
}

async function run() {
  // === PART 1: MANAGERS with s_id ===
  const mgrs = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT id, display_name, s_id FROM managers WHERE s_id IS NOT NULL;
  `], { encoding: 'utf8' }));
  console.log(`=== PART 1: Fetching ${mgrs.length} studio Manager faces from SofaScore ===`);
  let mOk = 0, mMiss = 0, mIdx = 0;
  async function mgrWorker(wid) {
    while (true) {
      const i = mIdx++;
      if (i >= mgrs.length) break;
      const m = mgrs[i];
      const st = await downloadAndStandardize(
        [`https://img.sofascore.com/api/v1/manager/${m.s_id}/image`],
        `${MG_DIR}/${m.id}.webp`,
        `mg${wid}_${i}`
      );
      if (st === 'ok' || st === 'skipped') mOk++;
      else mMiss++;
    }
  }
  await Promise.all(Array.from({ length: 8 }, (_, k) => mgrWorker(k + 1)));
  const mgrOnDisk = fs.readdirSync(MG_DIR).filter(f => f.endsWith('.webp')).length;
  console.log(`Managers studio faces on disk: ${mgrOnDisk} / ${mgrs.length} (miss: ${mMiss})\n`);

  // === PART 2: REMAINING PLAYERS via SofaScore (s_id + REEP) & API-Football (REEP) ===
  const existing = new Set(fs.readdirSync(PL_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const dbPlayers = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT id, display_name, birth_date, s_id, current_ability
    FROM players
    ORDER BY current_ability DESC;
  `], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

  console.log('Indexing REEP key_sofascore & key_api_football...');
  const reepByNameDob = new Map();
  const apiBySofa = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(`${EXT}/reep_people.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h = null, cSo, cApi, cName, cFull, cDob;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h) {
      h = cols;
      cSo = h.indexOf('key_sofascore');
      cApi = h.indexOf('key_api_football');
      cName = h.indexOf('name');
      cFull = h.indexOf('full_name');
      cDob = h.indexOf('date_of_birth');
      continue;
    }
    const so = (cols[cSo] || '').trim();
    const api = (cols[cApi] || '').trim();
    if (!so && !api) continue;
    if (so && api) apiBySofa.set(so, api);
    const dob = (cols[cDob] || '').slice(0, 10);
    const name = (cols[cName] || '').replace(/^"+|"+$/g, '').trim();
    const full = (cols[cFull] || '').replace(/^"+|"+$/g, '').trim();
    if (dob && name) {
      const k = `${norm(name)}|${dob}`;
      const prev = reepByNameDob.get(k) || {};
      reepByNameDob.set(k, { so: prev.so || so, api: prev.api || api });
    }
    if (dob && full) {
      const k = `${norm(full)}|${dob}`;
      const prev = reepByNameDob.get(k) || {};
      reepByNameDob.set(k, { so: prev.so || so, api: prev.api || api });
    }
  }

  const targets = [];
  for (const p of dbPlayers) {
    if (existing.has(p.id)) continue;
    let so = p.s_id ? String(p.s_id) : '';
    let api = so ? (apiBySofa.get(so) || '') : '';
    if ((!so || !api) && p.birth_date) {
      const r = reepByNameDob.get(`${norm(p.display_name)}|${p.birth_date}`);
      if (r) {
        if (!so && r.so) so = r.so;
        if (!api && r.api) api = r.api;
      }
    }
    const urls = [];
    if (api) urls.push(`https://media.api-sports.io/football/players/${api}.png`);
    if (so) urls.push(`https://img.sofascore.com/api/v1/player/${so}/image`);
    if (urls.length > 0) {
      targets.push({ id: p.id, urls });
    }
  }

  console.log(`=== PART 2: Fetching ${targets.length} remaining studio Player faces (API-Football + SofaScore) ===`);
  let pOk = 0, pMiss = 0, pIdx = 0;
  const t0 = Date.now();

  async function plWorker(wid) {
    while (true) {
      const i = pIdx++;
      if (i >= targets.length) break;
      const t = targets[i];
      const st = await downloadAndStandardize(t.urls, `${PL_DIR}/${t.id}.webp`, `pl${wid}_${i}`);
      if (st === 'ok' || st === 'skipped') pOk++;
      else pMiss++;
      const done = pOk + pMiss;
      if (done % 500 === 0 || done === targets.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        const rate = (done / Math.max(Number(el), 0.1)).toFixed(1);
        console.log(`  Players progress: ${done}/${targets.length} (${el}s, ${rate}/s) | added: +${pOk}, miss/non-clean: ${pMiss}`);
      }
    }
  }

  await Promise.all(Array.from({ length: 12 }, (_, k) => plWorker(k + 1)));

  let totalBytes = 0;
  const plFiles = fs.readdirSync(PL_DIR).filter(f => f.endsWith('.webp'));
  for (const f of plFiles) totalBytes += fs.statSync(path.join(PL_DIR, f)).size;
  console.log(`\n=== FINAL STUDIO FACES SUMMARY ===`);
  console.log(`Players studio WebP:  ${plFiles.length} (+${pOk} new) — ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(plFiles.length, 1) / 1024).toFixed(1)} KB/face)`);
  console.log(`Managers studio WebP: ${mgrOnDisk}`);
}

run().catch(console.error);
