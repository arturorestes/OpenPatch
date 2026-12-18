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
const TRIED_LOG = `${ROOT}/data/stadiums_aerial_tried.json`;
fs.mkdirSync(TMP, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'OpenPatchFootSim/0.3 (https://github.com/arturorestes/OpenPatch; non-commercial community project)';

const LIMIT = parseInt(process.argv[2] || '200', 10);
const ROUND_NAME = process.argv[3] || 'round2';

function q(sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const GENERIC = new Set([
  'estadio', 'stadium', 'arena', 'stade', 'stadion', 'park', 'ground', 'field', 'campo',
  'municipal', 'nacional', 'national', 'olimpico', 'olympic', 'olympiastadion', 'complex',
  'de', 'do', 'da', 'dos', 'das', 'del', 'la', 'el', 'le', 'les', 'los', 'las', 'the', 'of', 'at',
  'spotify', 'riyadh', 'air', 'orange', 'mhp', 'allianz', 'red', 'bull', 'emirates', 'etihad',
  'mercedes', 'benz', 'volkswagen', 'signal', 'iduna', 'neo', 'quimica', 'mrv', 'brb', 'casa', 'apostas',
  'football', 'soccer', 'sports', 'club', 'city', 'new', 'san', 'sao', 'santa', 'saint', 'jose', 'antonio', 'carlos'
]);

const CITY_GUARDS = [
  ['berlin', 'berlin'], ['buenos aires', 'buenos aires'], ['sunderland', 'sunderland'],
  ['south australia', 'australia'], ['salford', 'salford'], ['trafford park', 'trafford park'],
  ['lima', 'lima'], ['santiago', 'santiago'], ['montevideo', 'montevideo'], ['roma', 'rome'],
  ['madrid', 'madrid'], ['barcelona', 'barcelona'], ['london', 'london'], ['paris', 'paris'],
  ['munich', 'munich'], ['munchen', 'munich'], ['dortmund', 'dortmund'], ['milan', 'milan'],
];

function coreTokens(name) {
  const clean = norm(name.replace(/\(.*?\)/g, ''));
  return clean.split(' ').filter(t => t.length >= 4 && !GENERIC.has(t));
}

function noWrongCity(ft, city) {
  const cNorm = norm(city || '');
  for (const [needle, cityKey] of CITY_GUARDS) {
    if (ft.includes(needle) && !cNorm.includes(cityKey) && !cNorm.includes(needle)) {
      return false;
    }
  }
  return true;
}

function titleMatchesStadium(fileTitle, stadiumName, city) {
  const ft = norm(fileTitle.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, ''));
  if (!noWrongCity(ft, city)) return false;
  const toks = coreTokens(stadiumName);
  const cNorm = norm(city || '');
  if (toks.length === 0) {
    const full = norm(stadiumName);
    return ft.includes(full) || (cNorm.length >= 4 && ft.includes(cNorm) && /stadi|arena|stade|estadi/.test(ft));
  }
  const hits = toks.filter(t => ft.includes(t));
  if (toks.length <= 2) return hits.length === toks.length;
  return hits.length >= 2;
}

function scoreTitle(title) {
  const t = title.toLowerCase();
  let s = 0;
  if (/aerial|aerea|aérea|drone|luftbild|aérienne|from above|bird.?s.?eye|helicopter/.test(t)) s += 24;
  else if (/exterior|facade|fachada|outside|außen|aussen|front|entrance|entr/.test(t)) s += 14;
  else if (/overview|vista/.test(t)) s += 8;

  if (/interior|inside|innen|pitch|field|gramado|campo|stands|tribune|match|vs\.|versus|crowd|fans|supporters|logo|map|plan|diagram|svg|coat|crest|construction|obras|terreno|travaux|renewing|demolition|ruins|19\d\d|18\d\d|sign|plaque|ticket|metro|station|bus|stopping|statue|museum|locker|tunnel|bench|scoreboard|flag|fireworks|concert|stage|training|entrainement|entrenament|centre de formation|model|maquete|night|noite|chiesa|church|igreja|cathedral|band|circulo|centro storico|centro hist|toilets|hospitalaria|domiciliaria|schlossgarten|putney/.test(t)) s -= 40;
  if (/\.svg$|\.gif$|\.tif$|\.pdf$/i.test(t)) s -= 100;
  return s;
}

async function searchCommonsCategory(cleanName) {
  // Try exact Commons category: Category:<cleanName>
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent('Category:' + cleanName)}&gcmtype=file&gcmlimit=25&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=800&format=json`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const d = await r.json();
    const pages = Object.values(d.query?.pages || {});
    const ranked = [];
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii || !ii.thumburl) continue;
      if (!/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
      if (ii.width < 600 || ii.height < 350) continue;
      if (ii.width < ii.height * 1.18) continue;
      const sc = scoreTitle(p.title || '');
      if (sc >= 12) ranked.push({ title: p.title, url: ii.thumburl, score: sc + 5 });
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked[0] || null;
  } catch { return null; }
}

async function searchAerialCommons(stadiumName, city) {
  const cleanName = stadiumName
    .replace(/\(.*?\)/g, '')
    .replace(/^(Spotify|Riyadh Air|Orange|Estádio Municipal|Estadio Municipal)\s+/i, '')
    .trim();

  // Pass 1: Direct Commons Category (highest precision!)
  const catHit = await searchCommonsCategory(stadiumName.replace(/\(.*?\)/g, '').trim());
  if (catHit) return catHit;
  if (cleanName !== stadiumName) {
    const catHit2 = await searchCommonsCategory(cleanName);
    if (catHit2) return catHit2;
  }

  // Pass 2: Strict Wikimedia Commons file search
  const query = `"${cleanName}" (aerial OR aérea OR aerea OR drone OR luftbild OR aérienne OR exterior OR facade OR fachada OR outside)`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=15&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=800&format=json`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
    if (r.status === 429) { await new Promise(res => setTimeout(res, 4000)); return null; }
    if (!r.ok) return null;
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
      if (sc >= 12) ranked.push({ title: p.title, url: ii.thumburl, score: sc });
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked[0] || null;
  } catch { return null; }
}

