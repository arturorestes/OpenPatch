import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const COMP_DIR = `${ROOT}/assets/competitions`;
const NAT_DIR = `${ROOT}/assets/nations_crests`;
const TMP_DIR = `${ROOT}/data/tmp_polish`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  return res.json();
}

function extractLogo(text) {
  if (!text) return null;
  const m = text.match(/\|\s*(?:Badge|badge|logo|image|logotipo|imagem|escudo|blason)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Fichier):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function getWikiImg(lang, title) {
  const d = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions|images&imlimit=20&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(title)}`);
  const p = Object.values(d.query?.pages || {})[0];
  if (!p || p.missing !== undefined) return null;
  let fname = extractLogo(p.revisions?.[0]?.slots?.main?.['*']);
  if (!fname && p.images) {
    const c = p.images.find(im => /(logo|escudo|badge|crest|feder|assoc|ligue|svff|anfa|ffer|ffms)/i.test(im.title) && !/flag_of|commons-logo|wiki|ambox/i.test(im.title));
    if (c) fname = c.title.replace(/^(?:File|Ficheiro|Fichier|Archivo):/i, '');
  }
  if (!fname || /flag_of/i.test(fname)) return null;
  const info = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent('File:' + fname)}`);
  const ii = Object.values(info.query?.pages || {})[0]?.imageinfo?.[0];
  return ii ? (ii.thumburl || ii.url) : null;
}

async function downloadToWebp(url, outPath, tag) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) return false;
  const ct = res.headers.get('content-type') || '';
  if (!ct.startsWith('image/')) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
  if (ext === '.webp') fs.writeFileSync(outPath, buf);
  else {
    const tmp = `${TMP_DIR}/${tag}${ext}`;
    fs.writeFileSync(tmp, buf);
    try { execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
    catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '82', outPath], { stdio: 'ignore' }); }
    try { fs.unlinkSync(tmp); } catch {}
  }
  return fs.existsSync(outPath) && fs.statSync(outPath).size > 200;
}

const COMP_TARGETS = [
  ['br-campeonato-sul-mato-grossense', [['en', 'Federação de Futebol de Mato Grosso do Sul'], ['pt', 'Federação de Futebol de Mato Grosso do Sul']]],
  ['br-campeonato-rondoniense', [['en', 'Federação de Futebol do Estado de Rondônia'], ['pt', 'Federação de Futebol do Estado de Rondônia']]],
];

const NAT_TARGETS = [
  ['se', [['en', 'Swedish Football Association'], ['sv', 'Svenska Fotbollförbundet']]],
  ['cf', [['en', 'Central African Football Federation'], ['fr', 'Fédération centrafricaine de football']]],
  ['cg', [['en', 'Congolese Football Federation'], ['fr', 'Fédération congolaise de football']]],
  ['dj', [['en', 'Djiboutian Football Federation'], ['fr', 'Fédération djiboutienne de football']]],
  ['er', [['en', 'Eritrean National Football Federation'], ['fr', "Fédération d'Érythrée de football"]]],
  ['gp', [['en', 'Guadeloupean League of Football'], ['fr', 'Ligue guadeloupéenne de football']]],
  ['ly', [['en', 'Libyan Football Federation'], ['fr', 'Fédération de Libye de football']]],
  ['mg', [['en', 'Malagasy Football Federation'], ['fr', 'Fédération malgache de football']]],
  ['nc', [['en', 'New Caledonian Football Federation'], ['fr', 'Fédération calédonienne de football']]],
  ['np', [['en', 'All Nepal Football Association'], ['fr', 'Fédération du Népal de football']]],
  ['td', [['en', 'Chadian Football Federation'], ['fr', 'Fédération tchadienne de football']]],
];

async function processSet(targets, dir, label) {
  for (const [id, tries] of targets) {
    const out = `${dir}/${id}.webp`;
    if (fs.existsSync(out) && fs.statSync(out).size > 200) continue;
    let ok = false;
    for (const [lang, title] of tries) {
      try {
        const url = await getWikiImg(lang, title);
        if (url && await downloadToWebp(url, out, `${label}_${id}`)) {
          console.log(`  [${label}] OK: ${id} (${lang}:${title})`);
          ok = true;
          break;
        }
      } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    if (!ok) console.log(`  [${label}] MISS: ${id}`);
  }
}

async function run() {
  await processSet(COMP_TARGETS, COMP_DIR, 'comp');
  await processSet(NAT_TARGETS, NAT_DIR, 'nat');
  console.log(`\nTOTAL Competitions: ${fs.readdirSync(COMP_DIR).length} / 105`);
  console.log(`TOTAL Nations:      ${fs.readdirSync(NAT_DIR).length} / 204`);
}

run().catch(console.error);
