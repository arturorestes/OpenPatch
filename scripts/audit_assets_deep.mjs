import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

function md5File(p) {
  return crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
}

async function analyzeImageRGBA(filePath, size = 32) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG,
      ['-loglevel', 'error', '-i', filePath, '-vf', `scale=${size}:${size}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 256 * 1024 }
    );
    if (stdout.length < size * size * 4) return null;
    return stdout;
  } catch {
    return null;
  }
}

async function main() {
  console.log('=== 1. AUDITING CLUBS & CRESTS ===');
  const clubs = q(DB, 'SELECT id, name, nation_id, s_id, f_id FROM clubs;');
  const clubMap = new Map(clubs.map(c => [c.id, c]));

  // 1a. Near-duplicate club names in same nation
  const normClub = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(fc|sc|ec|ac|cf|cd|ca|ud|sd|rc|rcd|as|us|ss|fk|sk|bk|ik|if|sv|vfl|vfb|tsg|fsv|spvgg|tsv|nk|gnk|hnk|ks|mks|gks|pfk|pfc|cska|de|do|da|dos|das|del|la|el|los|las|club|clube|esporte|esportivo|futebol|futbol|football|atletico|sporting|real)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim();

  const byNorm = new Map();
  for (const c of clubs) {
    const k = `${c.nation_id}|${normClub(c.name)}`;
    if (!byNorm.has(k)) byNorm.set(k, []);
    byNorm.get(k).push(c);
  }
  const nearDups = [...byNorm.entries()].filter(([, arr]) => arr.length > 1);
  console.log(`Near-duplicate club name groups (same nation): ${nearDups.length}`);
  for (const [k, arr] of nearDups.slice(0, 30)) {
    console.log(`  [${k}]: ${arr.map(x => `${x.id}="${x.name}"(f=${x.f_id})`).join(' | ')}`);
  }

  // 1b. Audit all club crest files: opaque rectangles & duplicate hashes
  const crestDir = `${ROOT}/assets/clubs`;
  const crestFiles = fs.readdirSync(crestDir).filter(f => f.endsWith('.webp'));
  const hashToClubs = new Map();
  const opaqueCrests = [];
  const lowAlphaCrests = [];

  let idx = 0;
  async function crestWorker() {
    while (true) {
      const i = idx++;
      if (i >= crestFiles.length) break;
      const f = crestFiles[i];
      const id = f.replace('.webp', '');
      const full = path.join(crestDir, f);
      const h = md5File(full);
      if (!hashToClubs.has(h)) hashToClubs.set(h, []);
      hashToClubs.get(h).push(id);

      const buf = await analyzeImageRGBA(full, 32);
      if (!buf) continue;
      let transp = 0;
      let borderTransp = 0;
      let borderTotal = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const a = buf[(y * 32 + x) * 4 + 3];
          if (a < 240) transp++;
          if (x === 0 || x === 31 || y === 0 || y === 31) {
            borderTotal++;
            if (a < 240) borderTransp++;
          }
        }
      }
      const transpPct = transp / 1024;
      const borderTranspPct = borderTransp / borderTotal;
      if (transpPct === 0) {
        opaqueCrests.push({ id, name: clubMap.get(id)?.name || '?', nation: clubMap.get(id)?.nation_id || '?', size: fs.statSync(full).size });
      } else if (borderTranspPct < 0.15) {
        lowAlphaCrests.push({ id, name: clubMap.get(id)?.name || '?', nation: clubMap.get(id)?.nation_id || '?', borderTranspPct: +(borderTranspPct * 100).toFixed(1), transpPct: +(transpPct * 100).toFixed(1) });
      }
    }
  }
  await Promise.all(Array.from({ length: 12 }, () => crestWorker()));

  const dupCrestHashes = [...hashToClubs.entries()].filter(([, arr]) => arr.length > 1);
  console.log(`\nTotal club crests: ${crestFiles.length}`);
  console.log(`Opaque (0% transparent) crests (likely photos/boxes!): ${opaqueCrests.length}`);
  for (const x of opaqueCrests.slice(0, 40)) {
    console.log(`  OPAQUE: ${x.id} | ${x.name} (${x.nation}) | ${x.size}B`);
  }
  console.log(`Low-border-transparency crests (<15% border transparent): ${lowAlphaCrests.length}`);
  for (const x of lowAlphaCrests.slice(0, 20)) {
    console.log(`  LOW-ALPHA: ${x.id} | ${x.name} (${x.nation}) | border=${x.borderTranspPct}% total=${x.transpPct}%`);
  }
  console.log(`Duplicate crest image hashes: ${dupCrestHashes.length} groups (${dupCrestHashes.reduce((s, [, a]) => s + a.length, 0)} clubs)`);
  for (const [, arr] of dupCrestHashes.slice(0, 25)) {
    console.log(`  DUP-CREST: ${arr.map(id => `${id}="${clubMap.get(id)?.name}"`).join(' | ')}`);
  }

  // === 2. AUDITING PLAYER FACES ===
  console.log('\n=== 2. AUDITING PLAYER FACES ===');
  const basePlayers = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const curPlayers = q(DB, 'SELECT id, display_name, nation_id, club_id, s_id, f_id, current_ability FROM players;');
  const curPlayerMap = new Map(curPlayers.map(p => [p.id, p]));

  const plDir = `${ROOT}/assets/players_ea`;
  const plFiles = fs.readdirSync(plDir).filter(f => f.endsWith('.webp'));
  let unrenamedWithFace = 0;
  let renamedWithFace = 0;
  const plHashToIds = new Map();
  const nonWhiteBgFaces = [];
  const highSidFaces = [];

  let pIdx = 0;
  async function plWorker() {
    while (true) {
      const i = pIdx++;
      if (i >= plFiles.length) break;
      const f = plFiles[i];
      const id = f.replace('.webp', '');
      const full = path.join(plDir, f);
      const p = curPlayerMap.get(id);
      if (p) {
        const isRenamed = basePlayers.get(id) !== p.display_name;
        if (isRenamed) renamedWithFace++;
        else unrenamedWithFace++;
        if (p.s_id && p.s_id >= 1500000) highSidFaces.push({ id, name: p.display_name, s_id: p.s_id, renamed: isRenamed });
      }
      const h = md5File(full);
      if (!plHashToIds.has(h)) plHashToIds.set(h, []);
      plHashToIds.get(h).push(id);

      // Check top strip + upper-left/upper-right margins of the 256x256 image (scaled to 32x32)
      const buf = await analyzeImageRGBA(full, 32);
      if (!buf) continue;
      // Check pixels at y=2..10, x=2..5 and x=26..29 (upper side margins where background should be white)
      let nonWhite = 0, total = 0;
      for (let y = 2; y <= 10; y++) {
        for (const x of [2, 3, 4, 27, 28, 29]) {
          const o = (y * 32 + x) * 4;
          const r = buf[o], g = buf[o + 1], b = buf[o + 2];
          total++;
          if (r < 225 || g < 225 || b < 225) nonWhite++;
        }
      }
      if (nonWhite / total > 0.5) {
        nonWhiteBgFaces.push({ id, name: p?.display_name || '?', s_id: p?.s_id, renamed: p ? (basePlayers.get(id) !== p.display_name) : false, ratio: +(nonWhite / total).toFixed(2) });
      }
    }
  }
  await Promise.all(Array.from({ length: 16 }, () => plWorker()));

  const dupPlHashes = [...plHashToIds.entries()].filter(([, arr]) => arr.length > 1).sort((a, b) => b[1].length - a[1].length);
  console.log(`Total player faces: ${plFiles.length} (renamed: ${renamedWithFace}, unrenamed: ${unrenamedWithFace})`);
  console.log(`Players with s_id >= 1,500,000 and a face: ${highSidFaces.length} (unrenamed: ${highSidFaces.filter(x => !x.renamed).length})`);
  console.log(`Non-white upper-margin faces (>50% non-white): ${nonWhiteBgFaces.length} (unrenamed: ${nonWhiteBgFaces.filter(x => !x.renamed).length})`);
  for (const x of nonWhiteBgFaces.slice(0, 20)) {
    console.log(`  NON-WHITE-BG: ${x.id} | ${x.name} | s_id=${x.s_id} | renamed=${x.renamed} | ratio=${x.ratio}`);
  }
  console.log(`Duplicate player face hashes: ${dupPlHashes.length} groups`);
  for (const [h, arr] of dupPlHashes.slice(0, 15)) {
    console.log(`  DUP-FACE (${arr.length}x): ${arr.slice(0, 5).map(id => `${id}(${curPlayerMap.get(id)?.display_name})`).join(', ')}`);
  }

  // Save full report JSON
  fs.writeFileSync(`${ROOT}/data/audit_assets_report.json`, JSON.stringify({
    nearDups,
    opaqueCrests,
    lowAlphaCrests,
    dupCrestHashes: dupCrestHashes.map(([h, ids]) => ({ hash: h, clubs: ids.map(id => ({ id, name: clubMap.get(id)?.name, nation: clubMap.get(id)?.nation_id, f_id: clubMap.get(id)?.f_id })) })),
    nonWhiteBgFaces,
    dupPlHashes: dupPlHashes.map(([h, ids]) => ({ hash: h, count: ids.length, ids }))
  }, null, 2));
  console.log('\nSaved full report to data/audit_assets_report.json');
}

main().catch(console.error);
