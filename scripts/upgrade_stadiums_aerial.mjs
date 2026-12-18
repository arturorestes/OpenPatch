import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const STAD_DIR = `${ROOT}/assets/stadiums`;
const TMP = `${ROOT}/data/tmp_stad_aerial`;
const DONE_LOG = `${ROOT}/data/stadiums_aerial_done.json`;
fs.mkdirSync(TMP, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'OpenPatchFootSim/0.3 (https://github.com/arturorestes/OpenPatch; non-commercial community project)';

const LIMIT = parseInt(process.argv[2] || '80', 10);

function q(sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Strip sponsor prefixes & generic stadium words to get the core distinctive tokens
const GENERIC = new Set([
  'estadio', 'stadium', 'arena', 'stade', 'stadion', 'park', 'ground', 'field', 'campo',
  'municipal', 'nacional', 'national', 'olimpico', 'olympic', 'olympiastadion', 'complex',
  'de', 'do', 'da', 'dos', 'das', 'del', 'la', 'el', 'le', 'les', 'los', 'las', 'the', 'of', 'at',
  'spotify', 'riyadh', 'air', 'orange', 'mhp', 'allianz', 'red', 'bull', 'emirates', 'etihad',
  'mercedes', 'benz', 'volkswagen', 'signal', 'iduna', 'neo', 'quimica', 'mrv', 'brb', 'casa', 'apostas',
  'football', 'soccer', 'sports', 'club', 'city', 'new', 'san', 'sao', 'santa', 'saint', 'jose', 'antonio', 'carlos'
]);

function coreTokens(name) {
  const clean = norm(name.replace(/\(.*?\)/g, ''));
  const toks = clean.split(' ').filter(t => t.length >= 4 && !GENERIC.has(t));
  return toks;
}

function titleMatchesStadium(fileTitle, stadiumName, city) {
  const ft = norm(fileTitle.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, ''));
  const toks = coreTokens(stadiumName);
  const cNorm = norm(city || '');
  // Reject obvious wrong-city collisions
  if (/south australia|ilfishalle|sunderland/i.test(ft) && !/sunderland/i.test(cNorm)) return false;

  if (toks.length === 0) {
    // Fallback: require full normalized stadium name OR city + stadium keyword
    const full = norm(stadiumName);
    return ft.includes(full) || (cNorm.length >= 4 && ft.includes(cNorm) && /stadi|arena|stade|estadi/.test(ft));
  }
  // Require ALL core tokens (if 1-2 tokens) or at least 2 core tokens (if >=3 tokens)
  const hits = toks.filter(t => ft.includes(t));
  if (toks.length <= 2) return hits.length === toks.length;
  return hits.length >= 2;
}

function scoreTitle(title) {
  const t = title.toLowerCase();
  let s = 0;
  if (/aerial|aerea|aérea|drone|luftbild|aérienne|from above|bird.?s.?eye|helicopter/.test(t)) s += 20;
  else if (/exterior|facade|fachada|outside|außen|aussen|overview|panoram/.test(t)) s += 12;
  if (/interior|inside|innen|pitch|field|gramado|campo|stands|tribune|match|vs\.|versus|crowd|fans|supporters|logo|map|plan|diagram|svg|coat|crest|construction|obras|demolition|ruins|19\d\d|18\d\d|sign|plaque|ticket|metro|station|bus|statue|museum|locker|tunnel|bench|scoreboard|flag|fireworks|concert|stage|training|model|maquete/.test(t)) s -= 30;
  if (/\.svg$|\.gif$|\.tif$|\.pdf$/i.test(t)) s -= 100;
  return s;
}

async function searchAerialCommons(stadiumName, city) {
  // Clean sponsor prefixes for better Wikimedia search (e.g. "Spotify Camp Nou" -> "Camp Nou", "Riyadh Air Metropolitano" -> "Metropolitano")
  const cleanName = stadiumName
    .replace(/\(.*?\)/g, '')
    .replace(/^(Spotify|Riyadh Air|Orange)\s+/i, '')
    .trim();

  const queries = [
    `"${cleanName}" (aerial OR aérea OR aerea OR drone OR luftbild OR aérienne OR exterior OR facade OR fachada)`,
    `"${cleanName}" ${city || ''} (aerial OR exterior OR facade OR vista)`,
  ];

  for (const query of queries) {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=15&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=800&format=json`;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (r.status === 429) { await new Promise(res => setTimeout(res, 4000)); continue; }
      if (!r.ok) continue;
      const d = await r.json();
      const pages = Object.values(d.query?.pages || {});
      const ranked = [];
      for (const p of pages) {
        const ii = p.imageinfo?.[0];
        if (!ii || !ii.thumburl) continue;
        if (!/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
        if (ii.width < 600 || ii.height < 350) continue;
        if (ii.width < ii.height * 1.18) continue;
        if (!titleMatchesStadium(p.title || '', cleanName, city)) continue;
        const sc = scoreTitle(p.title || '');
        if (sc >= 10) ranked.push({ title: p.title, url: ii.thumburl, score: sc, w: ii.width, h: ii.height });
      }
      ranked.sort((a, b) => b.score - a.score);
      if (ranked.length > 0) return ranked[0];
    } catch {}
    await new Promise(res => setTimeout(res, 350));
  }
  return null;
}

async function saveStandardStadium(inFile, outWebp, tag) {
  const tmpPng = `${TMP}/out_${tag}.png`;
  try {
    const vf = 'scale=360:240:force_original_aspect_ratio=increase,crop=360:240,eq=contrast=1.04:saturation=1.08,unsharp=3:3:0.35:3:3:0.0';
    await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inFile, '-vf', vf, '-frames:v', '1', tmpPng]);
    await execFileAsync(CWEBP, ['-q', '74', '-m', '6', '-quiet', tmpPng, '-o', outWebp]);
    return true;
  } catch {
    return false;
  } finally {
    try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
  }
}

async function main() {
  // Step 0: Restore ALL 42 stadiums touched in the previous unstrict run from OpenPatch-0.3.0.fsim first!
  if (fs.existsSync(`${ROOT}/data/stadiums_aerial_batch1_report.json`)) {
    const prev = JSON.parse(fs.readFileSync(`${ROOT}/data/stadiums_aerial_batch1_report.json`, 'utf8'));
    if (prev.length > 0) {
      const idsList = prev.map(x => `'assets/stadiums/${x.id}.webp'`).join(',');
      const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead('D:\\Users\\artur.feijo\\Documents\\OpenPatch-0.3.0.fsim')
$want = @(${idsList})
$rest = 0
foreach ($w in $want) {
  $e = $z.GetEntry($w)
  if ($null -ne $e) {
    $out = '${STAD_DIR}/' + [System.IO.Path]::GetFileName($w)
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $out, $true)
    $rest++
  }
}
$z.Dispose()
Write-Output "Restored $rest previous stadium images cleanly before strict re-run."
`;
      console.log(execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }).trim());
    }
  }

  // Reset doneSet to ONLY Maracanã (user ref)
  const doneSet = new Set();
  const maracana = q("SELECT id, name FROM stadiums WHERE name LIKE '%Maracan%' AND nation_id='br';");
  const userRef = 'C:/Users/artur.feijo/.gemini/antigravity/brain/4033b30d-2866-468f-88e7-d0302256986a/.user_uploaded/media_1797614839890_442320b5.jpg';
  if (fs.existsSync(userRef)) {
    for (const m of maracana) {
      if (await saveStandardStadium(userRef, path.join(STAD_DIR, `${m.id}.webp`), `ref_${m.id}`)) {
        doneSet.add(m.id);
        console.log(`[USER REF] Applied Maracanã aerial photo to ${m.id} (${m.name})`);
      }
    }
  }

  const targets = q(`
    SELECT s.id, s.name, s.city, s.nation_id, s.capacity, COALESCE(MAX(c.reputation), 0) AS rep
    FROM stadiums s
    LEFT JOIN clubs c ON c.stadium_id = s.id
    GROUP BY s.id
    ORDER BY (CASE WHEN s.nation_id='br' AND COALESCE(MAX(c.reputation),0) >= 60 THEN 1 ELSE 0 END) DESC,
             COALESCE(MAX(c.reputation), 0) DESC,
             COALESCE(s.capacity, 0) DESC;
  `).filter(s => !doneSet.has(s.id)).slice(0, LIMIT);

  console.log(`\nStrict Aerial/Exterior upgrade for ${targets.length} top stadiums...`);
  let updated = 0, missed = 0;
  const newlyUpdated = [];

  for (let i = 0; i < targets.length; i++) {
    const st = targets[i];
    const hit = await searchAerialCommons(st.name, st.city);
    if (!hit) { missed++; continue; }
    const tmpIn = `${TMP}/in_${i}.jpg`;
    try {
      const r = await fetch(hit.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (!r.ok) { missed++; continue; }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 4000) { missed++; continue; }
      fs.writeFileSync(tmpIn, buf);
      if (await saveStandardStadium(tmpIn, path.join(STAD_DIR, `${st.id}.webp`), `st_${i}`)) {
        updated++;
        doneSet.add(st.id);
        newlyUpdated.push({ id: st.id, name: st.name, nation: st.nation_id, title: hit.title });
      } else { missed++; }
    } catch { missed++; }
    finally { try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {} }

    if ((i + 1) % 20 === 0 || i + 1 === targets.length) {
      console.log(`  Progress: ${i + 1}/${targets.length} | verified aerial upgraded: +${updated} | miss: ${missed}`);
    }
    await new Promise(res => setTimeout(res, 500));
  }

  fs.writeFileSync(DONE_LOG, JSON.stringify([...doneSet], null, 2));
  fs.writeFileSync(`${ROOT}/data/stadiums_aerial_batch1_strict.json`, JSON.stringify(newlyUpdated, null, 2));
  console.log(`\n=== STRICT AERIAL/EXTERIOR BATCH 1 COMPLETE ===`);
  console.log(`Upgraded: +${updated} (+Maracanã ref) | Total aerial-verified: ${doneSet.size}`);
  for (const x of newlyUpdated) {
    console.log(`  [${x.nation}] ${x.name} <- ${x.title}`);
  }
}

main().catch(console.error);
