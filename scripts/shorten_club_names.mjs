import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;

const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const EXACT_SHORT = {
  'Instituto de Administração de Projetos Educacionais Futebol Clube': 'IAPE',
  'Club Social Cultural y Deportivo Gimnasia y Esgrima': 'Gimnasia de Chivilcoy',
  'Adap Galo Maringá Football Club': 'Galo Maringá',
  'Esporte Clube Corinthians de Bataguassu': 'Corinthians-MS',
  'Esporte Clube Cruzeiro (Arapiraca)': 'Cruzeiro-AL',
  'Esporte Clube Real de Brasília': 'Real Brasília',
  'Esporte Clube São José (RS)': 'São José-RS',
  'Esporte Clube São José': 'São José-PR',
  'Esporte Clube de Patos': 'Esporte de Patos',
  'América Futebol Clube (MG)': 'América-MG',
  'Gazin Porto Velho Esporte Clube': 'Porto Velho',
  'Manaus Compensão Esporte Clube': 'Manaus',
  'Esporte Clube Noroeste': 'Noroeste',
  'Esporte Clube Macapá': 'Macapá',
};

// Keep these untouched if already clean
const KEEP_PREFIX_RE = /^(Atlético |Real |Racing |Sporting |Sport Recife|Inter |AC |AS |SS |US |FC |SC |RB |TSG |VfB |VfL |1\. FC |1\. FSV |SV |OGC |RC |LOSC |AJ |SL |CD |GD |CS |UD |RCD |CA |CRB|CSA|ABC|PSV|AZ |PEC |NEC |NAC |RKC |Vitesse|Feyenoord|Ajax)/i;

function shortenName(raw, nationId) {
  let s = (raw || '').trim();
  if (EXACT_SHORT[s]) return EXACT_SHORT[s];

  // Remember trailing state tag like (MG), (SP), (RS), (BA), (SC), (PR), (CE), (RN), (PE), (GO)
  let stateTag = null;
  const stMatch = s.match(/\s*\(([A-Z]{2})\)\s*$/);
  if (stMatch) {
    stateTag = stMatch[1];
    s = s.replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();
  }

  // Strip formal prefixes (Portuguese, Spanish, English, French, Italian)
  const prefixPatterns = [
    /^Associação Atlética\s+/i,
    /^Associação Desportiva\s+/i,
    /^Associação Esportiva\s+/i,
    /^Associação Recreativa\s+/i,
    /^Associação Cultural e Esportiva\s+/i,
    /^Sociedade Esportiva e Recreativa\s+/i,
    /^Sociedade Esportiva\s+/i,
    /^Sociedade Recreativa\s+/i,
    /^Esporte Clube\s+/i,
    /^Futebol Clube\s+/i,
    /^Clube Esportivo\s+/i,
    /^Clube Recreativo e Atlético\s+/i,
    /^Clube Recreativo\s+/i,
    /^Clube Social e Esportivo\s+/i,
    /^Clube de Regatas\s+/i,
    /^Clube Atlético\s+/i,
    /^Grêmio Esportivo\s+/i,
    /^Grêmio Recreativo\s+/i,
    /^Grêmio Atlético\s+/i,
    /^Sport Club\s+/i,
    /^Club Social Cultural y Deportivo\s+/i,
    /^Club Social y Deportivo\s+/i,
    /^Club Atlético Social y Deportivo\s+/i,
    /^Club Deportivo y Cultural\s+/i,
    /^Club Deportivo\s+/i,
    /^Club Sportivo\s+/i,
    /^Club de Fútbol\s+/i,
    /^Club Atlético\s+/i,
    /^Corporación Deportiva\s+/i,
    /^Institución Atlética\s+/i,
    /^Centro Sportivo\s+/i,
    /^Centro Esportivo\s+/i,
  ];

  // Only strip "Clube Atlético " / "Club Atlético " if what remains is not a single generic word like "Mineiro" or "Nacional"
  for (const rx of prefixPatterns) {
    if (rx.test(s)) {
      const candidate = s.replace(rx, '').trim();
      const genericOnly = /^(Mineiro|Paranaense|Goianiense|Catarinense|Nacional|Tucumán|Madrid|Bilbao|de Madrid|de Minas)$/i.test(candidate);
      if (candidate.length >= 3 && !genericOnly) {
        s = candidate;
      }
      break;
    }
  }

  // Strip formal suffixes
  const suffixPatterns = [
    /\s+Futebol Clube$/i,
    /\s+Esporte Clube$/i,
    /\s+Sport Club$/i,
    /\s+Fútbol Club$/i,
    /\s+Football Club$/i,
    /\s+Soccer Club$/i,
    /\s+de Futebol e Regatas$/i,
    /\s+de Futebol$/i,
    /\s+de Fútbol$/i,
    /\s+Foot Ball Club$/i,
    /\s+Foot-Ball Club$/i,
    /\s+Athletic Club$/i,
    /\s+Sporting Club$/i,
    /\s+Clube de Futebol$/i,
    /\s+Clube Atlético$/i,
    /\s+Esporte e Cultura$/i,
    /\s+SAF$/i,
  ];

  for (const rx of suffixPatterns) {
    if (rx.test(s)) {
      const candidate = s.replace(rx, '').trim();
      if (candidate.length >= 3) s = candidate;
    }
  }

  // Clean dangling "de " / "do " if stripped weirdly
  s = s.replace(/\s+/g, ' ').trim();
  return { name: s, stateTag };
}

