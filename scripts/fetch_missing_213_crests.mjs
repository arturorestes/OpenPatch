import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crests`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractLogoFilename(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:image|logo|escudo|imagem|logotipo)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function resolveWikiLang(items, lang, titleFn) {
  const foundUrls = new Map();
  const batchSize = 35;
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const titles = batch.map(titleFn);
    try {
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
          fileMap.get(key).push(batch[j].club_id);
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
            for (const cid of fileMap.get(ft)) foundUrls.set(cid, imgUrl);
          }
        }
      }
    } catch (e) {
      console.log(`  [${lang}] batch err: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 700));
  }
  return foundUrls;
}

async function run() {
  const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const missing = clubs.filter(c => !fs.existsSync(`${OUT_DIR}/${c.club_id}.webp`));
  console.log(`Matched clubs missing crests: ${missing.length}`);

  const logoUrls = new Map();

  // Pass 1: en.wikipedia
  const m1 = await resolveWikiLang(missing, 'en', c => c.real_name);
  for (const [k, v] of m1) logoUrls.set(k, v);
  console.log(`Found on en.wiki: ${logoUrls.size}`);

  // Pass 2: pt.wikipedia (especially Brazilian clubs!)
  let rem = missing.filter(c => !logoUrls.has(c.club_id));
  if (rem.length) {
    const m2 = await resolveWikiLang(rem, 'pt', c => c.real_name);
    for (const [k, v] of m2) logoUrls.set(k, v);
    console.log(`Total after pt.wiki: ${logoUrls.size}`);
  }

  // Pass 3: es.wikipedia (South American clubs!)
  rem = missing.filter(c => !logoUrls.has(c.club_id));
  if (rem.length) {
    const m3 = await resolveWikiLang(rem, 'es', c => c.real_name);
    for (const [k, v] of m3) logoUrls.set(k, v);
    console.log(`Total after es.wiki: ${logoUrls.size}`);
  }

  // Download & convert
  let ok = 0, failed = 0;
  for (const c of missing) {
    const url = logoUrls.get(c.club_id);
    if (!url) continue;
    const outPath = `${OUT_DIR}/${c.club_id}.webp`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/m213_${c.club_id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      else failed++;
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 120));
  }

  const totalOnDisk = fs.readdirSync(OUT_DIR).length;
  console.log(`\nAdded +${ok} crests (failed: ${failed}). TOTAL club crests on disk: ${totalOnDisk} / 1353`);
}

run().catch(console.error);
