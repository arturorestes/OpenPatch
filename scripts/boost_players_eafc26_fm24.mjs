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
function getInitials(name) {
  const parts = norm(name).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['', ''];
  if (parts.length === 1) return [parts[0][0] || '', ''];
  return [parts[0][0] || '', parts[parts.length - 1][0] || ''];
}
function scoreInitials(fictional, real) {
  const [f1, f2] = getInitials(fictional);
  const [r1, r2] = getInitials(real);
  let sc = 0;
  if (f1 && r1 && f1 === r1) sc += 3;
  if (f2 && r2 && f2 === r2) sc += 3;
  const fw = fictional.trim().split(/\s+/).length;
  const rw = real.trim().split(/\s+/).length;
  if (fw === 1 && rw === 1 && f1 === r1) sc += 3;
  return sc;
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

function cleanEaDisplayName(shortName, longName) {
  // Prefer natural readable name (e.g. "Jude Bellingham" instead of "J. Bellingham" or 4-word full legal name)
  const sParts = (shortName || '').trim().split(/\s+/);
  const lParts = (longName || '').trim().split(/\s+/);
  if (shortName && !/^[A-ZÀ-Ý]\./.test(shortName) && shortName.length >= 3) return shortName.trim();
  if (lParts.length <= 2) return longName.trim();
  // Take first name + last surname from shortName (or first + last of longName)
  const lastFromShort = sParts.slice(1).join(' ');
  if (lastFromShort && lParts[0]) return `${lParts[0]} ${lastFromShort}`.trim();
  return `${lParts[0]} ${lParts[lParts.length - 1]}`.trim();
}

async function run() {
  // Get all players in out/database.db (existing names set for 1-to-1 uniqueness + unrenamed list)
  const allDb = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
    ATTACH DATABASE '${DATA}/base.db' AS base;
    SELECT d.id, d.display_name, b.display_name AS base_name, d.birth_date, d.nation_id,
           n.name AS nation_name, d.club_id, c.name AS club_name, d.current_ability,
           d.height_cm, d.preferred_foot, d.f_id, d.s_id
    FROM main.players d
    JOIN base.players b ON b.id = d.id
    LEFT JOIN nations n ON n.id = d.nation_id
    LEFT JOIN clubs c ON c.id = d.club_id;
  `], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

  const usedNameDob = new Set();
  const unrenamed = [];
  for (const p of allDb) {
    if (p.display_name !== p.base_name) {
      usedNameDob.add(`${norm(p.display_name)}|${p.birth_date || ''}`);
    } else {
      unrenamed.push(p);
    }
  }
  console.log(`Unrenamed players to check: ${unrenamed.length} (existing renamed: ${allDb.length - unrenamed.length})`);

  // 1) Load FM24 CSV by exact UID + DOB
  const fm24ByUid = new Map();
  const fmLines = fs.readFileSync(`${EXT}/fm24_players.csv`, 'utf8').split(/\r?\n/);
  for (let i = 1; i < fmLines.length; i++) {
    if (!fmLines[i]) continue;
    const cols = parseCSVLine(fmLines[i]);
    const uid = (cols[1] || '').trim();
    const name = (cols[2] || '').trim();
    const dobRaw = (cols[4] || '').trim();
    const dm = dobRaw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const dob = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : '';
    if (uid && name && dob) fm24ByUid.set(uid, { name, dob });
  }

  // 2) Load EA FC 26 CSV by DOB
  const eaByDob = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(`${EXT}/eafc26_players.csv`, { encoding: 'utf8' }), crlfDelay: Infinity });
  let h = null, cId, cShort, cLong, cDob, cNat, cH, cFoot, cClub;
  for await (const line of rl) {
    if (!line) continue;
    const cols = parseCSVLine(line);
    if (!h) {
      h = cols;
      cId = h.indexOf('player_id');
      cShort = h.indexOf('short_name');
      cLong = h.indexOf('long_name');
      cDob = h.indexOf('dob');
      cNat = h.indexOf('nationality_name');
      cH = h.indexOf('height_cm');
      cFoot = h.indexOf('preferred_foot');
      cClub = h.indexOf('club_name');
      continue;
    }
    const dob = (cols[cDob] || '').slice(0, 10);
    const id = (cols[cId] || '').trim();
    if (!dob || !id) continue;
    if (!eaByDob.has(dob)) eaByDob.set(dob, []);
    eaByDob.get(dob).push({
      ea_id: id,
      short: cols[cShort] || '',
      long: cols[cLong] || '',
      display: cleanEaDisplayName(cols[cShort], cols[cLong]),
      nat: normNat(cols[cNat] || ''),
      h: Number(cols[cH]) || 0,
      foot: (cols[cFoot] || '').toLowerCase(),
      club: norm(cols[cClub] || '')
    });
  }

  // Sort unrenamed by CA DESC so higher-ability real players win 1-to-1 slots first
  unrenamed.sort((a, b) => (b.current_ability || 0) - (a.current_ability || 0));

  const patch = [];
  const newEaFaceTargets = [];
  let fromFm24 = 0, fromEa26 = 0;

  for (const p of unrenamed) {
    let realName = null, source = null, eaId = null;

    // A) FM24 exact f_id + exact DOB
    if (p.f_id && fm24ByUid.has(String(p.f_id))) {
      const f = fm24ByUid.get(String(p.f_id));
      if (f.dob === p.birth_date) {
        const key = `${norm(f.name)}|${p.birth_date}`;
        if (!usedNameDob.has(key)) {
          realName = f.name;
          source = 'fm24_fid';
          fromFm24++;
        }
      }
    }

    // B) EA FC 26 exact DOB + nationality + strong initials (+ height/club/foot)
    if (!realName && p.birth_date && eaByDob.has(p.birth_date)) {
      const pNat = normNat(p.nation_name);
      const pClub = norm(p.club_name || '');
      const cands = eaByDob.get(p.birth_date).filter(c => c.nat === pNat);
      let best = null, bestSc = -99, secondSc = -99, bestInit = 0;

      for (const c of cands) {
        if (usedNameDob.has(`${norm(c.display)}|${p.birth_date}`)) continue;
        const initSc = Math.max(scoreInitials(p.base_name, c.display), scoreInitials(p.base_name, c.long));
        let sc = initSc;
        if (p.height_cm && c.h > 140) {
          const d = Math.abs(p.height_cm - c.h);
          if (d === 0) sc += 3;
          else if (d <= 2) sc += 2;
          else if (d >= 7) sc -= 4;
        }
        if (p.preferred_foot && c.foot) {
          if (c.foot === p.preferred_foot.toLowerCase()) sc += 1;
          else sc -= 1;
        }
        if (pClub && c.club && (pClub === c.club || pClub.includes(c.club) || c.club.includes(pClub))) {
          sc += 6;
        }
        if (sc > bestSc) { secondSc = bestSc; bestSc = sc; best = c; bestInit = initSc; }
        else if (sc > secondSc) secondSc = sc;
      }

      // Accept if same club + initials >= 3 + sc >= 10, OR both initials match (initSc >= 6) + height/foot ok (sc >= 8) + clear margin
      if (best && ((bestInit >= 6 && bestSc >= 8 && bestSc - secondSc >= 2) || (bestInit >= 3 && bestSc >= 11 && bestSc - secondSc >= 2))) {
        realName = best.display;
        source = 'eafc26_dob';
        eaId = best.ea_id;
        fromEa26++;
      }
    }

    if (realName) {
      usedNameDob.add(`${norm(realName)}|${p.birth_date || ''}`);
      patch.push({
        id: p.id,
        club_id: p.club_id,
        fictional_name: p.base_name,
        real_name: realName,
        birth_date: p.birth_date,
        source
      });
      if (eaId) {
        newEaFaceTargets.push({ id: p.id, real_name: realName, ea_id: eaId, ca: p.current_ability || 0 });
      }
    }
  }

  console.log(`\n=== PLAYER BOOST RESULTS ===`);
  console.log(`Added from FM24 exact f_id+DOB: +${fromFm24}`);
  console.log(`Added from EA FC 26 CSV:        +${fromEa26}`);
  console.log(`TOTAL NEW PLAYERS RENAMED:      +${patch.length} (with EA face ID: ${newEaFaceTargets.length})`);
  console.log('Sample 15:');
  for (const x of patch.slice(0, 15)) {
    console.log(`  [${x.source}] ${x.fictional_name} -> ${x.real_name} (${x.birth_date})`);
  }

  fs.mkdirSync(`${DATA}/v09_patches`, { recursive: true });
  fs.writeFileSync(`${DATA}/v09_patches/players_v09_patch.json`, JSON.stringify(patch, null, 2));
  fs.writeFileSync(`${DATA}/v09_patches/new_ea_faces.json`, JSON.stringify(newEaFaceTargets, null, 2));
}

run().catch(console.error);
