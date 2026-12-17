import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;

// Simple RFC4180 CSV parser
function parseCSV(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur);
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  const header = rows[0];
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const obj = {};
    for (let j = 0; j < header.length; j++) obj[header[j]] = r[j] || '';
    out.push(obj);
  }
  return out;
}

function stripAccents(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function cleanTmName(s) {
  return (s || '').replace(/\s*\(\d+\)\s*$/, '').trim();
}

function getInitials(name) {
  const parts = stripAccents(name).replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['', ''];
  if (parts.length === 1) return [parts[0][0] || '', ''];
  return [parts[0][0] || '', parts[parts.length - 1][0] || ''];
}

// Normalize country names between FootSim nations.name and Transfermarkt citizenship
const COUNTRY_ALIASES = {
  'united states': 'usa',
  'united states of america': 'usa',
  'south korea': 'korea, south',
  'north korea': 'korea, north',
  'ivory coast': "cote d'ivoire",
  'czech republic': 'czechia',
  'republic of ireland': 'ireland',
  'bosnia and herzegovina': 'bosnia-herzegovina',
  'north macedonia': 'north macedonia',
  'dr congo': 'dr congo',
  'democratic republic of the congo': 'dr congo',
  'congo': 'congo',
  'cape verde': 'cape verde',
  'cabo verde': 'cape verde',
  'turkey': 'turkiye',
  'türkiye': 'turkiye',
  'china': 'china',
  'china pr': 'china',
  'iran': 'iran',
  'russia': 'russia',
  'venezuela': 'venezuela',
  'syria': 'syria',
  'vietnam': 'vietnam',
  'england': 'england',
  'scotland': 'scotland',
  'wales': 'wales',
  'northern ireland': 'northern ireland',
};

function normCountry(c) {
  const s = stripAccents(c).trim();
  return COUNTRY_ALIASES[s] || s;
}

function citizenshipMatches(tmCit, fsNation) {
  if (!tmCit || !fsNation) return false;
  const fsN = normCountry(fsNation);
  // tmCit can have multiple citizenships separated by spaces/slashes or just one
  const parts = tmCit.split(/[\s]*[\/,][\s]*/).map(normCountry);
  if (parts.includes(fsN)) return true;
  if (normCountry(tmCit).includes(fsN)) return true;
  return false;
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
  // Extra bonus if single-word Brazilian name matches first word of real name
  if (fWords === 1 && f1 && r1 && f1 === r1) score += 1;
  return score;
}

function mapPositionGroup(posId) {
  if (!posId) return '';
  const p = posId.toUpperCase();
  if (p === 'GK') return 'goalkeeper';
  if (['CB', 'LB', 'RB', 'WB', 'LWB', 'RWB', 'DF', 'DEF'].some(x => p.includes(x))) return 'defender';
  if (['DM', 'CM', 'AM', 'LM', 'RM', 'MF', 'MID'].some(x => p.includes(x))) return 'midfield';
  if (['ST', 'CF', 'WG', 'LW', 'RW', 'FW', 'ATT'].some(x => p.includes(x))) return 'attack';
  return '';
}

function scorePlayerCandidate(p, tm, expectedTmClubId = null) {
  let sc = 0;
  const realName = tm.clean_name;
  const nameSc = scoreName(p.display_name, realName);
  sc += nameSc;

  const citOk = citizenshipMatches(tm.citizenship, p.nation_name) || citizenshipMatches(tm.country_of_birth, p.nation_name);
  if (citOk) sc += 4;

  // Height check
  const tmH = Math.round(parseFloat(tm.height) || 0);
  if (p.height_cm && tmH > 140) {
    const diff = Math.abs(p.height_cm - tmH);
    if (diff === 0) sc += 3;
    else if (diff <= 2) sc += 2;
    else if (diff >= 8) sc -= 3;
  }

  // Foot check
  if (p.preferred_foot && tm.foot && tm.foot !== 'N/A') {
    const pf = p.preferred_foot.toLowerCase();
    const tf = tm.foot.toLowerCase();
    if (pf === tf || tf === 'both') sc += 1;
    else sc -= 1;
  }

  // Position group check
  const pGrp = mapPositionGroup(p.primary_position_id);
  const tGrp = (tm.main_position || '').toLowerCase();
  if (pGrp && tGrp) {
    if (tGrp.includes(pGrp)) sc += 2;
    else if ((pGrp === 'goalkeeper') !== (tGrp.includes('goalkeeper'))) sc -= 5;
  }

  // Club match bonus (Pass 2)
  if (expectedTmClubId && tm.current_club_id === expectedTmClubId) {
    sc += 6;
  }

  return { sc, nameSc, citOk };
}

console.log('Loading datasets...');
const fsClubs = JSON.parse(fs.readFileSync(`${DATA}/all_clubs.json`, 'utf8').replace(/^\uFEFF/, ''));
const fsPlayers = JSON.parse(fs.readFileSync(`${DATA}/all_players.json`, 'utf8').replace(/^\uFEFF/, ''));
const fsManagers = JSON.parse(fs.readFileSync(`${DATA}/all_managers.json`, 'utf8').replace(/^\uFEFF/, ''));

const phase1Clubs = JSON.parse(fs.readFileSync(`${DATA}/phase1_clubs_map.json`, 'utf8'));
const phase1ById = new Map(phase1Clubs.map(c => [c.club_id, c]));

const tmTeams = parseCSV(fs.readFileSync(`${DATA}/ext/team_details.csv`, 'utf8'));
const tmPlayers = parseCSV(fs.readFileSync(`${DATA}/ext/player_profiles.csv`, 'utf8'));

console.log(`Loaded FootSim: ${fsClubs.length} clubs, ${fsPlayers.length} players, ${fsManagers.length} managers`);
console.log(`Loaded TM: ${tmTeams.length} team rows, ${tmPlayers.length} players`);

// Deduplicate tmTeams by club_id (keep latest season_id)
const tmTeamById = new Map();
for (const t of tmTeams) {
  const id = t.club_id;
  if (!id) continue;
  const prev = tmTeamById.get(id);
  if (!prev || Number(t.season_id || 0) >= Number(prev.season_id || 0)) {
    tmTeamById.set(id, {
      tm_club_id: id,
      club_name: cleanTmName(t.club_name),
      logo_url: t.logo_url,
      country_name: t.country_name,
      season_id: t.season_id
    });
  }
}
console.log(`Unique TM teams: ${tmTeamById.size}`);

// Index TM players by DOB and by current_club_id+DOB
const tmByDob = new Map();
const tmByClubDob = new Map();
for (const tp of tmPlayers) {
  tp.clean_name = cleanTmName(tp.player_name);
  const dob = (tp.date_of_birth || '').slice(0, 10);
  if (!dob || dob.length !== 10) continue;
  if (!tmByDob.has(dob)) tmByDob.set(dob, []);
  tmByDob.get(dob).push(tp);

  if (tp.current_club_id && tp.current_club_id !== '123' && tp.current_club_id !== '515') {
    const k = `${tp.current_club_id}|${dob}`;
    if (!tmByClubDob.has(k)) tmByClubDob.set(k, []);
    tmByClubDob.get(k).push(tp);
  }
}

// === PASS 1: High-confidence player matching to infer ALL 1,353 clubs ===
const clubVotes = new Map(); // fs_club_id -> Map(tm_club_id -> { count, name })
const pass1PlayerMatch = new Map(); // fs_player_id -> { tm, sc }

for (const p of fsPlayers) {
  const cands = tmByDob.get(p.birth_date);
  if (!cands || cands.length === 0) continue;

  let best = null, bestSc = -999, secondSc = -999, bestInfo = null;
  for (const c of cands) {
    const info = scorePlayerCandidate(p, c);
    if (info.sc > bestSc) {
      secondSc = bestSc;
      bestSc = info.sc;
      best = c;
      bestInfo = info;
    } else if (info.sc > secondSc) {
      secondSc = info.sc;
    }
  }

  // High confidence threshold: citizenship matches + strong initials/height/pos + clear margin
  if (best && bestInfo.citOk && bestInfo.nameSc >= 3 && bestSc >= 9 && (bestSc - secondSc >= 2)) {
    pass1PlayerMatch.set(p.id, { tm: best, sc: bestSc });
    if (p.club_id && best.current_club_id && best.current_club_id !== '123' && best.current_club_id !== '515') {
      if (!clubVotes.has(p.club_id)) clubVotes.set(p.club_id, new Map());
      const vMap = clubVotes.get(p.club_id);
      const prev = vMap.get(best.current_club_id) || { count: 0, name: best.current_club_name };
      prev.count++;
      vMap.set(best.current_club_id, prev);
    }
  }
}

console.log(`Pass 1 high-confidence players: ${pass1PlayerMatch.size} / ${fsPlayers.length}`);

// Infer club mapping from majority vote
const fsClubToTm = new Map(); // fs_club_id -> { tm_club_id, real_name, logo_url, votes, source }
for (const c of fsClubs) {
  const vMap = clubVotes.get(c.id);
  const p1 = phase1ById.get(c.id);
  if (vMap && vMap.size > 0) {
    const sorted = Array.from(vMap.entries()).sort((a, b) => b[1].count - a[1].count);
    const [tmClubId, info] = sorted[0];
    const teamDetail = tmTeamById.get(tmClubId);
    if (info.count >= 2) {
      fsClubToTm.set(c.id, {
        club_id: c.id,
        nation_id: c.nation_id,
        fictional_name: c.name,
        real_name: p1 ? p1.real_name : (teamDetail?.club_name || info.name),
        real_stadium: p1 ? p1.real_stadium : null,
        stadium_id: c.stadium_id,
        tm_club_id: tmClubId,
        logo_url: teamDetail?.logo_url || `https://tmssl.akamaized.net/images/wappen/head/${tmClubId}.png`,
        votes: info.count,
        source: p1 ? 'phase1+votes' : 'votes'
      });
      continue;
    }
  }
  if (p1) {
    fsClubToTm.set(c.id, {
      club_id: c.id,
      nation_id: c.nation_id,
      fictional_name: c.name,
      real_name: p1.real_name,
      real_stadium: p1.real_stadium,
      stadium_id: c.stadium_id,
      tm_club_id: null,
      logo_url: p1.crest_url || null,
      votes: 0,
      source: 'phase1'
    });
  }
}

console.log(`Clubs identified via player majority vote + Phase 1: ${fsClubToTm.size} / ${fsClubs.length}`);

// === PASS 2: Re-match ALL 47,129 players using club context + Wikidata Pass 1 ===
const wdPass1 = JSON.parse(fs.readFileSync(`${DATA}/pass1_matched_players.json`, 'utf8'));
const wdPass1ById = new Map(wdPass1.map(x => [x.id, x]));

const finalPlayers = [];
const unmatchedPlayers = [];

for (const p of fsPlayers) {
  const clubInfo = fsClubToTm.get(p.club_id);
  const expectedTmClubId = clubInfo?.tm_club_id || null;
  const cands = tmByDob.get(p.birth_date) || [];

  let best = null, bestSc = -999, secondSc = -999, bestInfo = null;
  for (const c of cands) {
    const info = scorePlayerCandidate(p, c, expectedTmClubId);
    if (info.sc > bestSc) {
      secondSc = bestSc;
      bestSc = info.sc;
      best = c;
      bestInfo = info;
    } else if (info.sc > secondSc) {
      secondSc = info.sc;
    }
  }

  // Accept if:
  // A) Same TM club + exact DOB + score >= 10
  // B) Citizenship + initials >= 3 + score >= 8 + margin >= 1
  // C) Citizenship + both initials match (nameSc >= 6) + score >= 7
  const sameClubMatch = expectedTmClubId && best && best.current_club_id === expectedTmClubId && bestSc >= 9;
  const strongGlobalMatch = best && bestInfo.citOk && ((bestInfo.nameSc >= 3 && bestSc >= 8 && bestSc - secondSc >= 1) || (bestInfo.nameSc >= 6 && bestSc >= 7));

  if (sameClubMatch || strongGlobalMatch) {
    finalPlayers.push({
      id: p.id,
      club_id: p.club_id,
      fictional_name: p.display_name,
      real_name: best.clean_name,
      birth_date: p.birth_date,
      tm_player_id: best.player_id,
      score: bestSc,
      source: sameClubMatch ? 'tm_club+dob' : 'tm_global'
    });
  } else if (wdPass1ById.has(p.id)) {
    const w = wdPass1ById.get(p.id);
    finalPlayers.push({
      id: p.id,
      club_id: p.club_id,
      fictional_name: p.display_name,
      real_name: w.real_name,
      birth_date: p.birth_date,
      wikidata_qid: w.wikidata_qid,
      score: w.score,
      source: 'wikidata'
    });
  } else {
    unmatchedPlayers.push(p);
  }
}

console.log(`\n=== GLOBAL MATCHING SUMMARY ===`);
console.log(`Clubs mapped:   ${fsClubToTm.size} / ${fsClubs.length} (${((fsClubToTm.size / fsClubs.length) * 100).toFixed(1)}%)`);
console.log(`Players mapped: ${finalPlayers.length} / ${fsPlayers.length} (${((finalPlayers.length / fsPlayers.length) * 100).toFixed(1)}%)`);

// Breakdown of unmatched clubs by nation
const unmClubs = fsClubs.filter(c => !fsClubToTm.has(c.id));
const unmByNat = {};
for (const c of unmClubs) unmByNat[c.nation_id] = (unmByNat[c.nation_id] || 0) + 1;
console.log('Unmatched clubs by nation (top 15):', Object.entries(unmByNat).sort((a, b) => b[1] - a[1]).slice(0, 15));

console.log('\nSample non-Phase-1 clubs inferred by player votes:');
const inferredSample = Array.from(fsClubToTm.values()).filter(c => c.source === 'votes').sort((a, b) => b.votes - a.votes).slice(0, 15);
for (const c of inferredSample) {
  console.log(`  [${c.nation_id}] ${c.fictional_name} -> ${c.real_name} (${c.votes} player votes, TM#${c.tm_club_id})`);
}

fs.writeFileSync(`${DATA}/global_clubs_map.json`, JSON.stringify(Array.from(fsClubToTm.values()), null, 2));
fs.writeFileSync(`${DATA}/global_unmatched_clubs.json`, JSON.stringify(unmClubs, null, 2));
fs.writeFileSync(`${DATA}/global_players_map.json`, JSON.stringify(finalPlayers, null, 2));
fs.writeFileSync(`${DATA}/global_unmatched_players.json`, JSON.stringify(unmatchedPlayers, null, 2));
