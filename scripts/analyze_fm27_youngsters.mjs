import fs from 'fs';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const FM27_PL = `${ROOT}/data/ext/fm27/jogadores.csv`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function q(sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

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

async function main() {
  // 1. Inspect 2 real youngsters in our DB to see exact column values, positions, and CA/attribute distribution
  const sampleYoung = q("SELECT * FROM players WHERE birth_date >= '2007-01-01' AND club_id IS NOT NULL ORDER BY current_ability DESC LIMIT 2;");
  console.log('=== SAMPLE NATIVE FOOTSIM YOUNGSTER ===');
  console.log(JSON.stringify(sampleYoung[0], null, 2));

  // Also check all valid primary_position_id values and preferred_foot values
  console.log('Valid positions:', q('SELECT primary_position_id, COUNT(*) c FROM players GROUP BY primary_position_id;').map(x => `${x.primary_position_id}:${x.c}`).join(', '));
  console.log('Valid preferred_foot:', q('SELECT preferred_foot, COUNT(*) c FROM players GROUP BY preferred_foot;').map(x => `${x.preferred_foot}:${x.c}`).join(', '));
  console.log('Valid squad_role:', q('SELECT squad_role, COUNT(*) c FROM players GROUP BY squad_role;').map(x => `${x.squad_role}:${x.c}`).join(', '));

  // 2. Calibrate FM27 CA -> FootSim current_ability using existing matched players!
  const ourClubs = q('SELECT id, name, nation_id, f_id, reputation FROM clubs WHERE f_id IS NOT NULL;');
  const clubByFid = new Map(ourClubs.map(c => [String(c.f_id), c]));
  const ourPlayers = q('SELECT id, display_name, birth_date, f_id, current_ability, projection_peak, reputation FROM players;');
  const existingFids = new Set(ourPlayers.filter(p => p.f_id).map(p => String(p.f_id)));
  const existingNameDob = new Set(ourPlayers.map(p => `${norm(p.display_name)}|${p.birth_date}`));
  const ourByFid = new Map(ourPlayers.filter(p => p.f_id).map(p => [String(p.f_id), p]));

  const nationMap = new Map(q('SELECT id, name FROM nations;').map(n => [norm(n.name), n.id]));

  let missingAll2006 = 0, missingPa115 = 0, missingPa125 = 0, missingNeg = 0, missingBr2006 = 0;
  const paSamples = new Set();
  const calPairs = [];
  const topMissing = [];

  const rl = readline.createInterface({ input: fs.createReadStream(FM27_PL, 'utf8'), crlfDelay: Infinity });
  let hdr = null, iUid, iNome, iComum, iDob, iNat, iClubUid, iCa, iPa;

  for await (const rawLine of rl) {
    if (!rawLine) continue;
    if (!hdr) {
      hdr = parseCSVLine(rawLine.replace(/^\uFEFF/, ''));
      iUid = hdr.indexOf('uid');
      iNome = hdr.indexOf('nome');
      iComum = hdr.indexOf('nome_comum');
      iDob = hdr.indexOf('nascimento');
      iNat = hdr.indexOf('nacao');
      iClubUid = hdr.indexOf('clube_uid');
      iCa = hdr.indexOf('capacidade_atual');
      iPa = hdr.indexOf('potencial');
      continue;
    }
    const cols = parseCSVLine(rawLine);
    const uid = cols[iUid];
    const ca = parseInt(cols[iCa] || '0', 10);
    const pa = parseInt(cols[iPa] || '0', 10);

    // Calibration sample for existing matched players
    if (ourByFid.has(uid) && ca > 50 && calPairs.length < 500) {
      const op = ourByFid.get(uid);
      calPairs.push({ fmCa: ca, fsCa: op.current_ability, fmPa: pa, fsPeak: op.projection_peak });
    }

    const dob = (cols[iDob] || '').slice(0, 10);
    if (!dob || dob < '2006-01-01') continue;
    const club = clubByFid.get(cols[iClubUid]);
    if (!club) continue;
    if (existingFids.has(uid)) continue;
    const nm = (cols[iComum] || cols[iNome] || '').trim();
    if (!nm || existingNameDob.has(`${norm(nm)}|${dob}`)) continue;

    missingAll2006++;
    if (pa < 0) { missingNeg++; paSamples.add(pa); }
    const effPa = pa < 0 ? (pa <= -9 ? 170 : pa === -8 ? 150 : pa === -7 ? 130 : pa === -6 ? 110 : 95) : pa;
    if (effPa >= 115 || ca >= 85) missingPa115++;
    if (effPa >= 125 || ca >= 95) missingPa125++;
    if (club.nation_id === 'br' && (effPa >= 105 || ca >= 75)) missingBr2006++;

    if (effPa >= 125 || ca >= 95) {
      topMissing.push({ uid, nm, dob, club: club.name, nat: club.nation_id, ca, pa, effPa });
    }
  }

  console.log('\n=== FM27 MISSING YOUNGSTERS (born >= 2006, in FootSim clubs) ===');
  console.log(`Total missing (all):                ${missingAll2006.toLocaleString()}`);
  console.log(`Negative PA (wonderkids):           ${missingNeg} (values: ${[...paSamples].sort((a,b)=>a-b).join(', ')})`);
  console.log(`High-potential (effPA>=115/CA>=85): ${missingPa115.toLocaleString()}`);
  console.log(`Elite prospects (effPA>=125/CA>=95):${missingPa125.toLocaleString()}`);
  console.log(`Brazil prospects (effPA>=105/CA>=75):${missingBr2006.toLocaleString()}`);

  topMissing.sort((a, b) => (b.effPa + b.ca) - (a.effPa + a.ca));
  console.log('\nTop 20 Missing FM27 Youngsters:');
  for (const x of topMissing.slice(0, 20)) {
    console.log(`  [${x.nat}] ${x.nm.padEnd(26)} (${x.dob}) | ${x.club.padEnd(22)} | FM CA=${x.ca} PA=${x.pa}`);
  }

  // Calibration ratio
  const ratios = calPairs.map(x => x.fsCa / x.fmCa);
  const avgRatio = ratios.reduce((a, b) => a + b, 0) / Math.max(ratios.length, 1);
  console.log(`\nCalibration (n=${calPairs.length}): avg FootSim_CA / FM_CA = ${avgRatio.toFixed(3)}`);
  for (const x of calPairs.slice(0, 6)) {
    console.log(`  FM CA=${x.fmCa} PA=${x.fmPa} -> FS CA=${x.fsCa.toFixed(1)} Peak=${x.fsPeak?.toFixed(1)}`);
  }
}

main().catch(console.error);
