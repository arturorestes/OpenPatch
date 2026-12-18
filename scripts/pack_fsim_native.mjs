import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUT_FSIM = process.argv[2] || 'D:/Users/artur.feijo/Documents/OpenPatch-0.2.0.fsim';
const DISPLAY_NAME = process.argv[3] || 'OpenPatch';
const VERSION = process.argv[4] || '0.3.0';
const REVISION = parseInt(process.argv[5] || '3', 10);
const CATS = (process.argv[6] || 'clubs,competitions,sponsors,nations,stadiums,players,managers,referees').split(',').map(s => s.trim()).filter(Boolean);

// Standard CRC32 table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const dbPath = `${ROOT}/out/database.db`;
const dbBuf = fs.readFileSync(dbPath);
const dbHash = crypto.createHash('sha256').update(dbBuf).digest('hex');

const manifestObj = {
  kind: 'database',
  fsim_envelope_version: 4,
  display_name: DISPLAY_NAME,
  version: VERSION,
  database_schema_version: 160,
  content_hash: `sha256:${dbHash}`,
  package_id: '66758415-94a2-463c-b16f-9688217c8a69',
  revision: REVISION,
  for_package: null,
  author: 'arturorestes',
  description: 'OpenPatch - Projeto aberto da comunidade com base de dados real atualizada e graficos leves padronizados em WebP.',
  base_database_id: 'official',
  base_database_version: '1.5.32',
  base_content_hash: 'sha256:21bbb748f39eb9b6bbcd2353735df8f583cd5ee022cf829acbdb3802046de708',
  source_attribution: {
    originalName: 'FootSim Official',
    originalVersion: '1.5.32',
    originalAuthor: 'FootSim',
    originalPackageId: 'official@1.5.32',
    sourceKind: 'duplicated_official',
    recordedAt: new Date().toISOString().replace('Z', '000+00:00')
  }
};
const manifestBuf = Buffer.from(JSON.stringify(manifestObj), 'utf8');

const fd = fs.openSync(OUT_FSIM, 'w');
let offset = 0;
const centralRecords = [];

function writeEntry(name, rawBuf, compress) {
  const nameBuf = Buffer.from(name, 'utf8');
  const crc = crc32(rawBuf);
  const method = compress ? 8 : 0;
  const dataBuf = compress ? zlib.deflateRawSync(rawBuf, { level: 6 }) : rawBuf;

  // Local file header (30 bytes + name)
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0);
  lh.writeUInt16LE(20, 4); // version needed 2.0
  lh.writeUInt16LE(0, 6);  // general purpose flags (0 = no data descriptor, clean!)
  lh.writeUInt16LE(method, 8);
  lh.writeUInt16LE(0, 10); // mod time
  lh.writeUInt16LE(0x5992, 12); // mod date
  lh.writeUInt32LE(crc, 14);
  lh.writeUInt32LE(dataBuf.length, 18);
  lh.writeUInt32LE(rawBuf.length, 22);
  lh.writeUInt16LE(nameBuf.length, 26);
  lh.writeUInt16LE(0, 28);

  fs.writeSync(fd, lh);
  fs.writeSync(fd, nameBuf);
  fs.writeSync(fd, dataBuf);

  // Central directory header (46 bytes + name)
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0);
  ch.writeUInt16LE(20, 4);
  ch.writeUInt16LE(20, 6);
  ch.writeUInt16LE(0, 8);
  ch.writeUInt16LE(method, 10);
  ch.writeUInt16LE(0, 12);
  ch.writeUInt16LE(0x5992, 14);
  ch.writeUInt32LE(crc, 16);
  ch.writeUInt32LE(dataBuf.length, 20);
  ch.writeUInt32LE(rawBuf.length, 24);
  ch.writeUInt16LE(nameBuf.length, 28);
  ch.writeUInt16LE(0, 30);
  ch.writeUInt16LE(0, 32);
  ch.writeUInt16LE(0, 34);
  ch.writeUInt16LE(0, 36);
  ch.writeUInt32LE(0, 38);
  ch.writeUInt32LE(offset, 42);

  centralRecords.push(Buffer.concat([ch, nameBuf]));
  offset += 30 + nameBuf.length + dataBuf.length;
}

writeEntry('manifest.json', manifestBuf, true);
writeEntry('database.db', dbBuf, true);

const counts = {};
const folderMap = { nations: 'nations_crests', players: 'players_ea', managers: 'managers_studio', referees: 'referees_studio' };

for (const cat of CATS) {
  const dir = path.join(ROOT, 'assets', folderMap[cat] || cat);
  let c = 0;
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.webp')) continue;
      if (/[^a-zA-Z0-9_\-.]/.test(f)) continue;
      writeEntry(`assets/${cat}/${f}`, fs.readFileSync(path.join(dir, f)), false); // TRUE STORE (method 0)!
      c++;
    }
  }
  counts[cat] = c;
}

const cdStart = offset;
let cdSize = 0;
for (const rec of centralRecords) {
  fs.writeSync(fd, rec);
  cdSize += rec.length;
}

// End of Central Directory (22 bytes)
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(centralRecords.length, 8);
eocd.writeUInt16LE(centralRecords.length, 10);
eocd.writeUInt32LE(cdSize, 12);
eocd.writeUInt32LE(cdStart, 16);
eocd.writeUInt16LE(0, 20);
fs.writeSync(fd, eocd);
fs.closeSync(fd);

const mb = (fs.statSync(OUT_FSIM).size / 1048576).toFixed(2);
const sum = Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(', ');
console.log(`Created NATIVE STORE ZIP: ${OUT_FSIM} (${mb} MB | ${sum} | total_entries: ${centralRecords.length} | hash: sha256:${dbHash})`);
