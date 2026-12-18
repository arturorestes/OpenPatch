import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const PL_DIR = `${ROOT}/assets/players_ea`;
const MG_DIR = `${ROOT}/assets/managers_studio`;
const TMP = `${ROOT}/data/tmp_ogol`;
fs.mkdirSync(TMP, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_PLAYERS = parseInt(process.argv[2] || '1000', 10);
const MAX_MANAGERS = parseInt(process.argv[3] || '550', 10);

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

async function isCleanWhiteStudio(filePath) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG, ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 16 * 16 * 4) return false;
    const pts = [[0, 0], [15, 0], [0, 2], [15, 2]];
    return pts.every(([x, y]) => {
      const i = (y * 16 + x) * 4;
      const r = stdout[i], g = stdout[i + 1], b = stdout[i + 2], a = stdout[i + 3];
      return a < 40 || (r > 235 && g > 235 && b > 235);
    });
  } catch { return false; }
}

async function detectWaistUp(filePath) {
  // Check if bottom-middle rows (y=13..15, x=4..11) have jersey/arms filling bottom, and head is small (top 40%)
  // On ogol.com.br/img/jogadores/new/ (500x500 waist-up shots), cropping top 66% produces ideal head-and-shoulders 1:1
  try {
    const { stdout } = await execFileAsync(
      FFMPEG, ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    // Check side margins at mid-height (y=6..8, x=2 and x=13): if BOTH are white, the person is narrower (waist-up / arms further down)
    let sideWhite = 0;
    for (const y of [5, 6, 7]) {
      for (const x of [1, 2, 13, 14]) {
        const i = (y * 16 + x) * 4;
        const r = stdout[i], g = stdout[i + 1], b = stdout[i + 2], a = stdout[i + 3];
        if (a < 40 || (r > 230 && g > 230 && b > 230)) sideWhite++;
      }
    }
    return sideWhite >= 8;
  } catch { return true; }
}

async function fetchOgolFace(person, isManager, outPath, tag) {
  const searchUrl = `https://www.ogol.com.br/search.php?inputString=${encodeURIComponent(person.display_name)}`;
  let html = '', finalUrl = '';
  try {
    const r = await fetch(searchUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
    if (r.status === 429 || r.status === 403) return 'ratelimit';
    if (!r.ok) return 'miss';
    finalUrl = r.url;
    html = await r.text();
  } catch { return 'miss'; }

  // If search returned a list page, try to find the first matching jogador/treinador link
  const wantPath = isManager ? '/treinador/' : '/jogador/';
  if (!finalUrl.includes(wantPath)) {
    const linkMatch = html.match(new RegExp(`href="(${wantPath}[^"]+)"`, 'i'));
    if (!linkMatch) return 'miss';
    try {
      const r2 = await fetch(`https://www.ogol.com.br${linkMatch[1]}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (r2.status === 429 || r2.status === 403) return 'ratelimit';
      if (!r2.ok) return 'miss';
      finalUrl = r2.url;
      html = await r2.text();
    } catch { return 'miss'; }
  }

  // Verify male gender if present
  if (/"gender"\s*:\s*"Feminino"/i.test(html)) return 'miss';

  // Verify DOB (exact for players; within ±1 year for managers due to FootSim manager DOB offset)
  const dobMatch = html.match(/\b((?:19|20)\d\d-\d\d-\d\d)\b/);
  if (!dobMatch || !person.birth_date) return 'miss';
  if (!isManager) {
    if (dobMatch[1] !== person.birth_date) return 'miss';
  } else {
    const y1 = parseInt(dobMatch[1].slice(0, 4), 10);
    const y2 = parseInt(person.birth_date.slice(0, 4), 10);
    if (Math.abs(y1 - y2) > 1) return 'miss';
  }

  // Extract og:image
  const ogImg = html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1];
  if (!ogImg || /default|sem_foto|no_photo|ogol_share|logo/i.test(ogImg)) return 'miss';
  if (!/\/img\/(?:jogadores|treinadores)/i.test(ogImg)) return 'miss';

  const imgUrl = ogImg.startsWith('//') ? 'https:' + ogImg : ogImg;
  let buf = null;
  try {
    const ir = await fetch(imgUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (!ir.ok) return 'miss';
    const ct = ir.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return 'miss';
    buf = Buffer.from(await ir.arrayBuffer());
  } catch { return 'miss'; }
  if (!buf || buf.length < 2000) return 'miss';

  const tmpIn = `${TMP}/in_${tag}.jpg`;
  const tmpPng = `${TMP}/out_${tag}.png`;
  fs.writeFileSync(tmpIn, buf);

  try {
    if (!(await isCleanWhiteStudio(tmpIn))) return 'non_studio';
    const waistUp = await detectWaistUp(tmpIn);
    const cropExpr = waistUp
      ? "crop=min(iw\\,ih*0.60):ih*0.60:(iw-min(iw\\,ih*0.60))/2:0,"
      : "";
    const filter = [
      "color=c=white:s=192x192[bg]",
      `[0:v]${cropExpr}scale=192:188:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg]`,
      "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
    ].join(';');
    await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpIn, '-filter_complex', filter, '-frames:v', '1', tmpPng]);
    await execFileAsync(CWEBP, ['-q', '75', '-m', '6', '-quiet', tmpPng, '-o', outPath]);
    return 'ok';
  } catch {
    return 'miss';
  } finally {
    try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
    try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
  }
}

async function runBatch(list, isManager, outDir, label) {
  console.log(`\n=== oGol Batch: ${label} (${list.length} targets) ===`);
  let ok = 0, miss = 0, nonStudio = 0, rlCount = 0, idx = 0;
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      if (rlCount >= 10) break; // polite stop if rate limited
      const i = idx++;
      if (i >= list.length) break;
      const p = list[i];
      const st = await fetchOgolFace(p, isManager, path.join(outDir, `${p.id}.webp`), `${label}_${wid}_${i}`);
      if (st === 'ok') ok++;
      else if (st === 'non_studio') nonStudio++;
      else if (st === 'ratelimit') { rlCount++; await new Promise(r => setTimeout(r, 3000)); }
      else miss++;

      const done = ok + miss + nonStudio;
      if (done % 100 === 0 || done === list.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  [${label}] ${done}/${list.length} (${el}s) | +${ok} added | non_studio=${nonStudio} | miss=${miss} | rl=${rlCount}`);
      }
      await new Promise(r => setTimeout(r, 150)); // polite throttle
    }
  }

  await Promise.all(Array.from({ length: 4 }, (_, k) => worker(k + 1)));
  console.log(`Finished ${label}: +${ok} added, ${nonStudio} non-studio rejected, ${miss} miss, ${rlCount} rate-limits.`);
  return ok;
}

