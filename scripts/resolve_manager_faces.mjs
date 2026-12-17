import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const UA = 'FootSimRealDBBuilder/1.0';
const WIKIS = [
  'en.wikipedia.org',
  'pt.wikipedia.org',
  'es.wikipedia.org',
  'de.wikipedia.org',
  'it.wikipedia.org',
];
const BATCH_SIZE = 35;
const DELAY_MS = 350;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function isBadImage(url, pageimage = '') {
  if (!url) return true;
  const target = `${url} ${pageimage}`.toLowerCase();
  if (target.includes('.svg')) return true;
  let decoded = target;
  try {
    decoded = decodeURIComponent(target);
  } catch {}
  if (/(?:^|[\/_ -])(flag|bandera|bandeira|drapeau|flagge|bandiera|map|mapa|karte|stadium|estadio|estádio|stadio|stadion|arena)(?:[\/_. -]|$)/i.test(decoded)) {
    return true;
  }
  return false;
}

function formatPass1Url(imgUrl) {
  if (!imgUrl) return null;
  let u = imgUrl.replace(/^http:\/\//, 'https://');
  if (u.includes('Special:FilePath/') && !/[?&]width=/.test(u)) {
    u += (u.includes('?') ? '&' : '?') + 'width=400';
  }
  return u;
}

async function queryWikiBatch(host, titles, extraParams = {}, retries = 6) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    prop: 'pageimages',
    pithumbsize: '400',
    pilimit: '50',
    pilicense: 'any',
    redirects: '1',
    titles: titles.join('|'),
    ...extraParams,
  });
  const url = `https://${host}/w/api.php?${params.toString()}`;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(25000),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500 || text.startsWith('You are making too many requests')) {
        const retryAfter = Number(res.headers.get('retry-after')) || 0;
        const waitMs = Math.max(retryAfter * 1000, attempt * 5000);
        console.warn(`  [${host}] HTTP ${res.status} rate-limited/server error (attempt ${attempt}/${retries}), sleeping ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      return JSON.parse(text);
    } catch (err) {
      if (attempt === retries) {
        console.error(`  [${host}] FAILED batch after ${retries} attempts: ${err.message}`);
        return null;
      }
      const waitMs = attempt * 3000;
      console.warn(`  [${host}] error (${err.message}), retrying in ${waitMs}ms...`);
      await sleep(waitMs);
    }
  }
  return null;
}

async function queryWikiBatchAllPages(host, titles) {
  const merged = { normalized: [], redirects: [], pages: {} };
  let cont = {};
  while (true) {
    const data = await queryWikiBatch(host, titles, cont);
    if (!data?.query) break;
    if (data.query.normalized) merged.normalized.push(...data.query.normalized);
    if (data.query.redirects) merged.redirects.push(...data.query.redirects);
    for (const [k, p] of Object.entries(data.query.pages || {})) {
      merged.pages[k] = { ...(merged.pages[k] || {}), ...p };
    }
    if (!data.continue) break;
    cont = data.continue;
    await sleep(DELAY_MS);
  }
  return merged;
}

async function run() {
  const ultimateManagers = JSON.parse(fs.readFileSync(`${DATA}/ultimate_managers.json`, 'utf8'));
  const patchManagers = JSON.parse(fs.readFileSync(`${DATA}/club_review_patches/managers_patch.json`, 'utf8'));
  const pass1Managers = JSON.parse(fs.readFileSync(`${DATA}/pass1_matched_managers.json`, 'utf8'));

  // Combine ultimate_managers + managers_patch, deduplicating by id
  const combinedMap = new Map();
  for (const m of ultimateManagers) {
    combinedMap.set(m.id, { id: m.id, real_name: m.real_name });
  }
  for (const m of patchManagers) {
    combinedMap.set(m.id, { id: m.id, real_name: m.real_name });
  }
  const allManagers = Array.from(combinedMap.values());
  console.log(`Combined unique managers: ${allManagers.length}`);

  // Map existing pass1 Wikimedia URLs
  const pass1ImgById = new Map();
  for (const m of pass1Managers) {
    if (m.img) {
      const formatted = formatPass1Url(m.img);
      if (formatted && !isBadImage(formatted)) {
        pass1ImgById.set(m.id, formatted);
      }
    }
  }

  const resolvedUrlById = new Map();
  for (const m of allManagers) {
    if (pass1ImgById.has(m.id)) {
      resolvedUrlById.set(m.id, pass1ImgById.get(m.id));
    }
  }
  console.log(`Pre-resolved from pass1_matched_managers.json: ${resolvedUrlById.size}`);

  let unresolved = allManagers.filter(m => !resolvedUrlById.has(m.id));
  console.log(`Remaining to resolve via Wikipedia API: ${unresolved.length}`);

  for (const host of WIKIS) {
    if (unresolved.length === 0) break;

    const uniqueTitles = Array.from(new Set(unresolved.map(m => m.real_name.trim()).filter(Boolean)));
    const titleToUrl = new Map();

    console.log(`Querying ${host} for ${uniqueTitles.length} unique titles...`);
    for (let i = 0; i < uniqueTitles.length; i += BATCH_SIZE) {
      const batch = uniqueTitles.slice(i, i + BATCH_SIZE);
      const query = await queryWikiBatchAllPages(host, batch);
      const normMap = new Map((query.normalized || []).map(x => [x.from, x.to]));
      const redirMap = new Map((query.redirects || []).map(x => [x.from, x.to]));
      const pagesByTitle = new Map(
        Object.values(query.pages || {}).map(p => [p.title, p])
      );

      for (const origTitle of batch) {
        let cur = normMap.get(origTitle) || origTitle;
        const seen = new Set([cur]);
        while (redirMap.has(cur)) {
          const next = redirMap.get(cur);
          if (seen.has(next)) break;
          seen.add(next);
          cur = next;
        }
        const page = pagesByTitle.get(cur);
        const thumbUrl = page?.thumbnail?.source;
        const pageimage = page?.pageimage || '';
        if (thumbUrl && !isBadImage(thumbUrl, pageimage)) {
          titleToUrl.set(origTitle, thumbUrl);
        }
      }
      if (i + BATCH_SIZE < uniqueTitles.length) {
        await sleep(DELAY_MS);
      }
    }

    let matchedThisWiki = 0;
    for (const m of unresolved) {
      const url = titleToUrl.get(m.real_name.trim());
      if (url) {
        resolvedUrlById.set(m.id, url);
        matchedThisWiki++;
      }
    }
    unresolved = allManagers.filter(m => !resolvedUrlById.has(m.id));
    console.log(`  ${host}: matched ${matchedThisWiki}, remaining ${unresolved.length}`);
    await sleep(1000);
  }

  const output = [];
  for (const m of allManagers) {
    const url = resolvedUrlById.get(m.id);
    if (url) {
      output.push({
        id: m.id,
        real_name: m.real_name,
        url,
      });
    }
  }

  fs.writeFileSync(`${DATA}/manager_face_targets.json`, JSON.stringify(output, null, 2));
  console.log(`\nSaved ${output.length} / ${allManagers.length} manager face targets to data/manager_face_targets.json`);
  if (unresolved.length > 0) {
    console.log(`Unresolved (${unresolved.length}):`);
    for (const m of unresolved) {
      console.log(`  - ${m.id}: ${m.real_name}`);
    }
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
