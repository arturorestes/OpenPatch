import fs from 'fs';

const clubs = JSON.parse(
  fs.readFileSync('C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data/phase1_clubs_map.json', 'utf8')
);

const UA = 'FootSimRealDBBuilder/1.0 (personal non-commercial use)';

async function resolveBatch(titles) {
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops|images&imlimit=20&ppprop=wikibase_item&titles=' +
    encodeURIComponent(titles.join('|'));
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function run() {
  const titleToQid = new Map();
  const titleToWikiTitle = new Map();

  for (let i = 0; i < clubs.length; i += 40) {
    const batch = clubs.slice(i, i + 40);
    const titles = batch.map(c => c.wiki_title);
    const data = await resolveBatch(titles);

    const normalized = new Map();
    for (const n of (data.query.normalized || [])) normalized.set(n.from, n.to);
    const redirects = new Map();
    for (const r of (data.query.redirects || [])) redirects.set(r.from, r.to);

    const pagesByTitle = new Map();
    for (const p of Object.values(data.query.pages || {})) {
      pagesByTitle.set(p.title, p);
    }

    for (const c of batch) {
      let t = c.wiki_title;
      if (normalized.has(t)) t = normalized.get(t);
      if (redirects.has(t)) t = redirects.get(t);
      const p = pagesByTitle.get(t);
      if (p && p.pageprops && p.pageprops.wikibase_item) {
        c.wikidata_qid = p.pageprops.wikibase_item;
        c.resolved_wiki_title = p.title;
      } else {
        c.wikidata_qid = null;
        c.resolved_wiki_title = t;
      }
    }
  }

  const found = clubs.filter(c => c.wikidata_qid).length;
  const missing = clubs.filter(c => !c.wikidata_qid);
  console.log(`Resolved QIDs: ${found} / ${clubs.length}`);
  if (missing.length) {
    console.log('Missing QIDs:', missing.map(m => `${m.club_id} (${m.wiki_title})`));
  }

  fs.writeFileSync(
    'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026/data/phase1_clubs_map.json',
    JSON.stringify(clubs, null, 2)
  );
}

run().catch(console.error);
