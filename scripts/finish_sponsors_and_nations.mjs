import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const SP_DIR = `${ROOT}/assets/sponsors`;
const NAT_DIR = `${ROOT}/assets/nations_crests`;
const TMP_DIR = `${ROOT}/data/tmp_polish`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

const SP_OVERRIDES = {
  'garage-north': ['en', 'BYD Company'],
  'prairie-trust': ['pt', 'Banco Bradesco'],
  'credit-grove': ['pt', 'Betano'],
  'strip-works': ['pt', 'Penalty (empresa)'],
  'pitch-kit': ['pt', 'Topper (marca)'],
};

const NAT_OVERRIDES = {
  ie: 'Republic of Ireland national football team',
  sc: 'Scotland national football team',
  ni: 'Northern Ireland national football team',
  pt: 'Portugal national football team',
  pf: 'Tahiti national football team',
  cg: 'Congo national football team',
  kp: 'North Korea national football team',
  mk: 'North Macedonia national football team',
  nz: "New Zealand men's national football team",
  sz: 'Eswatini national football team',
  tw: 'Chinese Taipei national football team',
  ps: 'Palestine national football team',
  hk: 'Hong Kong national football team',
  gp: 'Guadeloupe national football team',
  mq: 'Martinique national football team',
  nc: 'New Caledonia national football team',
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractImage(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:Badge|badge|logo|image|logotipo|imagem|escudo)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function getWikiImgUrl(lang, title, allowFlag = false) {
  const data = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(title)}`);
  const page = Object.values(data.query?.pages || {})[0];
  if (!page || page.missing !== undefined) return null;
  const fname = extractImage(page.revisions?.[0]?.slots?.main?.['*']);
  if (!fname) return null;
  if (!allowFlag && /flag_of/i.test(fname)) return null;
  const info = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent('File:' + fname)}`);
  const ii = Object.values(info.query?.pages || {})[0]?.imageinfo?.[0];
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
        try { execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '82', outPath], { stdio: 'ignore' }); }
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
  // 1) Finish remaining sponsors -> target 142/142
  const sponsors = JSON.parse(fs.readFileSync(`${DATA}/ultimate_sponsors.json`, 'utf8'));
  const missSp = sponsors.filter(s => !fs.existsSync(`${SP_DIR}/${s.id}.webp`));
  console.log(`=== Finishing ${missSp.length} Sponsors ===`);
  let spOk = 0;
  for (const s of missSp) {
    const [lang, title] = SP_OVERRIDES[s.id] || ['en', s.wiki_title];
    try {
      let url = await getWikiImgUrl(lang, title, true);
      if (!url && lang !== 'en') url = await getWikiImgUrl('en', s.wiki_title, true);
      if (!url) url = await getWikiImgUrl('pt', s.real_name, true);
      if (url && await downloadToWebp(url, `${SP_DIR}/${s.id}.webp`, `sp_${s.id}`)) {
        console.log(`  Sponsor OK: ${s.real_name}`);
        spOk++;
      } else {
        console.log(`  Sponsor MISS: ${s.real_name}`);
      }
    } catch (e) {
      console.log(`  Sponsor ERR ${s.real_name}: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 300));
  }
  console.log(`TOTAL Sponsors WebP: ${fs.readdirSync(SP_DIR).length} / 142`);

  // 2) Finish remaining nations -> target ~200+/204
  const nations = JSON.parse(fs.readFileSync(`${DATA}/all_nations.json`, 'utf8').replace(/^\uFEFF/, ''));
  const missNat = nations.filter(n => !fs.existsSync(`${NAT_DIR}/${n.id}.webp`));
  console.log(`\n=== Finishing ${missNat.length} Nation Federation Crests ===`);
  let natOk = 0;
  for (let i = 0; i < missNat.length; i++) {
    const n = missNat[i];
    const mainTitle = NAT_OVERRIDES[n.id] || `${n.name} national football team`;
    try {
      let url = await getWikiImgUrl('en', mainTitle, false);
      if (!url) url = await getWikiImgUrl('en', `${n.name} Football Association`, false);
      if (!url) url = await getWikiImgUrl('en', `${n.name} Football Federation`, false);
      if (!url) url = await getWikiImgUrl('en', `Football Federation of ${n.name}`, false);
      if (!url) url = await getWikiImgUrl('en', `Football Association of ${n.name}`, false);
      if (url && await downloadToWebp(url, `${NAT_DIR}/${n.id}.webp`, `nat_${n.id}`)) {
        natOk++;
      }
    } catch {}
    if ((i + 1) % 20 === 0) console.log(`  Nations progress: ${i + 1}/${missNat.length} (added: +${natOk})`);
    await new Promise(r => setTimeout(r, 280));
  }
  console.log(`TOTAL Nations Federation Crests WebP: ${fs.readdirSync(NAT_DIR).length} / 204 (+${natOk})`);
}

run().catch(console.error);
