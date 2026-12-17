import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const comps = JSON.parse(fs.readFileSync(`${ROOT}/data/all_competitions.json`, 'utf8').replace(/^\uFEFF/, ''));
const OUT_DIR = `${ROOT}/assets/competitions`;
const TMP_DIR = `${ROOT}/data/tmp_comps`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

// Manual Wikipedia title overrides for competitions with ambiguous short names
const WIKI_OVERRIDES = {
  'br-brasileirao-serie-a': ['en', 'Campeonato Brasileiro Série A'],
  'br-brasileirao-serie-b': ['en', 'Campeonato Brasileiro Série B'],
  'br-brasileirao-serie-c': ['en', 'Campeonato Brasileiro Série C'],
  'br-brasileirao-serie-d': ['en', 'Campeonato Brasileiro Série D'],
  'br-copa-do-brasil': ['en', 'Copa do Brasil'],
  'ar-liga-profesional': ['en', 'Argentine Primera División'],
  'ar-primera-nacional': ['en', 'Primera Nacional'],
  'ar-copa-argentina': ['en', 'Copa Argentina'],
  'laliga-es': ['en', 'La Liga'],
  'laliga-2-es': ['en', 'Segunda División'],
  'serie-a-it': ['en', 'Serie A'],
  'serie-b-it': ['en', 'Serie B'],
  'premier-league-uk': ['en', 'Premier League'],
  'championship-uk': ['en', 'EFL Championship'],
  'league-one-uk': ['en', 'EFL League One'],
  'league-two-uk': ['en', 'EFL League Two'],
  'fa-cup-uk': ['en', 'FA Cup'],
  'bundesliga-de': ['en', 'Bundesliga'],
  'bundesliga-2-de': ['en', '2. Bundesliga'],
  '3-liga-de': ['en', '3. Liga'],
  'ligue-1-fr': ['en', 'Ligue 1'],
  'ligue-2-fr': ['en', 'Ligue 2'],
  'ligue-3-fr': ['en', 'Championnat National'],
  'liga-portugal-pt': ['en', 'Primeira Liga'],
  'liga-portugal-2-pt': ['en', 'Liga Portugal 2'],
  'pro-league-be': ['en', 'Belgian Pro League'],
  'cl-liga-de-primera': ['en', 'Chilean Primera División'],
  'co-primera-a': ['en', 'Categoría Primera A'],
  'uy-liga-auf': ['en', 'Uruguayan Primera División'],
  'pe-liga-1': ['en', 'Liga 1 (Peru)'],
  'ec-liga-pro': ['en', 'Ecuadorian Serie A'],
  'py-primera-division': ['en', 'Paraguayan Primera División'],
  've-liga-futve': ['en', 'Venezuelan Primera División'],
  'bo-division-profesional': ['en', 'Bolivian Primera División'],
  'a-league-au': ['en', 'A-League Men'],
  'k-league-kr': ['en', 'K League 1'],
  'super-lig-tr': ['en', 'Süper Lig'],
  'conmebol-copa-libertadores': ['en', 'Copa Libertadores'],
  'conmebol-copa-sudamericana': ['en', 'Copa Sudamericana'],
  'conmebol-recopa': ['en', 'Recopa Sudamericana'],
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractLogoFilename(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:logo|image|escudo|imagem|logotipo)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function resolveBatch(items, lang, getTitle) {
  const foundUrls = new Map();
  const batchSize = 35;
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const titles = batch.map(getTitle);
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(titles.join('|'))}`;
    const data = await fetchJson(url);
    const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
    const redir = new Map((data.query?.redirects || []).map(x => [x.from, x.to]));
    const pages = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));

    const fileMap = new Map();
    for (let j = 0; j < batch.length; j++) {
      let t = titles[j];
      if (norm.has(t)) t = norm.get(t);
      if (redir.has(t)) t = redir.get(t);
      const p = pages.get(t);
      const text = p?.revisions?.[0]?.slots?.main?.['*'] || '';
      const fname = extractLogoFilename(text);
      if (fname) {
        const key = 'File:' + fname;
        if (!fileMap.has(key)) fileMap.set(key, []);
        fileMap.get(key).push(batch[j].id);
      }
    }

    const fileTitles = Array.from(fileMap.keys());
    if (fileTitles.length > 0) {
      await new Promise(r => setTimeout(r, 600));
      const infoUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(fileTitles.join('|'))}`;
      const infoData = await fetchJson(infoUrl);
      const iNorm = new Map((infoData.query?.normalized || []).map(x => [x.from, x.to]));
      const iPages = new Map(Object.values(infoData.query?.pages || {}).map(p => [p.title, p]));
      for (const ft of fileTitles) {
        const resolved = iNorm.get(ft) || ft;
        const ii = iPages.get(resolved)?.imageinfo?.[0];
        const imgUrl = ii ? (ii.thumburl || ii.url) : null;
        if (imgUrl) {
          for (const id of fileMap.get(ft)) foundUrls.set(id, imgUrl);
        }
      }
    }
    await new Promise(r => setTimeout(r, 700));
  }
  return foundUrls;
}

async function run() {
  const logoUrls = new Map();

  // Pass 1: en.wikipedia with overrides + exact competition name
  const m1 = await resolveBatch(comps, 'en', c => WIKI_OVERRIDES[c.id]?.[1] || c.name);
  for (const [k, v] of m1) logoUrls.set(k, v);
  console.log(`Pass 1 (en.wiki): ${logoUrls.size} / ${comps.length}`);

  // Pass 2: pt.wikipedia for missing (especially Brazilian Estaduais!)
  let missing = comps.filter(c => !logoUrls.has(c.id));
  if (missing.length) {
    const m2 = await resolveBatch(missing, 'pt', c => c.name.replace(/\s+(Série A1?|Primeira Divisão|Módulo I)$/i, ''));
    for (const [k, v] of m2) logoUrls.set(k, v);
    console.log(`Pass 2 (pt.wiki): ${logoUrls.size} / ${comps.length}`);
  }

  // Pass 3: es.wikipedia for remaining missing (South American / Spanish)
  missing = comps.filter(c => !logoUrls.has(c.id));
  if (missing.length) {
    const m3 = await resolveBatch(missing, 'es', c => c.name);
    for (const [k, v] of m3) logoUrls.set(k, v);
    console.log(`Pass 3 (es.wiki): ${logoUrls.size} / ${comps.length}`);
  }

  // Download & convert to WebP
  let ok = 0, failed = 0;
  for (const c of comps) {
    const url = logoUrls.get(c.id);
    if (!url) continue;
    const outPath = `${OUT_DIR}/${c.id}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) { ok++; continue; }
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/${c.id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      else failed++;
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 120));
  }

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR);
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone! Competition logos WebP: ${files.length} / ${comps.length} (failed: ${failed})`);
  console.log(`Total size: ${(totalBytes / 1024).toFixed(1)} KB (avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/logo)`);
  const stillMissing = comps.filter(c => !fs.existsSync(`${OUT_DIR}/${c.id}.webp`)).map(c => `${c.id} (${c.name})`);
  if (stillMissing.length) console.log(`Missing (${stillMissing.length}):`, stillMissing.slice(0, 20));
}

run().catch(console.error);
