import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const PL_DIR = `${ROOT}/assets/players_ea`;
const MG_DIR = `${ROOT}/assets/managers_studio`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

function md5File(p) {
  return crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
}

async function isBorderColoredBox(filePath) {
  // Check top 3 rows across left & right corners (x=0..4 and x=27..31, y=0..2) in 32x32 scale
  // Real studio faces placed on 256x256 white bg have pure white (>242,242,242) in the top-left/top-right corners
  // Colored ID-card photos (blue/grey/purple rectangle) have non-white in the corners or top strip
  try {
    const { stdout } = await execFileAsync(
      FFMPEG,
      ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 32 * 32 * 4) return false;
    let colored = 0, total = 0;
    for (let y = 1; y <= 3; y++) {
      for (const x of [1, 2, 3, 28, 29, 30]) {
        const o = (y * 32 + x) * 4;
        const r = stdout[o], g = stdout[o + 1], b = stdout[o + 2];
        total++;
        // Check chromaticity OR dark grey/blue card bg
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (sat > 22 || (r < 215 && g < 215 && b < 215)) colored++;
      }
    }
    return colored / total >= 0.75;
  } catch {
    return false;
  }
}

async function main() {
  const rep = JSON.parse(fs.readFileSync(`${ROOT}/data/audit_assets_report.json`, 'utf8'));

  // 1. Delete ALL 143 generic grey placeholder silhouettes (exact hash from dupPlHashes[0])
  const placeholderHash = rep.dupPlHashes[0].hash;
  let delPlaceholder = 0;
  for (const f of fs.readdirSync(PL_DIR).filter(x => x.endsWith('.webp'))) {
    const full = path.join(PL_DIR, f);
    if (md5File(full) === placeholderHash) {
      fs.unlinkSync(full);
      delPlaceholder++;
    }
  }
  console.log(`Deleted generic grey placeholder silhouettes: ${delPlaceholder}`);

  // 2. Delete ALL players in s_id 1967190..1967220 (women's amateur/ID-card cluster in base.db)
  const badCluster = JSON.parse(execFileSync(SQLITE3, [
    '-json', DB,
    'SELECT id, display_name, s_id FROM players WHERE s_id BETWEEN 1967190 AND 1967220;'
  ], { encoding: 'utf8' }));
  let delCluster = 0;
  for (const p of badCluster) {
    const full = path.join(PL_DIR, `${p.id}.webp`);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
      delCluster++;
    }
  }
  console.log(`Deleted s_id 1967190..1967220 women/ID-card cluster faces: ${delCluster}`);

  // 3. Scan ALL remaining UNRENAMED player faces (and all manager faces) for colored/non-white rectangular borders
  const basePlayers = new Map(
    JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/data/base.db`, 'SELECT id, display_name FROM players;'], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }))
      .map(p => [p.id, p.display_name])
  );
  const curPlayers = JSON.parse(execFileSync(SQLITE3, ['-json', DB, 'SELECT id, display_name, s_id FROM players;'], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
  const unrenamedIds = curPlayers
    .filter(p => basePlayers.get(p.id) === p.display_name && fs.existsSync(path.join(PL_DIR, `${p.id}.webp`)))
    .map(p => p.id);

  console.log(`Scanning ${unrenamedIds.length} remaining unrenamed player faces for colored/non-white card backgrounds...`);
  let delColored = 0;
  let idx = 0;
  const removedColored = [];
  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= unrenamedIds.length) break;
      const id = unrenamedIds[i];
      const full = path.join(PL_DIR, `${id}.webp`);
      if (await isBorderColoredBox(full)) {
        fs.unlinkSync(full);
        delColored++;
        removedColored.push(id);
      }
    }
  }
  await Promise.all(Array.from({ length: 16 }, () => worker()));
  console.log(`Deleted colored/non-white border unrenamed faces: ${delColored}`);
  if (removedColored.length > 0) console.log('  Sample:', removedColored.slice(0, 15).join(', '));

  // 4. Also scan all 118 manager studio faces for colored/non-white card borders or placeholder
  const mgFiles = fs.readdirSync(MG_DIR).filter(x => x.endsWith('.webp'));
  let delMgr = 0;
  for (const f of mgFiles) {
    const full = path.join(MG_DIR, f);
    if (md5File(full) === placeholderHash || await isBorderColoredBox(full)) {
      fs.unlinkSync(full);
      delMgr++;
      console.log('  Deleted bad manager face:', f);
    }
  }
  console.log(`Deleted bad manager faces: ${delMgr}`);

  const plLeft = fs.readdirSync(PL_DIR).filter(x => x.endsWith('.webp')).length;
  const mgLeft = fs.readdirSync(MG_DIR).filter(x => x.endsWith('.webp')).length;
  console.log(`\nClean player faces remaining:  ${plLeft}`);
  console.log(`Clean manager faces remaining: ${mgLeft}`);
}

main().catch(console.error);
