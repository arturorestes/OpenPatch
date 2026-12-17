import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUT_DIR = `${ROOT}/assets/competitions`;
const TMP_DIR = `${ROOT}/data/tmp_comps`;
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

// Search queries across en.wiki, pt.wiki, es.wiki, and commons for the 11 missing competitions
const MISSING = [
  ['a-league-au', [['en', 'A-League_Men'], ['commons', 'A-League logo']]],
  ['bo-division-profesional', [['es', 'División Profesional de Bolivia'], ['en', 'Bolivian Primera División'], ['commons', 'Federación Boliviana de Fútbol']]],
  ['py-division-intermedia', [['es', 'División Intermedia (Paraguay)'], ['commons', 'Asociación Paraguaya de Fútbol']]],
  ['br-campeonato-carioca', [['en', 'Campeonato Carioca'], ['pt', 'Federação de Futebol do Estado do Rio de Janeiro'], ['commons', 'Campeonato Carioca']]],
  ['br-campeonato-baiano', [['en', 'Campeonato Baiano'], ['pt', 'Federação Bahiana de Futebol'], ['commons', 'Federação Bahiana de Futebol']]],
  ['br-campeonato-catarinense', [['en', 'Campeonato Catarinense'], ['pt', 'Federação Catarinense de Futebol'], ['commons', 'Federação Catarinense de Futebol']]],
  ['br-campeonato-acriano', [['en', 'Campeonato Acreano'], ['pt', 'Federação de Futebol do Acre'], ['commons', 'Federação de Futebol do Acre']]],
  ['br-campeonato-capixaba', [['en', 'Campeonato Capixaba'], ['pt', 'Federação de Futebol do Estado do Espírito Santo'], ['commons', 'Campeonato Capixaba']]],
  ['br-campeonato-sul-mato-grossense', [['en', 'Campeonato Sul-Mato-Grossense'], ['pt', 'Federação de Futebol de Mato Grosso do Sul'], ['commons', 'Federação de Futebol de Mato Grosso do Sul']]],
  ['br-campeonato-rondoniense', [['en', 'Campeonato Rondoniense'], ['pt', 'Federação de Futebol do Estado de Rondônia'], ['commons', 'Federação de Futebol do Estado de Rondônia']]],
  ['br-campeonato-sergipano', [['en', 'Campeonato Sergipano'], ['pt', 'Federação Sergipana de Futebol'], ['commons', 'Federação Sergipana de Futebol']]],
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  return res.json();
}

function extractAnyLogo(text) {
  if (!text) return null;
  const m = text.match(/\|\s*(?:logo|image|escudo|imagem|logotipo|bandeira)\s*=\s*([^\n\r}]+)/i);
  if (m) {
    const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
    const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
    if (fm) return fm[1].trim();
  }
  return null;
}

async function getImageUrlFromWikiPage(lang, title) {
  const data = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions|images&imlimit=20&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(title)}`);
  const page = Object.values(data.query?.pages || {})[0];
  if (!page || page.missing !== undefined) return null;
  const text = page.revisions?.[0]?.slots?.main?.['*'] || '';
  let fname = extractAnyLogo(text);
  if (!fname && page.images) {
    // Pick first logo/escudo/emblem/crest/federação image on the page
    const cand = page.images.find(im => /(logo|escudo|emblem|crest|feder|campeonato|league|cup|divisi)/i.test(im.title) && !/flag_of|commons-logo|wiki|ambox|edit/i.test(im.title));
    if (cand) fname = cand.title.replace(/^(?:File|Ficheiro|Archivo):/i, '');
  }
  if (!fname) return null;
  const info = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent('File:' + fname)}`);
  const ii = Object.values(info.query?.pages || {})[0]?.imageinfo?.[0];
  return ii ? (ii.thumburl || ii.url) : null;
}

async function searchCommonsFile(query) {
  const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=5&srsearch=${encodeURIComponent(query)}`);
  const hits = (data.query?.search || []).filter(h => /\.(svg|png|webp|jpg)$/i.test(h.title) && !/flag|map|stadium|estadio|arena/i.test(h.title));
  if (!hits.length) return null;
  const info = await fetchJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(hits[0].title)}`);
  const ii = Object.values(info.query?.pages || {})[0]?.imageinfo?.[0];
  return ii ? (ii.thumburl || ii.url) : null;
}

async function run() {
  let ok = 0;
  for (const [id, attempts] of MISSING) {
    const outPath = `${OUT_DIR}/${id}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) { ok++; continue; }
    let url = null;
    for (const [src, q] of attempts) {
      try {
        url = src === 'commons' ? await searchCommonsFile(q) : await getImageUrlFromWikiPage(src, q);
        if (url) break;
      } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    if (!url) {
      console.log(`  STILL MISSING: ${id}`);
      continue;
    }
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/last11_${id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
        console.log(`  OK: ${id}`);
        ok++;
      }
    } catch (e) {
      console.log(`  FAIL ${id}: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 150));
  }
  console.log(`\nTOTAL competitions on disk: ${fs.readdirSync(OUT_DIR).length} / 105`);
}

run().catch(console.error);
