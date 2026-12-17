import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/stadiums`;
const TMP_DIR = `${ROOT}/data/tmp_stadiums`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function pickLang(nationId) {
  if (['br', 'pt'].includes(nationId)) return 'pt';
  if (['ar', 'bo', 'cl', 'co', 'ec', 'pe', 'py', 'uy', 've', 'es', 'mx', 'hn'].includes(nationId)) return 'es';
  if (['de', 'at', 'ch'].includes(nationId)) return 'de';
  if (['fr', 'be'].includes(nationId)) return 'fr';
  if (['it'].includes(nationId)) return 'it';
  return 'en';
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

async function searchStadiumPhoto(lang, query) {
  const d = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=3&prop=pageimages&pithumbsize=400&pilicense=any`);
  const pages = Object.values(d.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
  for (const p of pages) {
    if (p.thumbnail?.source) {
      const src = p.thumbnail.source;
      // Skip SVG logos/maps/flags
      if (/\.(svg)/i.test(src) || /flag_of|location_map|coat_of_arms/i.test(src)) continue;
      return { url: src, title: p.title };
    }
  }
  return null;
}

async function downloadToWebp(url, outPath, tag) {
  for (let a = 1; a <= 3; a++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (res.status === 429) { await new Promise(r => setTimeout(r, a * 3000)); continue; }
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') || '';
      if (!ct.startsWith('image/')) return false;
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('png') ? '.png' : (ct.includes('webp') ? '.webp' : '.jpg');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/${tag}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '72', '-m', '4', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=400:-1', '-c:v', 'libwebp', '-q:v', '72', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      return fs.existsSync(outPath) && fs.statSync(outPath).size > 300;
    } catch {
      await new Promise(r => setTimeout(r, a * 1500));
    }
  }
  return false;
}

async function run() {
  // Query all stadiums with their club info from out/database.db
  const raw = execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT s.id, s.name, s.city, s.nation_id,
           (SELECT c.name FROM clubs c WHERE c.stadium_id = s.id LIMIT 1) AS club_name
    FROM stadiums s;
  `], { encoding: 'utf8' });
  const allStadiums = JSON.parse(raw);
  const missing = allStadiums.filter(s => !fs.existsSync(`${OUT_DIR}/${s.id}.webp`));
  console.log(`Missing stadiums to deep-search: ${missing.length} / ${allStadiums.length}`);

  let added = 0;
  for (let i = 0; i < missing.length; i++) {
    const s = missing[i];
    const outPath = `${OUT_DIR}/${s.id}.webp`;
    const lang = pickLang(s.nation_id);
    const kw = lang === 'pt' ? 'estádio' : (lang === 'es' ? 'estadio' : (lang === 'de' ? 'stadion' : (lang === 'fr' ? 'stade' : (lang === 'it' ? 'stadio' : 'stadium'))));
    let hit = null;
    try {
      // Try stadium name + city in native language
      if (s.name && !/Stadium$/i.test(s.name)) {
        hit = await searchStadiumPhoto(lang, `${s.name} ${s.city || ''} ${kw}`);
      }
      // Fallback: club name + stadium keyword
      if (!hit && s.club_name) {
        hit = await searchStadiumPhoto(lang, `${s.club_name} ${kw}`);
      }
      // Fallback: en.wikipedia
      if (!hit && lang !== 'en') {
        hit = await searchStadiumPhoto('en', `${s.name || s.club_name} stadium`);
      }
      if (hit && await downloadToWebp(hit.url, outPath, `ds_${i}`)) {
        added++;
      }
    } catch {}
    if ((i + 1) % 50 === 0) {
      console.log(`  Deep stadium search: ${i + 1}/${missing.length} (added: +${added})`);
    }
    await new Promise(r => setTimeout(r, 220));
  }

  const total = fs.readdirSync(OUT_DIR).length;
  console.log(`\nDone! Added +${added} stadium photos. TOTAL stadiums on disk: ${total} / ${allStadiums.length}`);
}

run().catch(console.error);
