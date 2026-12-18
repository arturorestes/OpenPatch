import fs from 'fs';
import path from 'path';
import readline from 'readline';
import crypto from 'crypto';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;
const PL_DIR = `${ROOT}/assets/players_ea`;
const TMP_DIR = `${DATA}/tmp_uefa_besoccer`;

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const DRY_RUN = process.argv.includes('--dry-run');
const CONCURRENCY = 12;

function parseCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = false;
        }
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQ = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  out.push(cur);
  return out;
}

function norm(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function md5(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

async function isCleanStudioBg(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=16:16', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 }
  );
  if (stdout.length < 16 * 16 * 4) return false;
  const pts = [
    [0, 0],
    [15, 0],
    [0, 2],
    [15, 2],
  ];
  return pts.every(([x, y]) => {
    const i = (y * 16 + x) * 4;
    const r = stdout[i];
    const g = stdout[i + 1];
    const b = stdout[i + 2];
    const a = stdout[i + 3];
    return a < 40 || (r > 232 && g > 232 && b > 232);
  });
}

async function fetchAndProcessPlayer(target, tag) {
  const outPath = `${PL_DIR}/${target.id}.webp`;
  // NEVER overwrite existing files
  if (fs.existsSync(outPath)) {
    return { status: 'skipped_existing' };
  }

  let rejectedNonStudio = 0;

  for (const cand of target.candidates) {
    let buf = null;
    let ct = '';
    try {
      const res = await fetch(cand.url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) continue;
      ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) continue;
      buf = Buffer.from(await res.arrayBuffer());
    } catch {
      continue;
    }

    // Skip placeholder/tiny images (< 1800 bytes)
    if (!buf || buf.length < 1800) continue;

    const ext = ct.includes('webp') ? '.webp' : ct.includes('png') ? '.png' : '.jpg';
    const tmpIn = `${TMP_DIR}/in_${tag}${ext}`;
    const tmpOut = `${TMP_DIR}/out_${tag}.png`;
    fs.writeFileSync(tmpIn, buf);

    try {
      const clean = await isCleanStudioBg(tmpIn);
      if (!clean) {
        rejectedNonStudio++;
        continue;
      }

      const filter =
        'color=c=white:s=192x192[bg];[0:v]scale=192:188:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg];[bg][fg]overlay=(W-w)/2:H-h:shortest=1';

      await execFileAsync(FFMPEG, [
        '-y',
        '-loglevel',
        'error',
        '-i',
        tmpIn,
        '-filter_complex',
        filter,
        '-frames:v',
        '1',
        tmpOut,
      ]);

      // Final guard before writing
      if (fs.existsSync(outPath)) {
        return { status: 'skipped_existing', rejectedNonStudio };
      }

      await execFileAsync(CWEBP, ['-q', '75', '-m', '6', '-quiet', tmpOut, '-o', outPath]);
      const webpBuf = fs.readFileSync(outPath);
      return {
        status: 'ok',
        source: cand.source,
        id: target.id,
        outPath,
        rawHash: md5(buf),
        webpHash: md5(webpBuf),
        bytes: webpBuf.length,
        rejectedNonStudio,
      };
    } catch {
      continue;
    } finally {
      try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
      try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch {}
    }
  }

  return { status: 'miss', rejectedNonStudio };
}

