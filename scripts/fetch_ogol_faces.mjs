import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const PL_DIR = `${ROOT}/assets/players_ea`;
const MG_DIR = `${ROOT}/assets/managers_studio`;
const TMP = `${ROOT}/data/tmp_ogol`;
const TRIED_FILE = `${ROOT}/data/ogol_tried.json`;
fs.mkdirSync(TMP, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_PLAYERS = parseInt(process.argv[2] || '500', 10);
const MAX_MANAGERS = parseInt(process.argv[3] || '200', 10);

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function nameMatchesPage(personName, html) {
  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, ' ') ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  const pageNorm = norm(titleMatch);
  if (!pageNorm) return false;
  const pToks = norm(personName).split(' ').filter(t => t.length >= 2);
  if (pToks.length === 0) return false;
  if (pToks.length === 1) return pageNorm.split(' ').includes(pToks[0]);
  const hits = pToks.filter(t => pageNorm.includes(t));
  return hits.length >= Math.min(2, pToks.length);
}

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

function shouldCropWaistUp(imgUrl, filePath) {
  if (/\/img\/(?:jogadores|treinadores)\/new\//i.test(imgUrl)) return true;
  const dim = getDimensions(filePath);
  return !!(dim && dim.h > dim.w * 1.15);
}

async function fetchOgolFace(person, isManager, outPath, tag) {
  const searchUrl = `https://www.ogol.com.br/search.php?inputString=${encodeURIComponent(person.display_name)}&searchdb=1`;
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

  // Verify name matches target page
  if (!nameMatchesPage(person.display_name, html)) return 'miss';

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

  // Extract og:image or direct treinador/jogador portrait
  let ogImg = html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1] || '';
  if (!ogImg || /default|sem_foto|no_photo|ogol_share|logo/i.test(ogImg)) {
    if (isManager) {
      ogImg = html.match(/(?:https?:)?\/\/[^"'\s>]+\/img\/treinadores\/[^"'\s>]+\.(?:jpg|jpeg|png|webp)/i)?.[0] || '';
    }
  }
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
    const waistUp = shouldCropWaistUp(imgUrl, tmpIn);
    const cropExpr = waistUp
      ? "crop=min(iw\\,ih*0.64):ih*0.64:(iw-min(iw\\,ih*0.64))/2:0,"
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

async function runBatch(list, isManager, outDir, label, triedSet) {
  console.log(`\n=== oGol Batch: ${label} (${list.length} targets) ===`);
  let ok = 0, miss = 0, nonStudio = 0, rlCount = 0, idx = 0;
  const addedPaths = [];
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      if (rlCount >= 10) break; // polite stop if rate limited
      const i = idx++;
      if (i >= list.length) break;
      const p = list[i];
      const outPath = path.join(outDir, `${p.id}.webp`);
      const st = await fetchOgolFace(p, isManager, outPath, `${label}_${wid}_${i}`);
      if (st === 'ok') { ok++; addedPaths.push(outPath); triedSet.add(`${label}:${p.id}`); }
      else if (st === 'non_studio') { nonStudio++; triedSet.add(`${label}:${p.id}`); }
      else if (st === 'ratelimit') { rlCount++; await new Promise(r => setTimeout(r, 3000)); }
      else { miss++; triedSet.add(`${label}:${p.id}`); }

      const done = ok + miss + nonStudio;
      if (done % 50 === 0 || done === list.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  [${label}] ${done}/${list.length} (${el}s) | +${ok} added | non_studio=${nonStudio} | miss=${miss} | rl=${rlCount}`);
      }
      await new Promise(r => setTimeout(r, 150)); // polite throttle
    }
  }

  await Promise.all(Array.from({ length: 4 }, (_, k) => worker(k + 1)));
  console.log(`Finished ${label}: +${ok} added, ${nonStudio} non-studio rejected, ${miss} miss, ${rlCount} rate-limits.`);
  return { ok, addedPaths };
}

function purgeDuplicatePlaceholders(dir, addedPaths) {
  const counts = new Map();
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.webp')) continue;
    const p = path.join(dir, f);
    const h = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
    if (!counts.has(h)) counts.set(h, []);
    counts.get(h).push(p);
  }
  const addedSet = new Set(addedPaths);
  let purged = 0;
  for (const [h, files] of counts) {
    if (files.length >= 5) {
      for (const p of files) {
        if (addedSet.has(p)) {
          fs.unlinkSync(p);
          purged++;
        }
      }
    }
  }
  return purged;
}

async function main() {
  const triedList = fs.existsSync(TRIED_FILE) ? JSON.parse(fs.readFileSync(TRIED_FILE, 'utf8')) : [];
  const triedSet = new Set(triedList);

  const baseMgrs = new Map(q(BASE_DB, 'SELECT id, display_name FROM managers;').map(m => [m.id, m.display_name]));
  const haveMgrs = new Set(fs.readdirSync(MG_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const mgrTargets = q(DB, 'SELECT id, display_name, birth_date FROM managers WHERE birth_date IS NOT NULL ORDER BY reputation DESC;')
    .filter(m => baseMgrs.get(m.id) !== m.display_name && !haveMgrs.has(m.id) && !triedSet.has(`managers:${m.id}`))
    .slice(0, MAX_MANAGERS);

  const basePls = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const havePls = new Set(fs.readdirSync(PL_DIR).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
  const plTargets = q(DB, 'SELECT id, display_name, birth_date FROM players WHERE birth_date IS NOT NULL ORDER BY current_ability DESC;')
    .filter(p => basePls.get(p.id) !== p.display_name && !havePls.has(p.id) && !triedSet.has(`players:${p.id}`))
    .slice(0, MAX_PLAYERS);

  const mRes = await runBatch(mgrTargets, true, MG_DIR, 'managers', triedSet);
  const pRes = await runBatch(plTargets, false, PL_DIR, 'players', triedSet);

  const mPurged = purgeDuplicatePlaceholders(MG_DIR, mRes.addedPaths);
  const pPurged = purgeDuplicatePlaceholders(PL_DIR, pRes.addedPaths);
  fs.writeFileSync(TRIED_FILE, JSON.stringify([...triedSet]), 'utf8');

  console.log(`\n=== OGOL TOTAL ADDED: +${mRes.ok - mPurged} managers (purged=${mPurged}), +${pRes.ok - pPurged} players (purged=${pPurged}) ===`);
}

main().catch(console.error);
