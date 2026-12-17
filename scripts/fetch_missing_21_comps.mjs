import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUT_DIR = `${ROOT}/assets/competitions`;
const TMP_DIR = `${ROOT}/data/tmp_comps`;
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

const TARGETS = [
  ['a-league-au', 'en', 'A-League'],
  ['concacaf-champions-cup', 'en', 'CONCACAF Champions Cup'],
  ['bo-division-profesional', 'es', 'Primera División de Bolivia'],
  ['superliga-dk', 'en', 'Danish Superliga'],
  ['loi-ie', 'en', 'League of Ireland Premier Division'],
  ['py-division-profesional', 'es', 'Primera División de Paraguay'],
  ['superliga-ro', 'en', 'Liga I'],
  ['py-division-intermedia', 'es', 'División Intermedia'],
  ['br-campeonato-carioca', 'pt', 'Campeonato Carioca de Futebol'],
  ['br-campeonato-baiano', 'pt', 'Campeonato Baiano de Futebol'],
  ['br-campeonato-catarinense', 'pt', 'Campeonato Catarinense de Futebol'],
  ['br-campeonato-acriano', 'pt', 'Campeonato Acriano de Futebol'],
  ['br-campeonato-amapaense', 'pt', 'Campeonato Amapaense de Futebol'],
  ['br-campeonato-capixaba', 'pt', 'Campeonato Capixaba de Futebol'],
  ['br-campeonato-maranhense', 'pt', 'Campeonato Maranhense de Futebol'],
  ['br-campeonato-mato-grossense', 'pt', 'Campeonato Mato-Grossense de Futebol'],
  ['br-campeonato-sul-mato-grossense', 'pt', 'Campeonato Sul-Mato-Grossense de Futebol'],
  ['br-campeonato-paraibano', 'pt', 'Campeonato Paraibano de Futebol'],
  ['br-campeonato-piauiense', 'pt', 'Campeonato Piauiense de Futebol'],
  ['br-campeonato-rondoniense', 'pt', 'Campeonato Rondoniense de Futebol'],
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  return res.json();
}
function extractLogo(t) {
  const m = (t || '').match(/\|\s*(?:logo|image|escudo|imagem|logotipo)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function run() {
  let ok = 0;
  for (const lang of ['en', 'pt', 'es']) {
    const batch = TARGETS.filter(x => x[1] === lang && !fs.existsSync(`${OUT_DIR}/${x[0]}.webp`));
    if (!batch.length) continue;
    const titles = batch.map(x => x[2]);
    const data = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(titles.join('|'))}`);
    const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
    const redir = new Map((data.query?.redirects || []).map(x => [x.from, x.to]));
    const pages = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));

    const fileMap = new Map();
    for (const [id, , title] of batch) {
      let t = norm.get(title) || title;
      t = redir.get(t) || t;
      const fname = extractLogo(pages.get(t)?.revisions?.[0]?.slots?.main?.['*']);
      if (fname) fileMap.set('File:' + fname, id);
    }
    const fts = Array.from(fileMap.keys());
    if (!fts.length) continue;
    const info = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(fts.join('|'))}`);
    const iNorm = new Map((info.query?.normalized || []).map(x => [x.from, x.to]));
    const iPages = new Map(Object.values(info.query?.pages || {}).map(p => [p.title, p]));

    for (const ft of fts) {
      const id = fileMap.get(ft);
      const ii = iPages.get(iNorm.get(ft) || ft)?.imageinfo?.[0];
      const url = ii ? (ii.thumburl || ii.url) : null;
      if (!url) continue;
      const outPath = `${OUT_DIR}/${id}.webp`;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
        if (!res.ok) continue;
        const ct = res.headers.get('content-type') || '';
        const buf = Buffer.from(await res.arrayBuffer());
        const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
        if (ext === '.webp') fs.writeFileSync(outPath, buf);
        else {
          const tmp = `${TMP_DIR}/m21_${id}${ext}`;
          fs.writeFileSync(tmp, buf);
          try { execFileSync(CWEBP, ['-q', '80', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
          catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
          try { fs.unlinkSync(tmp); } catch {}
        }
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      } catch {}
      await new Promise(r => setTimeout(r, 120));
    }
  }
  console.log(`Added +${ok} competition logos. TOTAL competitions on disk: ${fs.readdirSync(OUT_DIR).length} / 105`);
}

run().catch(console.error);
