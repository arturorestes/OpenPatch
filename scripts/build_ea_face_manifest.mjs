import fs from 'fs';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const EXT = `${DATA}/ext`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function parseCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function tokens(s) {
  return norm(s).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
}

const COUNTRY_ALIASES = {
  'united states': 'usa', 'united states of america': 'usa',
  'korea republic': 'south korea', 'republic of korea': 'south korea',
  'ivory coast': "cote d'ivoire", "cote d'ivoire": "cote d'ivoire",
  'czech republic': 'czechia', 'republic of ireland': 'ireland',
  'bosnia and herzegovina': 'bosnia-herzegovina', 'bosnia & herzegovina': 'bosnia-herzegovina',
  'china pr': 'china', 'turkiye': 'turkey', 'türkiye': 'turkey',
  'cape verde islands': 'cape verde', 'cabo verde': 'cape verde',
  'dr congo': 'dr congo', 'congo dr': 'dr congo',
};
function normNat(c) {
  const s = norm(c);
  return COUNTRY_ALIASES[s] || s;
}

function nameOverlapScore(fsName, eaShort, eaLong) {
  const ft = tokens(fsName);
  const lt = tokens(eaLong);
  const st = tokens(eaShort);
  if (!ft.length) return 0;
  let sc = 0;
  // Exact match
  if (norm(fsName) === norm(eaLong) || norm(fsName) === norm(eaShort)) sc += 10;
  // Last token match
  const fLast = ft[ft.length - 1];
  const lLast = lt[lt.length - 1] || '';
  const sLast = st[st.length - 1] || '';
  if (fLast && (lt.includes(fLast) || st.includes(fLast))) sc += 5;
  // First token match
  const fFirst = ft[0];
  if (fFirst && fFirst.length >= 2 && (lt.includes(fFirst) || st.includes(fFirst))) sc += 4;
  // Initial match fallback
  if (sc === 0 && fFirst && lt[0] && fFirst[0] === lt[0][0] && fLast && lLast && fLast[0] === lLast[0]) sc += 3;
  return sc;
}

async function run() {
  const dbPlayers = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    SELECT p.id, p.display_name, p.birth_date, p.nation_id, n.name AS nation_name, p.club_id, p.current_ability, p.height_cm, p.s_id
    FROM players p
    LEFT JOIN nations n ON n.id = p.nation_id
    ORDER BY p.current_ability DESC;
  `], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

  // 1) Index eafc26_players.csv by DOB
  const eaByDob = new Map();
  const rl1 = readline.createInterface({ input: fs.createReadStream(`${EXT}/eafc26_players.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h1 = null, cId, cShort, cLong, cDob, cNat, cH;
  let eaCount = 0;
  for await (const line of rl1) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h1) {
      h1 = cols;
      cId = h1.indexOf('player_id');
      cShort = h1.indexOf('short_name');
      cLong = h1.indexOf('long_name');
      cDob = h1.indexOf('dob');
      cNat = h1.indexOf('nationality_name');
      cH = h1.indexOf('height_cm');
      continue;
    }
    const dob = (cols[cDob] || '').slice(0, 10);
    const id = (cols[cId] || '').trim();
    if (!dob || !id) continue;
    eaCount++;
    if (!eaByDob.has(dob)) eaByDob.set(dob, []);
    eaByDob.get(dob).push({
      id,
      short: cols[cShort] || '',
      long: cols[cLong] || '',
      nat: normNat(cols[cNat] || ''),
      h: Number(cols[cH]) || 0
    });
  }
  console.log(`Loaded EA FC 26 CSV: ${eaCount} players across ${eaByDob.size} DOBs`);

  // 2) Also load REEP key_sofifa by key_sofascore as bonus fallback
  const sofifaBySofa = new Map();
  const rl2 = readline.createInterface({ input: fs.createReadStream(`${EXT}/reep_people.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h2 = null, rSf, rSo;
  for await (const line of rl2) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h2) { h2 = cols; rSf = h2.indexOf('key_sofifa'); rSo = h2.indexOf('key_sofascore'); continue; }
    if (cols[rSf] && cols[rSo]) sofifaBySofa.set(cols[rSo].trim(), cols[rSf].trim());
  }

  const targets = [];
  const usedEaIds = new Set();

  for (const p of dbPlayers) {
    let eaId = null;

    if (p.birth_date && eaByDob.has(p.birth_date)) {
      const pNat = normNat(p.nation_name);
      const cands = eaByDob.get(p.birth_date);
      let best = null, bestSc = 0;
      for (const c of cands) {
        if (usedEaIds.has(c.id)) continue;
        let sc = nameOverlapScore(p.display_name, c.short, c.long);
        if (c.nat === pNat) sc += 4;
        if (p.height_cm && c.h && Math.abs(p.height_cm - c.h) <= 2) sc += 2;
        if (sc > bestSc) { bestSc = sc; best = c; }
      }
      if (best && bestSc >= 7) {
        eaId = best.id;
      }
    }

    if (!eaId && p.s_id && sofifaBySofa.has(String(p.s_id))) {
      const cand = sofifaBySofa.get(String(p.s_id));
      if (!usedEaIds.has(cand)) eaId = cand;
    }

    if (eaId) {
      usedEaIds.add(eaId);
      targets.push({
        id: p.id,
        real_name: p.display_name,
        ca: p.current_ability || 0,
        ea_id: eaId,
        url: `https://ratings-images-prod.pulse.ea.com/FC25/full/player-portraits/p${eaId}.png`
      });
    }
  }

  console.log(`\n=== EA FC STUDIO TRANSPARENT PNG TARGETS ===`);
  console.log(`Total matched: ${targets.length}`);
  console.log(`  CA >= 75: ${targets.filter(x => x.ca >= 75).length}`);
  console.log(`  CA >= 70: ${targets.filter(x => x.ca >= 70).length}`);
  console.log(`  CA >= 65: ${targets.filter(x => x.ca >= 65).length}`);
  console.log(`  CA >= 60: ${targets.filter(x => x.ca >= 60).length}`);
  console.log(`Sample top 5:`);
  for (const x of targets.slice(0, 5)) console.log(`  ${x.real_name} (CA ${Math.round(x.ca)}) -> p${x.ea_id}.png`);

  fs.writeFileSync(`${DATA}/ea_face_targets.json`, JSON.stringify(targets, null, 2));
}

run().catch(console.error);
