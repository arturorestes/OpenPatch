import fs from 'fs';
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

function expandAbbrev(name) {
  return (name || '')
    .replace(/\bDep\.\s*/gi, 'Deportivo ')
    .replace(/\bAtl\.\s*/gi, 'Atlético ')
    .replace(/\bAlte\.\s*/gi, 'Almirante ')
    .replace(/\bSp\.\s*/gi, 'Sportivo ')
    .replace(/\bJrs\./gi, 'Juniors')
    .replace(/\bInd\.\s*/gi, 'Independiente ')
    .replace(/\bEst\.\s*/gi, 'Estudiantes ')
    .replace(/\bGim\.\s*/gi, 'Gimnasia ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickLang(nationId) {
  if (['br', 'pt'].includes(nationId)) return 'pt';
  if (['ar', 'bo', 'cl', 'co', 'ec', 'pe', 'py', 'uy', 've', 'es', 'hn', 'mx'].includes(nationId)) return 'es';
  return 'en';
}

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

async function searchWikiClub(lang, query) {
  const sData = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=3&srsearch=${encodeURIComponent(query)}`);
  const hits = (sData.query?.search || []).filter(h => !/temporada|season|campeonato|copa|estádio|estadio|stadium|anexo:|list of/i.test(h.title));
  if (!hits.length) return null;

  for (const h of hits) {
    const pData = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(h.title)}`);
    const page = Object.values(pData.query?.pages || {})[0];
    const text = page?.revisions?.[0]?.slots?.main?.['*'] || '';
    // Verify it's actually a football club infobox
    if (!/(infobox|info\/clube|ficha de equipo|football club|clube de futebol|equipo de fútbol)/i.test(text)) continue;
    const fname = extractLogoFilename(text);
    let imgUrl = null;
    if (fname) {
      const iData = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent('File:' + fname)}`);
      const ii = Object.values(iData.query?.pages || {})[0]?.imageinfo?.[0];
      imgUrl = ii ? (ii.thumburl || ii.url) : null;
    }
    return { title: page.title.replace(/\s*\([^)]+\)\s*$/, '').trim(), imgUrl };
  }
  return null;
}

async function downloadToWebp(url, outPath, tmpTag) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) return false;
  const ct = res.headers.get('content-type') || '';
  if (!ct.startsWith('image/')) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
  if (ext === '.webp') {
    fs.writeFileSync(outPath, buf);
  } else {
    const tmp = `${TMP_DIR}/${tmpTag}${ext}`;
    fs.writeFileSync(tmp, buf);
    try { execFileSync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
    catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
    try { fs.unlinkSync(tmp); } catch {}
  }
  return fs.existsSync(outPath) && fs.statSync(outPath).size > 200;
}

async function run() {
  const matched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const unmatched = JSON.parse(fs.readFileSync(`${DATA}/ultimate_unmatched_clubs.json`, 'utf8'));

  // 1) Fix crests for the 98 already-named clubs missing crests
  const namedMissing = matched.filter(c => c.real_name && c.real_name !== 'Unknown' && !fs.existsSync(`${OUT_DIR}/${c.club_id}.webp`));
  console.log(`=== Part A: ${namedMissing.length} named clubs missing crests ===`);
  let okA = 0;
  for (let i = 0; i < namedMissing.length; i++) {
    const c = namedMissing[i];
    const outPath = `${OUT_DIR}/${c.club_id}.webp`;
    const clean = expandAbbrev(c.real_name);
    const lang = pickLang(c.nation_id);
    const kw = lang === 'pt' ? 'futebol' : (lang === 'es' ? 'fútbol' : 'football club');
    try {
      let hit = await searchWikiClub(lang, `${clean} ${kw}`);
      if ((!hit || !hit.imgUrl) && lang !== 'en') {
        hit = await searchWikiClub('en', `${clean} football club`);
      }
      if (hit && hit.imgUrl) {
        if (await downloadToWebp(hit.imgUrl, outPath, `na_${i}`)) {
          okA++;
        }
      }
    } catch {}
    if ((i + 1) % 20 === 0) console.log(`  Part A progress: ${i + 1}/${namedMissing.length} (added: ${okA})`);
    await new Promise(r => setTimeout(r, 200));
  }
  console.log(`Part A added crests: +${okA} / ${namedMissing.length}`);

  // 2) Resolve the 131 unnamed clubs via city + founded + sport keyword on Wikipedia
  console.log(`\n=== Part B: ${unmatched.length} unnamed clubs ===`);
  let okBName = 0, okBCrest = 0;
  const stillUnmatched = [];
  const usedNames = new Set(matched.map(c => `${c.nation_id}|${(c.real_name || '').toLowerCase()}`));

  for (let i = 0; i < unmatched.length; i++) {
    const c = unmatched[i];
    const lang = pickLang(c.nation_id);
    const kw = lang === 'pt' ? 'futebol' : (lang === 'es' ? 'fútbol' : 'football club');
    const qParts = [c.city_name, c.founded, kw].filter(Boolean).join(' ');
    let resolved = null;
    if (c.city_name && c.founded) {
      try {
        resolved = await searchWikiClub(lang, qParts);
        if (!resolved && lang !== 'en') {
          resolved = await searchWikiClub('en', `${c.city_name} ${c.founded} football club`);
        }
      } catch {}
    }

    if (resolved && resolved.title && !usedNames.has(`${c.nation_id}|${resolved.title.toLowerCase()}`)) {
      usedNames.add(`${c.nation_id}|${resolved.title.toLowerCase()}`);
      matched.push({
        club_id: c.id,
        nation_id: c.nation_id,
        nation_name: c.nation_name,
        stadium_id: c.stadium_id,
        fictional_name: c.name,
        real_name: resolved.title,
        real_stadium: null,
        wikidata_qid: null,
        tm_club_id: null,
        logo_url: resolved.imgUrl || null,
        source: 'wiki_search'
      });
      okBName++;
      if (resolved.imgUrl) {
        try {
          if (await downloadToWebp(resolved.imgUrl, `${OUT_DIR}/${c.id}.webp`, `nb_${i}`)) okBCrest++;
        } catch {}
      }
    } else {
      stillUnmatched.push(c);
    }
    if ((i + 1) % 25 === 0) console.log(`  Part B progress: ${i + 1}/${unmatched.length} (names: +${okBName}, crests: +${okBCrest})`);
    await new Promise(r => setTimeout(r, 220));
  }

  // Remove any "Unknown" club entries from matched
  const cleanedMatched = matched.filter(c => c.real_name && c.real_name !== 'Unknown');
  fs.writeFileSync(`${DATA}/ultimate_clubs.json`, JSON.stringify(cleanedMatched, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_clubs.json`, JSON.stringify(stillUnmatched, null, 2));

  const totalCrests = fs.readdirSync(OUT_DIR).length;
  console.log(`\n=== SUMMARY ===`);
  console.log(`Clubs with real names: ${cleanedMatched.length} / 1353 (+${okBName})`);
  console.log(`Club crests on disk:   ${totalCrests} / 1353 (+${okA + okBCrest})`);
}

run().catch(console.error);