async function run() {
  fs.mkdirSync(PL_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  console.log('Loading base.db and out/database.db players...');
  const baseRows = JSON.parse(
    execFileSync(SQLITE3, ['-json', `${DATA}/base.db`, 'SELECT id, display_name FROM players;'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
  );
  const baseNameById = new Map(baseRows.map((r) => [r.id, r.display_name]));

  const outRows = JSON.parse(
    execFileSync(
      SQLITE3,
      [
        '-json',
        `${ROOT}/out/database.db`,
        'SELECT id, display_name, birth_date, current_ability FROM players ORDER BY current_ability DESC;',
      ],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    )
  );

  const existing = new Set(
    fs
      .readdirSync(PL_DIR)
      .filter((f) => f.endsWith('.webp'))
      .map((f) => f.replace('.webp', ''))
  );

  const missingRenamed = outRows.filter((p) => {
    if (existing.has(p.id)) return false;
    if (p.id.startsWith('quality-player-')) return false;
    if ((p.display_name || '').startsWith('quality-player-')) return false;
    if (p.display_name === baseNameById.get(p.id)) return false;
    return true;
  });

  console.log(
    `DB players: ${outRows.length} | Existing faces: ${existing.size} | Missing renamed players: ${missingRenamed.length}`
  );

  console.log('Indexing data/ext/reep_people.csv (key_uefa & key_besoccer)...');
  const reepByNameDob = new Map();
  const rl = readline.createInterface({
    input: fs.createReadStream(`${EXT}/reep_people.csv`, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  let header = null;
  let cUefa = -1;
  let cBs = -1;
  let cName = -1;
  let cFull = -1;
  let cDob = -1;
  const uefaSamples = [];
  const bsSamples = [];

  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!header) {
      header = cols;
      cUefa = header.indexOf('key_uefa');
      cBs = header.indexOf('key_besoccer');
      cName = header.indexOf('name');
      cFull = header.indexOf('full_name');
      cDob = header.indexOf('date_of_birth');
      continue;
    }

    const uefa = (cols[cUefa] || '').trim();
    const bs = (cols[cBs] || '').trim();
    if (!uefa && !bs) continue;

    if (uefa && uefaSamples.length < 5) uefaSamples.push(uefa);
    if (bs && bsSamples.length < 5) bsSamples.push(bs);

    const dob = (cols[cDob] || '').slice(0, 10);
    if (!dob || dob.length !== 10) continue;

    const name = (cols[cName] || '').replace(/^"+|"+$/g, '').trim();
    const full = (cols[cFull] || '').replace(/^"+|"+$/g, '').trim();

    for (const nm of [name, full]) {
      if (!nm) continue;
      const k = `${norm(nm)}|${dob}`;
      const prev = reepByNameDob.get(k) || {};
      reepByNameDob.set(k, {
        uefa: prev.uefa || uefa,
        bs: prev.bs || bs,
      });
    }
  }

  const targets = [];
  let matchUefa = 0;
  let matchBs = 0;
  let matchBoth = 0;

  for (const p of missingRenamed) {
    if (!p.birth_date || p.birth_date.length < 10) continue;
    const dob = p.birth_date.slice(0, 10);
    const k = `${norm(p.display_name)}|${dob}`;
    const r = reepByNameDob.get(k);
    if (!r) continue;

    const candidates = [];
    if (r.uefa) {
      candidates.push({
        source: 'uefa',
        url: `https://img.uefa.com/imgml/TP/players/1/2025/324x324/${r.uefa}.jpg`,
      });
      candidates.push({
        source: 'uefa',
        url: `https://img.uefa.com/imgml/TP/players/1/2024/324x324/${r.uefa}.jpg`,
      });
    }
    if (r.bs) {
      candidates.push({
        source: 'besoccer',
        url: `https://cdn.resfu.com/img_data/players/medium/${r.bs}.jpg`,
      });
    }

    if (candidates.length > 0) {
      if (r.uefa) matchUefa++;
      if (r.bs) matchBs++;
      if (r.uefa && r.bs) matchBoth++;
      targets.push({ id: p.id, name: p.display_name, dob, candidates });
    }
  }

  console.log(
    `Matched targets: ${targets.length} (with UEFA: ${matchUefa}, with BeSoccer: ${matchBs}, both: ${matchBoth})`
  );
  console.log(`Sample key_uefa: ${JSON.stringify(uefaSamples)}`);
  console.log(`Sample key_besoccer: ${JSON.stringify(bsSamples)}`);

  if (DRY_RUN) {
    console.log('Dry-run complete. Exiting.');
    return;
  }

  let idx = 0;
  let done = 0;
  let addedUefa = 0;
  let addedBesoccer = 0;
  let totalRejectedNonStudio = 0;
  let misses = 0;
  const addedRecords = [];
  const t0 = Date.now();

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      const t = targets[i];
      const res = await fetchAndProcessPlayer(t, `w${wid}_${i}`);
      done++;
      totalRejectedNonStudio += res.rejectedNonStudio || 0;
      if (res.status === 'ok') {
        if (res.source === 'uefa') addedUefa++;
        else if (res.source === 'besoccer') addedBesoccer++;
        addedRecords.push(res);
      } else if (res.status === 'miss') {
        misses++;
      }

      if (done % 250 === 0 || done === targets.length) {
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        const rate = (done / Math.max(Number(el), 0.1)).toFixed(1);
        console.log(
          `Progress: ${done}/${targets.length} (${el}s, ${rate}/s) | UEFA: +${addedUefa}, BeSoccer: +${addedBesoccer}, non-studio rejected: ${totalRejectedNonStudio}, miss: ${misses}`
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, (_, k) => worker(k + 1)));

  // Duplicate MD5 placeholder detection (>= 5 identical hashes)
  const rawHashMap = new Map();
  const webpHashMap = new Map();
  for (const rec of addedRecords) {
    if (!rawHashMap.has(rec.rawHash)) rawHashMap.set(rec.rawHash, []);
    rawHashMap.get(rec.rawHash).push(rec);

    if (!webpHashMap.has(rec.webpHash)) webpHashMap.set(rec.webpHash, []);
    webpHashMap.get(rec.webpHash).push(rec);
  }

  const toDelete = new Set();
  for (const [h, list] of rawHashMap.entries()) {
    if (list.length >= 5) {
      console.log(`Placeholder detected (raw MD5 ${h}, count=${list.length}). Deleting all copies.`);
      for (const rec of list) toDelete.add(rec);
    }
  }
  for (const [h, list] of webpHashMap.entries()) {
    if (list.length >= 5) {
      console.log(`Placeholder detected (webp MD5 ${h}, count=${list.length}). Deleting all copies.`);
      for (const rec of list) toDelete.add(rec);
    }
  }

  let purgedPlaceholders = 0;
  for (const rec of toDelete) {
    try {
      if (fs.existsSync(rec.outPath)) {
        fs.unlinkSync(rec.outPath);
        purgedPlaceholders++;
        if (rec.source === 'uefa') addedUefa--;
        else if (rec.source === 'besoccer') addedBesoccer--;
      }
    } catch {}
  }

  // Cleanup tmp dir
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {}

  const finalFiles = fs.readdirSync(PL_DIR).filter((f) => f.endsWith('.webp'));
  let newBytes = 0;
  let newCount = 0;
  for (const rec of addedRecords) {
    if (!toDelete.has(rec)) {
      newBytes += rec.bytes;
      newCount++;
    }
  }
  const avgKb = newCount > 0 ? (newBytes / newCount / 1024).toFixed(2) : '0.00';

  console.log('\n=== UEFA & BESOCCER STUDIO FACES SUMMARY ===');
  console.log(`Added from UEFA:      ${addedUefa}`);
  console.log(`Added from BeSoccer:  ${addedBesoccer}`);
  console.log(`Total newly added:    ${addedUefa + addedBesoccer} (avg ${avgKb} KB/face)`);
  console.log(`Rejected non-studio:  ${totalRejectedNonStudio}`);
  console.log(`Purged placeholders:  ${purgedPlaceholders}`);
  console.log(`Total faces on disk:  ${finalFiles.length}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