async function saveStandardStadium(inFile, outWebp, tag) {
  const tmpPng = `${TMP}/out_${tag}.png`;
  try {
    const vf = 'scale=360:240:force_original_aspect_ratio=increase,crop=360:240,eq=contrast=1.04:saturation=1.08,unsharp=3:3:0.35:3:3:0.0';
    await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', inFile, '-vf', vf, '-frames:v', '1', tmpPng]);
    await execFileAsync(CWEBP, ['-q', '74', '-m', '6', '-quiet', tmpPng, '-o', outWebp]);
    return true;
  } catch { return false; }
  finally { try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {} }
}

async function main() {
  const doneSet = new Set(fs.existsSync(DONE_LOG) ? JSON.parse(fs.readFileSync(DONE_LOG, 'utf8')) : []);
  const triedSet = new Set(fs.existsSync(TRIED_LOG) ? JSON.parse(fs.readFileSync(TRIED_LOG, 'utf8')) : []);

  const targets = q(`
    SELECT s.id, s.name, s.city, s.nation_id, s.capacity, COALESCE(MAX(c.reputation), 0) AS rep
    FROM stadiums s
    LEFT JOIN clubs c ON c.stadium_id = s.id
    GROUP BY s.id
    ORDER BY (CASE WHEN s.nation_id='br' AND COALESCE(MAX(c.reputation),0) >= 55 THEN 1 ELSE 0 END) DESC,
             COALESCE(MAX(c.reputation), 0) DESC,
             COALESCE(s.capacity, 0) DESC;
  `).filter(s => !doneSet.has(s.id) && !triedSet.has(s.id)).slice(0, LIMIT);

  console.log(`=== ${ROUND_NAME.toUpperCase()}: Scanning ${targets.length} stadiums (already aerial=${doneSet.size}, tried=${triedSet.size}) ===`);
  let updated = 0, missed = 0;
  const newlyUpdated = [];

  for (let i = 0; i < targets.length; i++) {
    const st = targets[i];
    triedSet.add(st.id);
    const hit = await searchAerialCommons(st.name, st.city);
    if (!hit) { missed++; }
    else {
      const tmpIn = `${TMP}/in_${ROUND_NAME}_${i}.jpg`;
      try {
        const r = await fetch(hit.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length >= 4000) {
            fs.writeFileSync(tmpIn, buf);
            if (await saveStandardStadium(tmpIn, path.join(STAD_DIR, `${st.id}.webp`), `${ROUND_NAME}_${i}`)) {
              updated++;
              doneSet.add(st.id);
              newlyUpdated.push({ id: st.id, name: st.name, nation: st.nation_id, title: hit.title });
            } else missed++;
          } else missed++;
        } else missed++;
      } catch { missed++; }
      finally { try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {} }
    }

    if ((i + 1) % 25 === 0 || i + 1 === targets.length) {
      console.log(`  [${ROUND_NAME}] ${i + 1}/${targets.length} | upgraded: +${updated} | miss: ${missed} | total_aerial: ${doneSet.size}`);
      fs.writeFileSync(DONE_LOG, JSON.stringify([...doneSet], null, 2));
      fs.writeFileSync(TRIED_LOG, JSON.stringify([...triedSet], null, 2));
    }
    await new Promise(res => setTimeout(res, 350));
  }

  fs.writeFileSync(DONE_LOG, JSON.stringify([...doneSet], null, 2));
  fs.writeFileSync(TRIED_LOG, JSON.stringify([...triedSet], null, 2));
  fs.writeFileSync(`${ROOT}/data/stadiums_aerial_${ROUND_NAME}.json`, JSON.stringify(newlyUpdated, null, 2));
  console.log(`\n=== ${ROUND_NAME.toUpperCase()} COMPLETE: +${updated} upgraded (Total aerial: ${doneSet.size}) ===`);
  for (const x of newlyUpdated.slice(0, 20)) {
    console.log(`  [${x.nation}] ${x.name} <- ${x.title}`);
  }
}

main().catch(console.error);
