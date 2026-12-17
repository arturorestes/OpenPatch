import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/nations_crests`;
const TMP_DIR = `${ROOT}/data/tmp_nat_crests`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

const NAME_OVERRIDES = {
  us: "United States men's national soccer team",
  ca: "Canada men's national soccer team",
  au: "Australia men's national soccer team",
  nz: "New Zealand men's national football team",
  ie: "Republic of Ireland national football team",
  cz: "Czech Republic national football team",
  kr: "South Korea national football team",
  kp: "North Korea national football team",
  ci: "Ivory Coast national football team",
  tr: "Turkey national football team",
  cn: "China national football team",
  ae: "United Arab Emirates national football team",
  cd: "DR Congo national football team",
  cg: "Congo national football team",
  cv: "Cape Verde national football team",
  ba: "Bosnia and Herzegovina national football team",
  mk: "North Macedonia national football team",
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractBadge(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:Badge|badge|image|logo)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function run() {
  const nations = JSON.parse(fs.readFileSync(`${DATA}/all_nations.json`, 'utf8').replace(/^\uFEFF/, ''));
  const logoUrls = new Map();
  const batchSize = 35;

  for (let i = 0; i < nations.length; i += batchSize) {
    const batch = nations.slice(i, i + batchSize);
    const titles = batch.map(n => NAME_OVERRIDES[n.id] || `${n.name} national football team`);
    try {
      const data = await fetchJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(titles.join('|'))}`);
      const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
      const redir = new Map((data.query?.redirects || []).map(x => [x.from, x.to]));
      const pages = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));

      const fileMap = new Map();
      for (let j = 0; j < batch.length; j++) {
        let t = norm.get(titles[j]) || titles[j];
        t = redir.get(t) || t;
        const fname = extractBadge(pages.get(t)?.revisions?.[0]?.slots?.main?.['*']);
        if (fname && !/flag_of/i.test(fname)) {
          const key = 'File:' + fname;
          if (!fileMap.has(key)) fileMap.set(key, []);
          fileMap.get(key).push(batch[j].id);
        }
      }

      const fts = Array.from(fileMap.keys());
      if (fts.length > 0) {
        await new Promise(r => setTimeout(r, 500));
        const info = await fetchJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(fts.join('|'))}`);
        const iNorm = new Map((info.query?.normalized || []).map(x => [x.from, x.to]));
        const iPages = new Map(Object.values(info.query?.pages || {}).map(p => [p.title, p]));
        for (const ft of fts) {
          const ii = iPages.get(iNorm.get(ft) || ft)?.imageinfo?.[0];
          const url = ii ? (ii.thumburl || ii.url) : null;
          if (url) {
            for (const id of fileMap.get(ft)) logoUrls.set(id, url);
          }
        }
      }
    } catch (e) {
      console.log(`Batch ${i} err: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 600));
  }

  console.log(`Resolved national team / federation crests: ${logoUrls.size} / ${nations.length}`);

  let ok = 0, failed = 0;
  for (const n of nations) {
    const url = logoUrls.get(n.id);
    if (!url) continue;
    const outPath = `${OUT_DIR}/${n.id}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) { ok++; continue; }
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/${n.id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      else failed++;
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 110));
  }

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR);
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone! Nation crests WebP: ${files.length} / ${nations.length} (failed: ${failed})`);
  console.log(`Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/crest)`);
}

run().catch(console.error);
