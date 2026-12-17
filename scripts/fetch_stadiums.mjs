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
const CACHE_URLS = `${DATA}/stadium_photo_urls.json`;

async function sparql(query, retries = 3) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  for (let a = 1; a <= retries; a++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' },
        signal: AbortSignal.timeout(25000)
      });
      if (res.status === 429 || res.status >= 500) { await new Promise(r => setTimeout(r, a * 3000)); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return JSON.parse(await res.text());
    } catch (e) {
      if (a === retries) throw e;
      await new Promise(r => setTimeout(r, a * 2000));
    }
  }
}

async function resolveThumbUrls(fileNames) {
  const map = new Map();
  for (let i = 0; i < fileNames.length; i += 45) {
    const batch = fileNames.slice(i, i + 45);
    const titles = batch.map(f => 'File:' + f).join('|');
    try {
      const res = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=400&titles=${encodeURIComponent(titles)}`, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(20000)
      });
      const data = await res.json();
      const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
      const pages = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));
      for (const f of batch) {
        const key = norm.get('File:' + f) || ('File:' + f);
        const ii = pages.get(key)?.imageinfo?.[0];
        if (ii) map.set(f, ii.thumburl || ii.url);
      }
    } catch {}
    await new Promise(r => setTimeout(r, 400));
  }
  return map;
}

async function run() {
  let targets = null;
  if (fs.existsSync(CACHE_URLS)) {
    targets = JSON.parse(fs.readFileSync(CACHE_URLS, 'utf8'));
  } else {
    const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
    const stadiumToClubQid = new Map();
    for (const c of clubs) {
      if (c.stadium_id && c.wikidata_qid && !stadiumToClubQid.has(c.stadium_id)) {
        stadiumToClubQid.set(c.stadium_id, c.wikidata_qid);
      }
    }
    const entries = Array.from(stadiumToClubQid.entries());
    const qidToFname = new Map();
    const qids = Array.from(new Set(entries.map(e => e[1])));
    for (let i = 0; i < qids.length; i += 80) {
      const batch = qids.slice(i, i + 80);
      const values = batch.map(q => `wd:${q}`).join(' ');
      const q = `SELECT ?club ?img WHERE { VALUES ?club { ${values} } ?club wdt:P115 ?venue . ?venue wdt:P18 ?img . }`;
      try {
        const data = await sparql(q);
        for (const b of data.results.bindings) {
          const cq = b.club.value.split('/').pop();
          const img = b.img?.value;
          if (img && !qidToFname.has(cq)) {
            qidToFname.set(cq, decodeURIComponent(img.split('/').pop()));
          }
        }
      } catch {}
      await new Promise(r => setTimeout(r, 250));
    }
    const uniqueFnames = Array.from(new Set(qidToFname.values()));
    console.log(`Resolving direct thumb URLs for ${uniqueFnames.length} Commons files...`);
    const fnameToUrl = await resolveThumbUrls(uniqueFnames);
    targets = entries
      .map(([stadiumId, cq]) => ({ stadiumId, url: fnameToUrl.get(qidToFname.get(cq)) }))
      .filter(x => x.url);
    fs.writeFileSync(CACHE_URLS, JSON.stringify(targets, null, 2));
  }

  console.log(`Downloading ${targets.length} stadium photos politely (1 worker, backoff on 429)...`);
  let ok = 0, skipped = 0, failed = 0, backoffMs = 250;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const outPath = `${OUT_DIR}/${t.stadiumId}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) {
      skipped++;
      ok++;
      continue;
    }
    let success = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(t.url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
        if (res.status === 429) {
          backoffMs = Math.min(backoffMs + 500, 4000);
          await new Promise(r => setTimeout(r, attempt * 3500));
          continue;
        }
        if (!res.ok) break;
        const ct = res.headers.get('content-type') || '';
        if (!ct.startsWith('image/')) break;
        const buf = Buffer.from(await res.arrayBuffer());
        const ext = ct.includes('png') ? '.png' : (ct.includes('webp') ? '.webp' : '.jpg');
        if (ext === '.webp') fs.writeFileSync(outPath, buf);
        else {
          const tmp = `${TMP_DIR}/s_${i}${ext}`;
          fs.writeFileSync(tmp, buf);
          try { execFileSync(CWEBP, ['-q', '72', '-m', '4', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
          catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=400:-1', '-c:v', 'libwebp', '-q:v', '72', outPath], { stdio: 'ignore' }); }
          try { fs.unlinkSync(tmp); } catch {}
        }
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 300) {
          success = true;
          backoffMs = Math.max(200, backoffMs - 20);
        }
        break;
      } catch {
        await new Promise(r => setTimeout(r, attempt * 1500));
      }
    }
    if (success) ok++;
    else failed++;
    if ((i + 1) % 100 === 0) {
      console.log(`  Stadiums progress: ${i + 1}/${targets.length} (ok: ${ok}, skipped: ${skipped}, failed: ${failed})`);
    }
    await new Promise(r => setTimeout(r, backoffMs));
  }

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR);
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone! Stadium photos WebP: ${files.length} (ok: ${ok}, skipped: ${skipped}, failed: ${failed})`);
  console.log(`Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/stadium)`);
}

run().catch(console.error);
