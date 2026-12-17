import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crests`;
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
  if (['nl'].includes(nationId)) return 'nl';
  if (['ro'].includes(nationId)) return 'ro';
  return 'en';
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractLogo(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:image|logo|escudo|imagem|logotipo|blason|wappen)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo|Fichier|Datei):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function searchWikiCrest(lang, query) {
  const s = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=3&srsearch=${encodeURIComponent(query)}`);
  const hits = (s.query?.search || []).filter(h => !/temporada|season|campeonato|copa|estádio|estadio|stadium|anexo:|list of/i.test(h.title));
  for (const h of hits) {
    const pData = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions|images&imlimit=15&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(h.title)}`);
    const page = Object.values(pData.query?.pages || {})[0];
    const text = page?.revisions?.[0]?.slots?.main?.['*'] || '';
    let fname = extractLogo(text);
    if (!fname && page?.images) {
      const c = page.images.find(im => /(logo|escudo|crest|wappen|blason|emblem)/i.test(im.title) && !/flag_of|commons-logo|wiki|ambox/i.test(im.title));
      if (c) fname = c.title.replace(/^[^:]+:/, '');
    }
    if (!fname || /flag_of|location_map/i.test(fname)) continue;
    const iData = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent('File:' + fname)}`);
    const ii = Object.values(iData.query?.pages || {})[0]?.imageinfo?.[0];
    if (ii) return ii.thumburl || ii.url;
  }
  return null;
}

async function searchCommonsCrest(query) {
  const d = await fetchJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=5&srsearch=${encodeURIComponent(query)}`);
  const hits = (d.query?.search || []).filter(h => /\.(svg|png|webp)$/i.test(h.title) && /(escudo|logo|crest|wappen|fc|ec|sc|ac|cd|ca)/i.test(h.title) && !/flag|map|stadium|estadio|kit/i.test(h.title));
  if (!hits.length) return null;
  const iData = await fetchJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(hits[0].title)}`);
  const ii = Object.values(iData.query?.pages || {})[0]?.imageinfo?.[0];
  return ii ? (ii.thumburl || ii.url) : null;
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
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/${tag}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      return fs.existsSync(outPath) && fs.statSync(outPath).size > 200;
    } catch {
      await new Promise(r => setTimeout(r, a * 1500));
    }
  }
  return false;
}

async function run() {
  const raw = execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT c.id, c.name, c.nation_id, ct.name AS city_name, c.founded
    FROM clubs c
    LEFT JOIN cities ct ON ct.id = c.city_id;
  `], { encoding: 'utf8' });
  const allClubs = JSON.parse(raw);
  const missing = allClubs.filter(c => !fs.existsSync(`${OUT_DIR}/${c.id}.webp`));
  console.log(`Deep-searching ${missing.length} clubs missing crests...`);

  let added = 0;
  for (let i = 0; i < missing.length; i++) {
    const c = missing[i];
    const outPath = `${OUT_DIR}/${c.id}.webp`;
    const lang = pickLang(c.nation_id);
    const kw = lang === 'pt' ? 'futebol' : (lang === 'es' ? 'fútbol' : 'football');
    let url = null;
    try {
      url = await searchWikiCrest(lang, `${c.name} ${kw}`);
      if (!url && lang !== 'en') url = await searchWikiCrest('en', `${c.name} football`);
      if (!url) url = await searchCommonsCrest(`${c.name} ${lang === 'pt' || lang === 'es' ? 'escudo' : 'logo'}`);
      if (!url && c.city_name && c.founded) {
        url = await searchWikiCrest(lang, `${c.city_name} ${c.founded} ${kw}`);
      }
      if (url && await downloadToWebp(url, outPath, `dc_${i}`)) {
        added++;
      }
    } catch {}
    if ((i + 1) % 25 === 0) {
      console.log(`  Deep club search: ${i + 1}/${missing.length} (added: +${added})`);
    }
    await new Promise(r => setTimeout(r, 240));
  }

  const total = fs.readdirSync(OUT_DIR).length;
  console.log(`\nDone! Added +${added} club crests. TOTAL clubs on disk: ${total} / 1353`);
}

run().catch(console.error);
