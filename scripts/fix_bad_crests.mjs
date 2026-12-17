import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const EXT = `${ROOT}/data/ext`;
const CLUBS_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crest_fix`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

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

async function hasTransparency(filePath) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG,
      ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 32 * 32 * 4) return false;
    let transp = 0;
    for (let i = 3; i < stdout.length; i += 4) if (stdout[i] < 240) transp++;
    return transp >= 20; // at least ~2% transparent pixels
  } catch {
    return false;
  }
}

async function fetchTransparentCrest(urls, outWebp, tag) {
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const ct = res.headers.get('content-type') || '';
      if (!ct.startsWith('image/')) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 800) continue;
      const ext = ct.includes('webp') ? '.webp' : (ct.includes('png') ? '.png' : '.jpg');
      const tmpIn = `${TMP_DIR}/in_${tag}${ext}`;
      const tmpPng = `${TMP_DIR}/out_${tag}.png`;
      fs.writeFileSync(tmpIn, buf);
      try {
        const okAlpha = await hasTransparency(tmpIn);
        if (!okAlpha) continue;
        await execFileAsync(FFMPEG, [
          '-y', '-loglevel', 'error', '-i', tmpIn,
          '-vf', 'scale=256:256:force_original_aspect_ratio=decrease',
          '-frames:v', '1', tmpPng
        ]);
        await execFileAsync(CWEBP, ['-q', '85', '-m', '5', '-quiet', tmpPng, '-o', outWebp]);
        return { ok: true, url };
      } finally {
        try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
        try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
      }
    } catch {}
  }
  return { ok: false };
}

async function main() {
  const rep = JSON.parse(fs.readFileSync(`${ROOT}/data/audit_assets_report.json`, 'utf8'));
  const clubs = q(DB, 'SELECT id, name, nation_id, s_id, f_id FROM clubs;');
  const clubMap = new Map(clubs.map(c => [c.id, c]));

  // Load REEP teams (key_sofascore, key_api_football, key_transfermarkt, name)
  const reepByName = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(`${EXT}/reep_teams.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h = null, cSo, cApi, cTm, cName, cAlt;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h) {
      h = cols;
      cSo = h.indexOf('key_sofascore');
      cApi = h.indexOf('key_api_football');
      cTm = h.indexOf('key_transfermarkt');
      cName = h.indexOf('name');
      cAlt = h.indexOf('alt_names');
      continue;
    }
    const so = (cols[cSo] || '').trim();
    const api = (cols[cApi] || '').trim();
    const tm = (cols[cTm] || '').trim();
    if (!so && !api && !tm) continue;
    const nm = (cols[cName] || '').replace(/^"+|"+$/g, '').trim();
    if (nm) {
      const k = norm(nm);
      if (!reepByName.has(k)) reepByName.set(k, { so, api, tm });
    }
  }

  // Also load team_details.csv (Transfermarkt club_id -> club_name, logo_url)
  const tmByName = new Map();
  const tdPath = `${EXT}/team_details.csv`;
  if (fs.existsSync(tdPath)) {
    const tdLines = fs.readFileSync(tdPath, 'utf8').split(/\r?\n/);
    const th = parseCSVLine(tdLines[0]);
    const ciId = th.indexOf('club_id');
    const ciName = th.indexOf('club_name');
    const ciLogo = th.indexOf('logo_url');
    for (let i = 1; i < tdLines.length; i++) {
      if (!tdLines[i]) continue;
      const cols = parseCSVLine(tdLines[i]);
      const cid = (cols[ciId] || '').trim();
      const cn = (cols[ciName] || '').trim();
      const logo = (cols[ciLogo] || '').trim();
      if (cn && (logo || cid)) {
        const k = norm(cn);
        if (!tmByName.has(k)) tmByName.set(k, logo || `https://tmssl.akamaized.net/images/wappen/head/${cid}.png`);
      }
    }
  }

  // Explicit fixes for known misnamed clubs discovered in the audit
  const clubNameFixes = {
    'futebol-clube-amarante-pt': { name: 'Amarante', so: '5025' },
    'lourosa-popular-pt': { name: 'Lusitânia Lourosa', so: '37477' },
    'felgueiras-alvinegro-pt': { name: 'Felgueiras', so: '247093' },
    'metropolitano-de-vizela-pt': { name: 'Vizela', so: '5137' },
    'buenos-aires-sportivo-ar': { name: 'Atlanta', so: '6072' },
    'bremen-stadtelf-de': { name: 'Bremer SV', so: '42525' },
    'metropolitano-de-pelotas-br': { name: 'Brasil de Pelotas' },
    'esporte-clube-cuiaba-br': { name: 'Mixto' },
    'catalao-popular-br': { name: 'CRAC' },
    'granada-sc-ec': { name: null }, // revert to base name if wrong
    'aurenas-ec': { name: null },
  };

  // Collect all club IDs that need crest repair:
  // 1) All 31 opaque crests
  // 2) All clubs in duplicate crest hash groups (except legitimate B-team pairs like Ajax / Jong Ajax)
  const legitDupPairs = new Set(['aso-nl', 'jourem-aso-nl']);
  const toRepair = new Set();
  for (const x of rep.opaqueCrests) toRepair.add(x.id);
  for (const g of rep.dupCrestHashes) {
    for (const c of g.clubs) {
      if (!legitDupPairs.has(c.id)) toRepair.add(c.id);
    }
  }
  for (const id of Object.keys(clubNameFixes)) toRepair.add(id);

  console.log(`Total clubs queued for crest verification/repair: ${toRepair.size}`);

  let fixed = 0, removed = 0;
  const results = [];

  for (const id of toRepair) {
    const c = clubMap.get(id);
    if (!c) continue;
    const fix = clubNameFixes[id];
    const searchName = (fix && fix.name) ? fix.name : c.name;
    const outWebp = `${CLUBS_DIR}/${id}.webp`;

    const urls = [];
    if (fix && fix.so) urls.push(`https://img.sofascore.com/api/v1/team/${fix.so}/image`);
    if (c.s_id) urls.push(`https://img.sofascore.com/api/v1/team/${c.s_id}/image`);

    const rMatch = reepByName.get(norm(searchName));
    if (rMatch) {
      if (rMatch.so) urls.push(`https://img.sofascore.com/api/v1/team/${rMatch.so}/image`);
      if (rMatch.api) urls.push(`https://media.api-sports.io/football/teams/${rMatch.api}.png`);
      if (rMatch.tm) urls.push(`https://tmssl.akamaized.net/images/wappen/head/${rMatch.tm}.png`);
    }
    const tmUrl = tmByName.get(norm(searchName));
    if (tmUrl) urls.push(tmUrl);

    // Special well-known SofaScore IDs for big clubs that were in the opaque list
    const bigClubSo = {
      'corinto-paulista-br': '1957',
      'mersey-reds-uk': '44',
      'bilbao-lions-es': '2825',
      'seville-verdiblancos-es': '2816',
      'strasbourg-alsacienne-fr': '1659',
      'piju-ededorp-be': '2889',
      'kas-edri-be': '4859',
      'rfc-linford-be': '2901',
      'funchal-alvinegro-pt': '3013',
      'matosinhos-rubro-pt': '3014',
      'civique-bourg-en-bresse-fr': '1690',
      'pedrera-corvacho-uy': '3236',
      'pedrera-corvacho-uy': '3236',
      'uquibotefomu-terraalta-de-cajueiro-pe': '5280',
      'club-dorado-altavista-cl': '3157',
      'deportivo-buenos-aires-ar': '49202',
    };
    if (bigClubSo[id]) urls.unshift(`https://img.sofascore.com/api/v1/team/${bigClubSo[id]}/image`);

    const res = await fetchTransparentCrest([...new Set(urls)], outWebp, id.replace(/[^a-z0-9]/gi, '_'));
    if (res.ok) {
      fixed++;
      results.push({ id, name: searchName, status: 'FIXED', url: res.url });
    } else {
      // Remove the broken/opaque/duplicate crest so we NEVER show a street photo or wrong club crest!
      if (fs.existsSync(outWebp)) fs.unlinkSync(outWebp);
      removed++;
      results.push({ id, name: searchName, status: 'REMOVED' });
    }
  }

  console.log(`\n=== CREST REPAIR SUMMARY ===`);
  console.log(`Fixed with verified transparent crest: ${fixed}`);
  console.log(`Removed bad/unverifiable crests:       ${removed}`);
  for (const r of results) {
    if (r.status === 'FIXED') console.log(`  [FIXED]   ${r.id} (${r.name}) <- ${r.url}`);
  }
  console.log('Removed:');
  for (const r of results.filter(x => x.status === 'REMOVED')) {
    console.log(`  [REMOVED] ${r.id} (${r.name})`);
  }
}

main().catch(console.error);