// First pass: collect already-clean names (phase1 / manual) to protect them from collisions
const usedKeys = new Set();
const protectedSet = new Set();
for (const c of clubs) {
  if (c.source === 'phase1' || c.source === 'manual') {
    const res = typeof shortenName(c.real_name, c.nation_id) === 'string'
      ? { name: shortenName(c.real_name, c.nation_id), stateTag: null }
      : shortenName(c.real_name, c.nation_id);
    if (res.name !== c.real_name && !usedKeys.has(`${c.nation_id}|${norm(res.name)}`)) {
      c.real_name = res.name;
    }
    usedKeys.add(`${c.nation_id}|${norm(c.real_name)}`);
    protectedSet.add(c.club_id);
  }
}

let changed = 0;
const samples = [];
for (const c of clubs) {
  if (protectedSet.has(c.club_id)) continue;
  const orig = c.real_name;
  const rawRes = shortenName(orig, c.nation_id);
  let next = typeof rawRes === 'string' ? rawRes : rawRes.name;
  const stateTag = typeof rawRes === 'string' ? null : rawRes.stateTag;

  if (!next || next.length < 3) next = orig;

  let key = `${c.nation_id}|${norm(next)}`;
  if (usedKeys.has(key)) {
    // Try disambiguating with stateTag (e.g. América-SE, Fluminense-PI)
    if (stateTag && !usedKeys.has(`${c.nation_id}|${norm(next + '-' + stateTag)}`)) {
      next = `${next}-${stateTag}`;
      key = `${c.nation_id}|${norm(next)}`;
    } else if (c.club_id.endsWith('-br') && !usedKeys.has(`${c.nation_id}|${norm(orig)}`)) {
      // Keep original if collision cannot be disambiguated cleanly
      next = orig;
      key = `${c.nation_id}|${norm(next)}`;
    } else {
      next = orig;
      key = `${c.nation_id}|${norm(next)}`;
    }
  }

  usedKeys.add(key);
  if (next !== orig) {
    c.real_name = next;
    changed++;
    if (samples.length < 30) samples.push(`  [${c.nation_id}] ${orig} -> ${next}`);
  }
}

console.log(`Shortened ${changed} verbose club names!`);
console.log('Sample 30 changes:');
for (const s of samples) console.log(s);

fs.writeFileSync(`${DATA}/ultimate_clubs.json`, JSON.stringify(clubs, null, 2));
