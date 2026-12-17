import fs from 'fs';
import readline from 'readline';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;

function parseCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function streamCSV(filePath, onRow) {
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity
  });
  let header = null;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!header) { header = cols; continue; }
    onRow(cols, header);
  }
}

function stripAccents(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function cleanName(s) {
  return (s || '').replace(/\s*\(\d+\)\s*$/, '').replace(/^"+|"+$/g, '').trim();
}
function tokens(s) {
  return stripAccents(s).replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(w => w.length >= 3);
}
function prefixOverlap(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  let score = 0;
  for (const wa of ta) {
    for (const wb of tb) {
      if (wa === wb) { score += 4; break; }
      if (wa.length >= 4 && wb.length >= 4 && (wa.startsWith(wb.slice(0, 4)) || wb.startsWith(wa.slice(0, 4)))) {
        score += 2; break;
      }
    }
  }
  return score;
}

const COUNTRY_ALIASES = {
  'united states': 'usa', 'united states of america': 'usa',
  'south korea': 'korea, south', 'korea republic': 'korea, south', 'republic of korea': 'korea, south',
  'ivory coast': "cote d'ivoire", "cote d'ivoire": "cote d'ivoire",
  'czech republic': 'czechia', 'czechia': 'czechia',
  'republic of ireland': 'ireland', 'ireland': 'ireland',
  'bosnia and herzegovina': 'bosnia-herzegovina', 'bosnia & herzegovina': 'bosnia-herzegovina',
  'democratic republic of the congo': 'dr congo', 'dr congo': 'dr congo',
  'cabo verde': 'cape verde', 'cape verde': 'cape verde',
  'turkey': 'turkiye', 'türkiye': 'turkiye',
  'china pr': 'china', "people's republic of china": 'china', 'china': 'china',
  'england': 'england', 'scotland': 'scotland', 'wales': 'wales', 'northern ireland': 'northern ireland',
  'united kingdom': 'uk',
};
function normCountry(c) {
  const s = stripAccents(c).trim();
  return COUNTRY_ALIASES[s] || s;
}

async function run() {
  const matchedClubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const unmatchedClubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_unmatched_clubs.json`, 'utf8'));
  const matchedClubNames = new Set(matchedClubs.map(c => `${normCountry(c.nation_name)}|${stripAccents(c.real_name)}`));

  // Load REEP teams by country
  const reepByCountry = new Map();
  await streamCSV(`${EXT}/reep_teams.csv`, (cols) => {
    const qid = cols[1];
    const name = cleanName(cols[2]);
    const country = cols[3];
    const founded = (cols[4] || '').slice(0, 4);
    const stadium = cleanName(cols[5]);
    const tm = cols[6];
    const sofa = cols[12];
    if (!name || !country) return;
    // Skip women's / U19 / U21 / U23 unless needed
    if (/\b(women|feminino|femenino|femminile|féminine|frauen|u17|u18|u19|u20|u21|u23|sub-17|sub-19|sub-20|sub-23|youth|juniores)\b/i.test(name)) return;
    const nc = normCountry(country);
    if (!reepByCountry.has(nc)) reepByCountry.set(nc, []);
    reepByCountry.get(nc).push({ qid, name, country, founded, stadium, tm, sofa });
  });

  // Also load team_details.csv (Transfermarkt) by country
  const tmByCountry = new Map();
  await streamCSV(`${EXT}/team_details.csv`, (cols) => {
    const [tmId, slug, name, logoUrl, country] = cols;
    const clean = cleanName(name);
    if (!clean || !country) return;
    if (/\b(u17|u18|u19|u20|u21|u23|under|youth|women|sub-)\b/i.test(clean)) return;
    const nc = normCountry(country);
    if (!tmByCountry.has(nc)) tmByCountry.set(nc, []);
    if (!tmByCountry.get(nc).some(x => x.tmId === tmId)) {
      tmByCountry.get(nc).push({ tmId, name: clean, logoUrl, country });
    }
  });

  // Well-known high-rep manual overrides for clubs with opaque fictional names
  const MANUAL = {
    'ldu-ec': { name: 'LDU Quito', stadium: 'Estadio Rodrigo Paz Delgado', qid: 'Q249633', tm: '9855' },
    'jourem-aso-nl': { name: 'Jong Ajax', stadium: 'Sportpark De Toekomst', qid: 'Q14623364', tm: '8817' },
    'jourem-psv-nl': { name: 'Jong PSV', stadium: 'De Herdgang', qid: 'Q14623371', tm: '14732' },
    'alcochete-nacional-pt': { name: 'Sporting CP B', stadium: 'Estádio Aurélio Pereira', qid: 'Q2300752', tm: '3064' },
    'pretoria-solar-za': { name: 'Mamelodi Sundowns', stadium: 'Loftus Versfeld Stadium', qid: 'Q629088', tm: '6356' },
    'the-sorriso-bo': { name: 'The Strongest', stadium: 'Estadio Hernando Siles', qid: 'Q128020', tm: '5570' },
    'club-aurenas-ronda-bo': { name: 'Always Ready', stadium: 'Estadio Municipal de El Alto', qid: 'Q2840688', tm: '21520' },
    'club-independiente-bo': { name: 'Independiente Petrolero', stadium: 'Estadio Olímpico Patria', qid: 'Q3150027', tm: '21527' },
    'cielito-fc-ve': { name: 'Carabobo FC', stadium: 'Estadio Misael Delgado', qid: 'Q1035340', tm: '15435' },
    'deportivo-la-granada-ve': { name: 'Deportivo La Guaira', stadium: 'Estadio Olímpico de la UCV', qid: 'Q16838231', tm: '25372' },
  };

  let newlyMatched = 0;
  const stillUnmatched = [];

  for (const c of unmatchedClubs) {
    if (MANUAL[c.id]) {
      const m = MANUAL[c.id];
      matchedClubs.push({
        club_id: c.id, nation_id: c.nation_id, nation_name: c.nation_name,
        stadium_id: c.stadium_id, fictional_name: c.name,
        real_name: m.name, real_stadium: m.stadium,
        wikidata_qid: m.qid, tm_club_id: m.tm,
        logo_url: `https://tmssl.akamaized.net/images/wappen/head/${m.tm}.png`,
        source: 'manual'
      });
      newlyMatched++;
      continue;
    }

    const nc = normCountry(c.nation_name);
    let cands = reepByCountry.get(nc) || [];
    if (['england', 'scotland', 'wales', 'northern ireland'].includes(nc)) {
      cands = [...cands, ...(reepByCountry.get('uk') || [])];
    }

    let best = null, bestSc = 0, secondSc = 0;
    const fYear = c.founded ? String(c.founded) : '';
    const cityNorm = stripAccents(c.city_name || '');

    for (const r of cands) {
      // Skip already assigned clubs in same country
      if (matchedClubNames.has(`${nc}|${stripAccents(r.name)}`)) continue;

      let sc = 0;
      if (fYear && r.founded && fYear === r.founded) sc += 6;
      const nameOv = prefixOverlap(c.name, r.name);
      sc += nameOv;
      const idOv = prefixOverlap(c.id.replace(/-[a-z]{2}$/, '').replace(/-/g, ' '), r.name);
      sc += Math.min(idOv, 6);
      if (c.stadium_name && r.stadium) {
        sc += Math.min(prefixOverlap(c.stadium_name, r.stadium), 6);
      }
      if (cityNorm && cityNorm.length >= 4 && stripAccents(r.name).includes(cityNorm)) {
        sc += 3;
      }
      if (r.tm) sc += 1; // prefer clubs that exist on Transfermarkt (pro clubs)

      if (sc > bestSc) { secondSc = bestSc; bestSc = sc; best = r; }
      else if (sc > secondSc) secondSc = sc;
    }

    if (best && bestSc >= 8 && (bestSc - secondSc >= 1 || bestSc >= 12)) {
      matchedClubNames.add(`${nc}|${stripAccents(best.name)}`);
      matchedClubs.push({
        club_id: c.id, nation_id: c.nation_id, nation_name: c.nation_name,
        stadium_id: c.stadium_id, fictional_name: c.name,
        real_name: best.name, real_stadium: best.stadium || null,
        wikidata_qid: best.qid || null, tm_club_id: best.tm || null,
        logo_url: best.tm ? `https://tmssl.akamaized.net/images/wappen/head/${best.tm}.png` : null,
        source: 'reep_meta',
        score: bestSc
      });
      newlyMatched++;
    } else {
      stillUnmatched.push(c);
    }
  }

  console.log(`Clubs newly matched via REEP metadata: +${newlyMatched}`);
  console.log(`TOTAL CLUBS MATCHED: ${matchedClubs.length} / ${matchedClubs.length + stillUnmatched.length} (${((matchedClubs.length / (matchedClubs.length + stillUnmatched.length)) * 100).toFixed(1)}%)`);
  console.log(`  - with logo_url:     ${matchedClubs.filter(c => c.logo_url).length}`);
  console.log(`  - with wikidata_qid: ${matchedClubs.filter(c => c.wikidata_qid).length}`);
  console.log(`Sample 15 newly matched clubs:`);
  for (const x of matchedClubs.filter(c => c.source === 'reep_meta').slice(0, 15)) {
    console.log(`  [${x.nation_id}] ${x.fictional_name} (${x.club_id}) -> ${x.real_name} (sc=${x.score}, tm=${x.tm_club_id || '-'})`);
  }

  fs.writeFileSync(`${DATA}/ultimate_clubs.json`, JSON.stringify(matchedClubs, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_clubs.json`, JSON.stringify(stillUnmatched, null, 2));
}

run().catch(console.error);