async function main() {
  const baseMgrs = new Map(q(BASE_DB, 'SELECT id, display_name FROM managers;').map(m => [m.id, m.display_name]));
  const haveMgrs = new Set(fs.readdirSync(MG_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const mgrTargets = q(DB, 'SELECT id, display_name, birth_date FROM managers WHERE birth_date IS NOT NULL ORDER BY reputation DESC;')
    .filter(m => baseMgrs.get(m.id) !== m.display_name && !haveMgrs.has(m.id))
    .slice(0, MAX_MANAGERS);

  const basePls = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const havePls = new Set(fs.readdirSync(PL_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const plTargets = q(DB, 'SELECT id, display_name, birth_date FROM players WHERE birth_date IS NOT NULL ORDER BY current_ability DESC;')
    .filter(p => basePls.get(p.id) !== p.display_name && !havePls.has(p.id))
    .slice(0, MAX_PLAYERS);

  // Ensure Claudio Giardino is included in the batch if he's missing a face!
  const claudio = q(DB, "SELECT id, display_name, birth_date FROM players WHERE display_name LIKE '%Claudio Giardino%';")
    .filter(p => !havePls.has(p.id));
  for (const c of claudio) {
    if (!plTargets.some(x => x.id === c.id)) plTargets.unshift(c);
  }

  const mAdded = await runBatch(mgrTargets, true, MG_DIR, 'managers');
  const pAdded = await runBatch(plTargets, false, PL_DIR, 'players');
  console.log(`\n=== OGOL TOTAL ADDED: +${mAdded} managers, +${pAdded} players ===`);
}

main().catch(console.error);
