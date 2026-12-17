import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/sponsors`;
const TMP_DIR = `${ROOT}/data/tmp_sponsors`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

// Ordered highest-reputation -> lowest-reputation per industry
// [displayName, enWikiTitle]
const BRANDS = {
  agriculture: [
    ['John Deere', 'John Deere'],
    ['Cargill', 'Cargill'],
    ['Syngenta', 'Syngenta'],
    ['Corteva', 'Corteva'],
    ['Bunge', 'Bunge Global'],
    ['Yara', 'Yara International'],
    ['JBS', 'JBS S.A.'],
    ['BRF', 'BRF S.A.'],
    ['The Mosaic Company', 'The Mosaic Company'],
    ['New Holland', 'New Holland Agriculture'],
    ['Massey Ferguson', 'Massey Ferguson'],
  ],
  airlines: [
    ['Emirates', 'Emirates (airline)'],
    ['Qatar Airways', 'Qatar Airways'],
    ['Etihad Airways', 'Etihad Airways'],
    ['Turkish Airlines', 'Turkish Airlines'],
    ['Lufthansa', 'Lufthansa'],
    ['Air France', 'Air France'],
    ['British Airways', 'British Airways'],
    ['Iberia', 'Iberia (airline)'],
    ['KLM', 'KLM'],
    ['LATAM Airlines', 'LATAM Airlines'],
    ['Delta Air Lines', 'Delta Air Lines'],
    ['American Airlines', 'American Airlines'],
    ['Ryanair', 'Ryanair'],
    ['Gol Linhas Aéreas', 'Gol Linhas Aéreas Inteligentes'],
  ],
  automotive: [
    ['Mercedes-Benz', 'Mercedes-Benz'],
    ['Audi', 'Audi'],
    ['Volkswagen', 'Volkswagen'],
    ['BMW', 'BMW'],
    ['Toyota', 'Toyota'],
    ['Jeep', 'Jeep'],
    ['Chevrolet', 'Chevrolet'],
    ['Hyundai', 'Hyundai Motor Company'],
    ['Kia', 'Kia'],
    ['Ford', 'Ford Motor Company'],
    ['Nissan', 'Nissan'],
    ['Fiat', 'Fiat'],
    ['Renault', 'Renault'],
    ['BYD', 'BYD Auto'],
    ['Pirelli', 'Pirelli'],
  ],
  consumer_goods: [
    ['Coca-Cola', 'Coca-Cola'],
    ['Red Bull', 'Red Bull'],
    ['Heineken', 'Heineken'],
    ['Pepsi', 'Pepsi'],
    ['Budweiser', 'Budweiser'],
    ['Carlsberg', 'Carlsberg Group'],
    ['Amstel', 'Amstel Brewery'],
    ['Gatorade', 'Gatorade'],
    ['Monster Energy', 'Monster Energy'],
    ['Nestlé', 'Nestlé'],
    ['Nivea', 'Nivea'],
    ['Gillette', 'Gillette'],
    ['Unilever', 'Unilever'],
    ["Lay's", "Lay's"],
    ['Brahma', 'Brahma (beer)'],
    ['Guaraná Antarctica', 'Guaraná Antarctica'],
    ['Estrella Galicia', 'Estrella Galicia'],
    ['Mahou', 'Mahou-San Miguel Group'],
  ],
  energy: [
    ['Saudi Aramco', 'Saudi Aramco'],
    ['Shell', 'Shell plc'],
    ['TotalEnergies', 'TotalEnergies'],
    ['BP', 'BP'],
    ['Chevron', 'Chevron Corporation'],
    ['Petrobras', 'Petrobras'],
    ['Repsol', 'Repsol'],
    ['Eni', 'Eni'],
    ['Petronas', 'Petronas'],
    ['Iberdrola', 'Iberdrola'],
    ['Enel', 'Enel'],
    ['Raízen', 'Raízen'],
  ],
  finance: [
    ['Mastercard', 'Mastercard'],
    ['Visa', 'Visa Inc.'],
    ['Standard Chartered', 'Standard Chartered'],
    ['Allianz', 'Allianz'],
    ['Santander', 'Banco Santander'],
    ['Barclays', 'Barclays'],
    ['HSBC', 'HSBC'],
    ['BNP Paribas', 'BNP Paribas'],
    ['BBVA', 'Banco Bilbao Vizcaya Argentaria'],
    ['American Express', 'American Express'],
    ['PayPal', 'PayPal'],
    ['UniCredit', 'UniCredit'],
    ['Itaú', 'Itaú Unibanco'],
    ['Banco do Brasil', 'Banco do Brasil'],
    ['Bradesco', 'Banco Bradesco'],
    ['Caixa', 'Caixa Econômica Federal'],
    ['Nubank', 'Nubank'],
    ['Betano', 'Kaizen Gaming'],
    ['Bet365', 'Bet365'],
    ['eToro', 'eToro'],
  ],
  retail: [
    ['Amazon', 'Amazon (company)'],
    ['Walmart', 'Walmart'],
    ['IKEA', 'IKEA'],
    ['Carrefour', 'Carrefour'],
    ['Zara', 'Zara (retailer)'],
    ['Lidl', 'Lidl'],
    ['Decathlon', 'Decathlon (retailer)'],
    ['Mercado Libre', 'Mercado Libre'],
    ['Shopee', 'Shopee'],
    ['Aldi', 'Aldi'],
    ['Magazine Luiza', 'Magazine Luiza'],
  ],
  sportswear: [
    ['Nike', 'Nike, Inc.'],
    ['Adidas', 'Adidas'],
    ['Puma', 'Puma (brand)'],
    ['New Balance', 'New Balance'],
    ['Under Armour', 'Under Armour'],
    ['Umbro', 'Umbro'],
    ['Kappa', 'Kappa (brand)'],
    ['Macron', 'Macron (sportswear)'],
    ['Hummel', 'Hummel International'],
    ['Mizuno', 'Mizuno'],
    ['Castore', 'Castore'],
    ['Joma', 'Joma'],
    ['Lotto', 'Lotto Sport Italia'],
    ['Diadora', 'Diadora'],
    ['Erreà', 'Erreà'],
    ['Le Coq Sportif', 'Le Coq Sportif'],
    ['Jako', 'Jako'],
    ['Kelme', 'Kelme (company)'],
    ['Penalty', 'Penalty (brand)'],
    ['Topper', 'Topper (sports)'],
  ],
  technology: [
    ['Apple', 'Apple Inc.'],
    ['Google', 'Google'],
    ['Microsoft', 'Microsoft'],
    ['Samsung', 'Samsung'],
    ['Sony', 'Sony'],
    ['Spotify', 'Spotify'],
    ['HP', 'HP Inc.'],
    ['Oracle', 'Oracle Corporation'],
    ['Intel', 'Intel'],
    ['Qualcomm', 'Qualcomm'],
    ['Cisco', 'Cisco'],
    ['SAP', 'SAP'],
    ['Lenovo', 'Lenovo'],
    ['Dell', 'Dell'],
    ['PlayStation', 'PlayStation'],
    ['EA Sports', 'EA Sports'],
    ['Konami', 'Konami'],
    ['Deutsche Telekom', 'Deutsche Telekom'],
    ['Vodafone', 'Vodafone'],
    ['Claro', 'Claro (company)'],
    ['Vivo', 'Vivo (telecommunications company)'],
  ],
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(text);
}

function extractLogo(wikitext) {
  if (!wikitext) return null;
  const m = wikitext.match(/\|\s*(?:logo|image|logotipo|imagem)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  return fm ? fm[1].trim() : null;
}

async function run() {
  const sponsors = JSON.parse(fs.readFileSync(`${DATA}/all_sponsors.json`, 'utf8').replace(/^\uFEFF/, ''));
  const counters = {};
  const mapped = [];

  for (const s of sponsors) {
    const ind = s.industry;
    const idx = counters[ind] || 0;
    counters[ind] = idx + 1;
    const b = BRANDS[ind]?.[idx];
    if (!b) throw new Error(`Missing brand for ${ind}[${idx}]`);
    mapped.push({
      id: s.id,
      fictional_name: s.name,
      real_name: b[0],
      wiki_title: b[1],
      industry: ind,
      reputation: s.reputation,
    });
  }

  console.log(`Mapped ${mapped.length} / ${sponsors.length} sponsors. Fetching logos from en.wikipedia...`);

  const logoUrls = new Map();
  const batchSize = 35;
  for (let i = 0; i < mapped.length; i += batchSize) {
    const batch = mapped.slice(i, i + batchSize);
    const titles = batch.map(x => x.wiki_title);
    const data = await fetchJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(titles.join('|'))}`);
    const norm = new Map((data.query?.normalized || []).map(x => [x.from, x.to]));
    const redir = new Map((data.query?.redirects || []).map(x => [x.from, x.to]));
    const pages = new Map(Object.values(data.query?.pages || {}).map(p => [p.title, p]));

    const fileMap = new Map();
    for (const item of batch) {
      let t = norm.get(item.wiki_title) || item.wiki_title;
      t = redir.get(t) || t;
      const fname = extractLogo(pages.get(t)?.revisions?.[0]?.slots?.main?.['*']);
      if (fname) {
        const key = 'File:' + fname;
        if (!fileMap.has(key)) fileMap.set(key, []);
        fileMap.get(key).push(item.id);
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
    await new Promise(r => setTimeout(r, 600));
  }

  console.log(`Resolved sponsor logo URLs: ${logoUrls.size} / ${mapped.length}`);

  let ok = 0, failed = 0;
  for (const item of mapped) {
    const url = logoUrls.get(item.id);
    if (!url) continue;
    const outPath = `${OUT_DIR}/${item.id}.webp`;
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) { ok++; continue; }
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const ct = res.headers.get('content-type') || '';
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/${item.id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '82', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      else failed++;
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 100));
  }

  let totalBytes = 0;
  const files = fs.readdirSync(OUT_DIR);
  for (const f of files) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`\nDone! Sponsor logos WebP: ${files.length} / ${mapped.length} (failed: ${failed})`);
  console.log(`Total size: ${(totalBytes / 1024).toFixed(1)} KB (avg ${(totalBytes / Math.max(files.length, 1) / 1024).toFixed(1)} KB/logo)`);

  fs.writeFileSync(`${DATA}/ultimate_sponsors.json`, JSON.stringify(mapped, null, 2));
}

run().catch(console.error);
