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

function getInitials(name) {
  const parts = stripAccents(name).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['', ''];
  if (parts.length === 1) return [parts[0][0] || '', ''];
  return [parts[0][0] || '', parts[parts.length - 1][0] || ''];
}

function scoreName(fictional, real) {
  const [f1, f2] = getInitials(fictional);
  const [r1, r2] = getInitials(real);
  let score = 0;
  if (f1 && r1 && f1 === r1) score += 3;
  if (f2 && r2 && f2 === r2) score += 3;
  const fWords = fictional.trim().split(/\s+/).length;
  const rWords = real.trim().split(/\s+/).length;
  if (fWords === 1 && rWords === 1 && f1 === r1) score += 3;
  else if (fWords === 1 && f1 && r1 && f1 === r1) score += 1;
  return score;
}

const MONTHS = {
  january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
  july: '07', august: '08', september: '09', october: '10', november: '11', december: '12'
};
function parseFmDate(s) {
  // e.g. "24 June, 1987"
  const m = (s || '').match(/(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (!m) return '';
  const mo = MONTHS[m[2].toLowerCase()];
  if (!mo) return '';
  return `${m[3]}-${mo}-${m[1].padStart(2, '0')}`;
}

const COUNTRY_ALIASES = {
  'united states': 'usa', 'united states of america': 'usa',
  'south korea': 'korea, south', 'korea republic': 'korea, south', 'republic of korea': 'korea, south',
  'north korea': 'korea, north',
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
function countryMatches(extCountry, fsNation) {
  if (!extCountry || !fsNation) return false;
  const f = normCountry(fsNation);
  const parts = extCountry.split(/[\/,;]/).map(normCountry);
  if (parts.includes(f)) return true;
  if (['england', 'scotland', 'wales', 'northern ireland'].includes(f) && parts.includes('uk')) return true;
  return normCountry(extCountry).includes(f);
}

function normClubKey(name) {
  return stripAccents(name)
    .replace(/\b(fc|cf|sc|ac|cd|ca|rc|rcd|sd|ud|as|ss|us|sv|vfb|vfl|tsg|fsv|rb|fk|sk|bk|if|ik|nk|gnk|hnk|ogc|osc|aj|es|gd|cs|cr|ec|se|aa|ad|grêmio|clube|club|atletico|atlético|deportivo|real|sporting|racing|esporte|futebol|futbol|football|calcio|association|united|city)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function run() {
  console.log('1. Loading FootSim base exports...');
  const fsClubs = JSON.parse(fs.readFileSync(`${DATA}/all_clubs.json`, 'utf8').replace(/^\uFEFF/, ''));
  const fsPlayers = JSON.parse(fs.readFileSync(`${DATA}/all_players.json`, 'utf8').replace(/^\uFEFF/, ''));
  const fsManagers = JSON.parse(fs.readFileSync(`${DATA}/all_managers.json`, 'utf8').replace(/^\uFEFF/, ''));

  const phase1Clubs = JSON.parse(fs.readFileSync(`${DATA}/phase1_clubs_map.json`, 'utf8'));
  const phase1ById = new Map(phase1Clubs.map(c => [c.club_id, c]));

  const prevGlobalClubs = JSON.parse(fs.readFileSync(`${DATA}/global_clubs_map.json`, 'utf8'));
  const prevClubById = new Map(prevGlobalClubs.map(c => [c.club_id, c]));

  const prevGlobalPlayers = JSON.parse(fs.readFileSync(`${DATA}/global_players_map.json`, 'utf8'));
  const prevPlayerById = new Map(prevGlobalPlayers.map(p => [p.id, p]));

  const wdPass1Mgrs = JSON.parse(fs.readFileSync(`${DATA}/pass1_matched_managers.json`, 'utf8'));
  const wdMgrById = new Map(wdPass1Mgrs.map(m => [m.id, m]));

  // Needed DOB sets for fast indexing
  const neededPlayerDobs = new Set(fsPlayers.map(p => p.birth_date).filter(Boolean));
  const neededMgrDobs = new Set(fsManagers.map(m => m.birth_date).filter(Boolean));
  const neededAllDobs = new Set([...neededPlayerDobs, ...neededMgrDobs]);

  // === 2. Load FM clubs & FM players ===
  console.log('2. Loading fm_clubs.csv & fm_players.csv...');
  const fmClubByInternalId = new Map();
  const fmClubByFmUid = new Map();
  await streamCSV(`${EXT}/fm_clubs.csv`, (cols) => {
    const [cid, cname, lid, nid, fmUid] = cols;
    const obj = { cid, club_name: cleanName(cname), fmUid };
    fmClubByInternalId.set(cid, obj);
    if (fmUid && fmUid !== '0') fmClubByFmUid.set(fmUid, obj);
  });

  const fmPlayerByFid = new Map();
  const fmPlayersByDob = new Map();
  await streamCSV(`${EXT}/fm_players.csv`, (cols) => {
    const [pid, pname, bdate, nid, cid, foot, lf, rf, height] = cols;
    const dob = parseFmDate(bdate);
    const obj = { pid, name: cleanName(pname), dob, cid, height: Number(height) || 0, foot: (foot || '').toLowerCase() };
    fmPlayerByFid.set(pid, obj);
    if (dob && neededPlayerDobs.has(dob)) {
      if (!fmPlayersByDob.has(dob)) fmPlayersByDob.set(dob, []);
      fmPlayersByDob.get(dob).push(obj);
    }
  });
  console.log(`   FM clubs: ${fmClubByInternalId.size} (with FM UID: ${fmClubByFmUid.size}), FM players: ${fmPlayerByFid.size}`);

  // === 3. Load REEP teams ===
  console.log('3. Loading reep_teams.csv...');
  const reepTeamBySofa = new Map();
  const reepTeamByTm = new Map();
  const reepTeamByQid = new Map();
  const reepTeamsByCountry = new Map();
  let reepTeamCount = 0;
  await streamCSV(`${EXT}/reep_teams.csv`, (cols, h) => {
    reepTeamCount++;
    const qid = cols[1];
    const name = cleanName(cols[2]);
    const country = cols[3];
    const founded = cols[4];
    const stadium = cleanName(cols[5]);
    const tm = cols[6];
    const sofa = cols[12];
    const obj = { qid, name, country, founded, stadium, tm, sofa };
    if (sofa) reepTeamBySofa.set(sofa, obj);
    if (tm) reepTeamByTm.set(tm, obj);
    if (qid) reepTeamByQid.set(qid, obj);
    if (country) {
      const nc = normCountry(country);
      if (!reepTeamsByCountry.has(nc)) reepTeamsByCountry.set(nc, []);
      reepTeamsByCountry.get(nc).push(obj);
    }
  });
  console.log(`   REEP teams: ${reepTeamCount} (sofa: ${reepTeamBySofa.size}, tm: ${reepTeamByTm.size})`);

  // === 4. Load REEP people (streamed, indexed by key_sofascore & needed DOBs) ===
  console.log('4. Streaming reep_people.csv (65 MB)...');
  const reepPersonBySofa = new Map();
  const reepPeopleByDob = new Map();
  let reepPeopleCount = 0;
  await streamCSV(`${EXT}/reep_people.csv`, (cols) => {
    reepPeopleCount++;
    const qid = cols[1];
    const type = cols[2];
    const name = cleanName(cols[3]);
    const dob = (cols[5] || '').slice(0, 10);
    const nat = cols[6];
    const pos = cols[7];
    const height = Number(cols[9]) || 0;
    const tm = cols[10];
    const sofa = cols[14];
    if (!name) return;
    const obj = { qid, type, name, dob, nat, height, tm, sofa };
    if (sofa) reepPersonBySofa.set(sofa, obj);
    if (dob && neededAllDobs.has(dob)) {
      if (!reepPeopleByDob.has(dob)) reepPeopleByDob.set(dob, []);
      reepPeopleByDob.get(dob).push(obj);
    }
  });
  console.log(`   REEP people: ${reepPeopleCount} (sofa: ${reepPersonBySofa.size}, indexed DOBs: ${reepPeopleByDob.size})`);

  // === 5. Infer FM club mapping from players' f_id majority vote ===
  const fmClubVotes = new Map(); // fs_club_id -> Map(fm_internal_cid -> count)
  for (const p of fsPlayers) {
    if (!p.club_id || !p.f_id) continue;
    const fp = fmPlayerByFid.get(String(p.f_id));
    if (fp && fp.cid) {
      if (!fmClubVotes.has(p.club_id)) fmClubVotes.set(p.club_id, new Map());
      const vm = fmClubVotes.get(p.club_id);
      vm.set(fp.cid, (vm.get(fp.cid) || 0) + 1);
    }
  }

  // === 6. MAP ALL 1,353 CLUBS ===
  console.log('5. Mapping all 1,353 clubs...');
  const finalClubs = [];
  const unmatchedClubs = [];

  for (const c of fsClubs) {
    const p1 = phase1ById.get(c.id);
    const prev = prevClubById.get(c.id);
    const rSofa = c.s_id ? reepTeamBySofa.get(String(c.s_id)) : null;
    const fmDirect = c.f_id ? fmClubByFmUid.get(String(c.f_id)) : null;

    // FM player majority vote
    let fmVoted = null;
    const fv = fmClubVotes.get(c.id);
    if (fv && fv.size > 0) {
      const top = Array.from(fv.entries()).sort((a, b) => b[1] - a[1])[0];
      if (top[1] >= 2) fmVoted = fmClubByInternalId.get(top[0]);
    }

    let realName = null;
    let realStadium = null;
    let wikidataQid = null;
    let tmClubId = null;
    let logoUrl = null;
    let source = null;

    if (p1) {
      realName = p1.real_name;
      realStadium = p1.real_stadium;
      wikidataQid = p1.wikidata_qid;
      logoUrl = p1.crest_url;
      source = 'phase1';
    } else if (rSofa && rSofa.name) {
      realName = rSofa.name;
      realStadium = rSofa.stadium || null;
      wikidataQid = rSofa.qid || null;
      tmClubId = rSofa.tm || null;
      source = 'reep_sofa';
    } else if (prev && prev.real_name) {
      realName = prev.real_name;
      tmClubId = prev.tm_club_id || null;
      logoUrl = prev.logo_url || null;
      source = 'tm_votes';
    } else if (fmDirect && fmDirect.club_name) {
      realName = fmDirect.club_name;
      source = 'fm_uid';
    } else if (fmVoted && fmVoted.club_name) {
      realName = fmVoted.club_name;
      source = 'fm_votes';
    }

    // Cross-enrich with REEP & TM for stadium, QID, tmClubId, logoUrl
    if (rSofa) {
      if (!realStadium && rSofa.stadium) realStadium = rSofa.stadium;
      if (!wikidataQid && rSofa.qid) wikidataQid = rSofa.qid;
      if (!tmClubId && rSofa.tm) tmClubId = rSofa.tm;
    }
    if (prev) {
      if (!tmClubId && prev.tm_club_id) tmClubId = prev.tm_club_id;
      if (!logoUrl && prev.logo_url) logoUrl = prev.logo_url;
    }
    if (tmClubId && reepTeamByTm.has(String(tmClubId))) {
      const rt = reepTeamByTm.get(String(tmClubId));
      if (!wikidataQid && rt.qid) wikidataQid = rt.qid;
      if (!realStadium && rt.stadium) realStadium = rt.stadium;
    }
    if (wikidataQid && reepTeamByQid.has(wikidataQid)) {
      const rt = reepTeamByQid.get(wikidataQid);
      if (!tmClubId && rt.tm) tmClubId = rt.tm;
      if (!realStadium && rt.stadium) realStadium = rt.stadium;
    }
    // Name+country lookup in REEP if still missing QID/TM
    if (realName && (!wikidataQid || !tmClubId)) {
      const nc = normCountry(c.nation_name);
      const list = reepTeamsByCountry.get(nc) || [];
      const targetExact = stripAccents(realName);
      let rt = list.find(x => stripAccents(x.name) === targetExact);
      if (!rt) {
        const nk = normClubKey(realName);
        if (nk.length >= 4) rt = list.find(x => normClubKey(x.name) === nk);
      }
      if (rt) {
        if (!wikidataQid && rt.qid) wikidataQid = rt.qid;
        if (!tmClubId && rt.tm) tmClubId = rt.tm;
        if (!realStadium && rt.stadium) realStadium = rt.stadium;
      }
    }
    if (!logoUrl && tmClubId) {
      logoUrl = `https://tmssl.akamaized.net/images/wappen/head/${tmClubId}.png`;
    }

    if (realName) {
      finalClubs.push({
        club_id: c.id,
        nation_id: c.nation_id,
        nation_name: c.nation_name,
        stadium_id: c.stadium_id,
        fictional_name: c.name,
        real_name: realName,
        real_stadium: realStadium,
        wikidata_qid: wikidataQid,
        tm_club_id: tmClubId,
        logo_url: logoUrl,
        source
      });
    } else {
      unmatchedClubs.push(c);
    }
  }

  // === 7. MAP ALL 47,129 PLAYERS ===
  console.log('6. Mapping all 47,129 players...');
  const finalPlayers = [];
  const unmatchedPlayers = [];
  const pSources = {};

  for (const p of fsPlayers) {
    let realName = null;
    let source = null;

    // P1: Exact FM f_id
    if (p.f_id && fmPlayerByFid.has(String(p.f_id))) {
      const fp = fmPlayerByFid.get(String(p.f_id));
      // Sanity check DOB if present (within same year or exact) to avoid rare stale UID collisions
      if (!fp.dob || !p.birth_date || fp.dob === p.birth_date || fp.dob.slice(0, 4) === p.birth_date.slice(0, 4)) {
        realName = fp.name;
        source = 'fm_fid';
      }
    }

    // P2: Exact SofaScore s_id in REEP
    if (!realName && p.s_id && reepPersonBySofa.has(String(p.s_id))) {
      const rp = reepPersonBySofa.get(String(p.s_id));
      if (!rp.dob || !p.birth_date || rp.dob === p.birth_date || rp.dob.slice(0, 4) === p.birth_date.slice(0, 4)) {
        realName = rp.name;
        source = 'reep_sid';
      }
    }

    // P3: Transfermarkt / Wikidata from match_global.mjs
    if (!realName && prevPlayerById.has(p.id)) {
      const gp = prevPlayerById.get(p.id);
      realName = gp.real_name;
      source = gp.source;
    }

    // P4: REEP DOB + nationality + initials (+ height)
    if (!realName && p.birth_date && reepPeopleByDob.has(p.birth_date)) {
      const cands = reepPeopleByDob.get(p.birth_date);
      let best = null, bestSc = -999, secondSc = -999, bestNameSc = 0, bestNatOk = false;
      for (const c of cands) {
        const nSc = scoreName(p.display_name, c.name);
        const natOk = countryMatches(c.nat, p.nation_name);
        let sc = nSc + (natOk ? 4 : 0);
        if (p.height_cm && c.height > 140) {
          const d = Math.abs(p.height_cm - c.height);
          if (d <= 2) sc += 3;
          else if (d >= 8) sc -= 3;
        }
        if (sc > bestSc) { secondSc = bestSc; bestSc = sc; best = c; bestNameSc = nSc; bestNatOk = natOk; }
        else if (sc > secondSc) secondSc = sc;
      }
      if (best && bestNatOk && ((bestNameSc >= 6 && bestSc >= 9) || (bestNameSc >= 3 && bestSc >= 9 && bestSc - secondSc >= 2))) {
        realName = best.name;
        source = 'reep_dob';
      }
    }

    // P5: FM DOB + initials + height
    if (!realName && p.birth_date && fmPlayersByDob.has(p.birth_date)) {
      const cands = fmPlayersByDob.get(p.birth_date);
      let best = null, bestSc = -999, secondSc = -999, bestNameSc = 0;
      for (const c of cands) {
        const nSc = scoreName(p.display_name, c.name);
        let sc = nSc;
        if (p.height_cm && c.height > 140) {
          const d = Math.abs(p.height_cm - c.height);
          if (d === 0) sc += 4;
          else if (d <= 2) sc += 2;
          else if (d >= 7) sc -= 4;
        }
        if (p.preferred_foot && c.foot) {
          if (c.foot === p.preferred_foot.toLowerCase() || c.foot === 'either') sc += 1;
        }
        if (sc > bestSc) { secondSc = bestSc; bestSc = sc; best = c; bestNameSc = nSc; }
        else if (sc > secondSc) secondSc = sc;
      }
      if (best && bestNameSc >= 6 && bestSc >= 8 && bestSc - secondSc >= 2) {
        realName = best.name;
        source = 'fm_dob';
      }
    }

    if (realName) {
      pSources[source] = (pSources[source] || 0) + 1;
      finalPlayers.push({ id: p.id, real_name: realName, fictional_name: p.display_name, source });
    } else {
      unmatchedPlayers.push(p);
    }
  }

  // === 8. MAP ALL 1,491 MANAGERS ===
  console.log('7. Mapping all 1,491 managers...');
  const finalManagers = [];
  const unmatchedManagers = [];
  const mSources = {};

  for (const m of fsManagers) {
    let realName = null;
    let source = null;

    if (m.s_id && reepPersonBySofa.has(String(m.s_id))) {
      realName = reepPersonBySofa.get(String(m.s_id)).name;
      source = 'reep_sid';
    } else if (wdMgrById.has(m.id)) {
      realName = wdMgrById.get(m.id).real_name;
      source = 'wikidata';
    } else if (m.birth_date && reepPeopleByDob.has(m.birth_date)) {
      const cands = reepPeopleByDob.get(m.birth_date);
      let best = null, bestSc = -999, secondSc = -999, bestNameSc = 0, bestNatOk = false;
      for (const c of cands) {
        const nSc = scoreName(m.display_name, c.name);
        const natOk = countryMatches(c.nat, m.nation_name);
        let sc = nSc + (natOk ? 4 : 0) + (c.type === 'manager' ? 2 : 0);
        if (sc > bestSc) { secondSc = bestSc; bestSc = sc; best = c; bestNameSc = nSc; bestNatOk = natOk; }
        else if (sc > secondSc) secondSc = sc;
      }
      if (best && bestNatOk && ((bestNameSc >= 6 && bestSc >= 9) || (bestNameSc >= 3 && bestSc >= 8 && bestSc - secondSc >= 2))) {
        realName = best.name;
        source = 'reep_dob';
      }
    }

    if (realName) {
      mSources[source] = (mSources[source] || 0) + 1;
      finalManagers.push({ id: m.id, real_name: realName, fictional_name: m.display_name, source });
    } else {
      unmatchedManagers.push(m);
    }
  }

  console.log('\n=========================================');
  console.log('       ULTIMATE GLOBAL RESULTS');
  console.log('=========================================');
  console.log(`CLUBS:    ${finalClubs.length} / ${fsClubs.length} (${((finalClubs.length / fsClubs.length) * 100).toFixed(1)}%)`);
  console.log(`  - with logo_url:     ${finalClubs.filter(c => c.logo_url).length}`);
  console.log(`  - with wikidata_qid: ${finalClubs.filter(c => c.wikidata_qid).length}`);
  console.log(`  - with real_stadium: ${finalClubs.filter(c => c.real_stadium).length}`);
  console.log(`PLAYERS:  ${finalPlayers.length} / ${fsPlayers.length} (${((finalPlayers.length / fsPlayers.length) * 100).toFixed(1)}%)`);
  console.log(`  - by source:`, pSources);
  console.log(`MANAGERS: ${finalManagers.length} / ${fsManagers.length} (${((finalManagers.length / fsManagers.length) * 100).toFixed(1)}%)`);
  console.log(`  - by source:`, mSources);

  fs.writeFileSync(`${DATA}/ultimate_clubs.json`, JSON.stringify(finalClubs, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_clubs.json`, JSON.stringify(unmatchedClubs, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_players.json`, JSON.stringify(finalPlayers, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_players.json`, JSON.stringify(unmatchedPlayers, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_managers.json`, JSON.stringify(finalManagers, null, 2));
  fs.writeFileSync(`${DATA}/ultimate_unmatched_managers.json`, JSON.stringify(unmatchedManagers, null, 2));
}

run().catch(console.error);
