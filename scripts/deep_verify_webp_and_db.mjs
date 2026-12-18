import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

// 1. Verify base.db SHA256
const baseHash = crypto.createHash('sha256').update(fs.readFileSync(`${ROOT}/data/base.db`)).digest('hex');
console.log('data/base.db actual SHA256: sha256:' + baseHash);

// 2. Check WebP RIFF size & dimensions for ALL assets (detect truncated files or huge dimensions!)
const folderMap = {
  clubs: 'clubs', competitions: 'competitions', sponsors: 'sponsors',
  nations: 'nations_crests', stadiums: 'stadiums',
  players: 'players_ea', managers: 'managers_studio', referees: 'referees_studio'
};

function parseWebpHeader(buf) {
  if (buf.length < 30) return { err: 'too_short' };
  if (buf.slice(0, 4).toString('ascii') !== 'RIFF' || buf.slice(8, 12).toString('ascii') !== 'WEBP') return { err: 'bad_magic' };
  const riffSize = buf.readUInt32LE(4) + 8;
  if (riffSize !== buf.length && riffSize + 1 !== buf.length) return { err: `size_mismatch(${riffSize}!=${buf.length})` };
  const chunk = buf.slice(12, 16).toString('ascii');
  let w = 0, h = 0, anim = false;
  if (chunk === 'VP8 ') {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return { err: 'bad_vp8_sync' };
    w = buf.readUInt16LE(26) & 0x3fff;
    h = buf.readUInt16LE(28) & 0x3fff;
  } else if (chunk === 'VP8L') {
    if (buf[20] !== 0x2f) return { err: 'bad_vp8l_sig' };
    const b0 = buf.readUInt32LE(21);
    w = (b0 & 0x3fff) + 1;
    h = ((b0 >>> 14) & 0x3fff) + 1;
  } else if (chunk === 'VP8X') {
    const flags = buf[20];
    anim = !!(flags & 0x02);
    w = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    h = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
  } else {
    return { err: `unknown_chunk_${chunk}` };
  }
  return { w, h, chunk, anim };
}

let badFiles = [];
let hugeFiles = [];
let animFiles = [];
for (const [cat, folder] of Object.entries(folderMap)) {
  const dir = path.join(ROOT, 'assets', folder);
  let maxW = 0, maxH = 0, cnt = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.webp') || /[^a-zA-Z0-9_\-.]/.test(f)) continue;
    cnt++;
    const buf = fs.readFileSync(path.join(dir, f));
    const info = parseWebpHeader(buf);
    if (info.err) badFiles.push(`${cat}/${f}: ${info.err}`);
    else {
      if (info.w > maxW) maxW = info.w;
      if (info.h > maxH) maxH = info.h;
      if (info.w > 1024 || info.h > 1024) hugeFiles.push(`${cat}/${f}: ${info.w}x${info.h}`);
      if (info.anim) animFiles.push(`${cat}/${f}`);
    }
  }
  console.log(`  ${cat.padEnd(13)} | ${cnt} files | maxDim=${maxW}x${maxH}`);
}
console.log('Bad/truncated WebP files:', badFiles.length, badFiles.slice(0, 15));
console.log('Huge (>1024px) WebP files:', hugeFiles.length, hugeFiles.slice(0, 15));
console.log('Animated WebP files:', animFiles.length, animFiles.slice(0, 15));

// 3. Compare ALL table row counts between out/database.db and data/base.db
const tables = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/data/base.db`, "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"], { encoding: 'utf8' })).map(r => r.name);
console.log('\n=== TABLE ROW COUNT DIFFS (base.db vs out/database.db) ===');
for (const t of tables) {
  const bc = execFileSync(SQLITE3, [`${ROOT}/data/base.db`, `SELECT COUNT(*) FROM "${t}";`], { encoding: 'utf8' }).trim();
  const oc = execFileSync(SQLITE3, [`${ROOT}/out/database.db`, `SELECT COUNT(*) FROM "${t}";`], { encoding: 'utf8' }).trim();
  if (bc !== oc) console.log(`  ${t}: base=${bc} -> out=${oc}`);
}
