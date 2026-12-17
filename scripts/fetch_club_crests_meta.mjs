import fs from 'fs';

const BASE = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data';
const clubs = JSON.parse(fs.readFileSync(`${BASE}/phase1_clubs_map.json`, 'utf8'));
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
  }
  return JSON.parse(text);
}

function extractLogoFilename(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:image|logo|escudo|imagem)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  let raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function resolveMissingOnLang(missingClubs, lang) {
  const titleToClub = new Map();
  const batchSize = 35;
  let found = 0;

  for (let i = 0; i < missingClubs.length; i += batchSize) {
    const batch = missingClubs.slice(i, i + batchSize);
    const titles = batch.map(c => lang === 'en' ? (c.resolved_wiki_title || c.wiki_title) : c.real_name);
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(titles.join('|'))}`;
    const data = await fetchJson(url);

    const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
    const redir = new Map((data.query?.redirects || []).map(x => [x.from, x.to]));
    const pagesByTitle = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));

    const fileMap = new Map(); // File:xxx -> club[]
    for (let j = 0; j < batch.length; j++) {
      let t = titles[j];
      if (norm.has(t)) t = norm.get(t);
      if (redir.has(t)) t = redir.get(t);
      const p = pagesByTitle.get(t);
      const text = p?.revisions?.[0]?.slots?.main?.['*'] || '';
      const fname = extractLogoFilename(text);
      if (fname) {
        const key = 'File:' + fname;
        if (!fileMap.has(key)) fileMap.set(key, []);
        fileMap.get(key).push(batch[j]);
      }
    }

    const fileTitles = Array.from(fileMap.keys());
    if (fileTitles.length > 0) {
      await new Promise(r => setTimeout(r, 800));
      const infoUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=256&titles=${encodeURIComponent(fileTitles.join('|'))}`;
      const infoData = await fetchJson(infoUrl);
      const iNorm = new Map((infoData.query?.normalized || []).map(x => [x.from, x.to]));
      const iPages = new Map(Object.values(infoData.query?.pages || {}).map(p => [p.title, p]));

      for (const ft of fileTitles) {
        const resolvedTitle = iNorm.get(ft) || ft;
        const ip = iPages.get(resolvedTitle);
        const ii = ip?.imageinfo?.[0];
        const imgUrl = ii ? (ii.thumburl || ii.url) : null;
        if (imgUrl) {
          for (const c of fileMap.get(ft)) {
            if (!c.crest_url) {
              c.crest_url = imgUrl;
              found++;
            }
          }
        }
      }
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return found;
}

async function run() {
  let missing = clubs.filter(c => !c.crest_url);
  console.log(`Missing before batched pass: ${missing.length}`);
  if (missing.length > 0) {
    const fEn = await resolveMissingOnLang(missing, 'en');
    console.log(`Found on en.wikipedia: ${fEn}`);
  }
  missing = clubs.filter(c => !c.crest_url);
  if (missing.length > 0) {
    const fPt = await resolveMissingOnLang(missing, 'pt');
    console.log(`Found on pt.wikipedia: ${fPt}`);
  }
  const totalFound = clubs.filter(c => c.crest_url).length;
  const stillMissing = clubs.filter(c => !c.crest_url).map(c => `${c.club_id} (${c.real_name})`);
  console.log(`Total crests resolved: ${totalFound} / ${clubs.length}`);
  if (stillMissing.length) console.log('Still missing:', stillMissing);

  fs.writeFileSync(`${BASE}/phase1_clubs_map.json`, JSON.stringify(clubs, null, 2));
}

run().catch(console.error);
