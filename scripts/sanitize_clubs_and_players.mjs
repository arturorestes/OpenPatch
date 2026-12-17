import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const CRESTS_DIR = `${ROOT}/assets/clubs`;

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// === 1. SANITIZE CLUBS ===
const allFsClubs = JSON.parse(fs.readFileSync(`${DATA}/all_clubs.json`, 'utf8').replace(/^\uFEFF/, ''));
const fsClubById = new Map(allFsClubs.map(c => [c.id, c]));
let clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));

// Known manual fixes for clubs we spotted in the audit
const CLUB_OVERRIDES = {
  'rojinegros-del-parque-rosario-ar': { real_name: "Newell's Old Boys", real_stadium: 'Estadio Marcelo Bielsa' },
  'union-santiago-del-estero-ar': { real_name: 'Club Atlético Güemes', real_stadium: 'Estadio Arturo Miranda' },
  '9-de-abril-deportivo-ar': { real_name: 'Deportivo Camioneros', real_stadium: 'Estadio Hugo Moyano' },
  'jourem-goudal-be': { real_name: 'Jong KAA Gent' },
  're-venlood-be': { real_name: 'R.E. Virton' },
  'buiega-bo': { real_name: 'Club Blooming', real_stadium: 'Estadio Ramón Tahuichi Aguilera' },
  'cd-sute-avela-bo': { real_name: 'San Antonio Bulo Bulo' },
  'cdt-real-olivo-bo': { real_name: 'CDT Real Oruro' },
  'gv-sute-jau-bo': { real_name: 'GV San José' },
  'uniao-sao-luis-br': { real_name: 'Moto Club', real_stadium: 'Estádio Nhozinho Santos' },
  'operario-varzea-grande-br': { real_name: 'Operário VG', real_stadium: 'Estádio Dito Souza' },
  'associacao-boa-vista-br': { real_name: 'Monte Roraima' },
  'operario-boa-vista-br': { real_name: 'Rio Negro-RR' },
  'associacao-macapa-br': { real_name: 'EC Macapá' },
  'atletico-manaus-br': { real_name: 'São Raimundo-AM' },
  'operario-santarem-br': { real_name: 'São Raimundo-PA' },
  'vitoria-de-santo-antao-metropolitano-br': { real_name: 'Vitória das Tabocas' },
  'alvinegro-de-penedo-br': { real_name: 'Penedense' },
  'esporte-clube-aracaju-br': { real_name: 'Desportiva Aracaju' },
  'associacao-bauru-br': { real_name: 'Noroeste', real_stadium: 'Estádio Alfredo de Castilho' },
  'popular-de-betim-br': { real_name: 'Betim Futebol' },
  'uniao-coimbra-pt': { real_name: 'Académica de Coimbra', real_stadium: 'Estádio Cidade de Coimbra' },
  'torres-vedras-tricolor-pt': { real_name: 'SCU Torreense' },
  'civique-versailles-fr': { real_name: 'FC Versailles 78' },
};

const SOURCE_PRIO = {
  manual: 100,
  phase1: 95,
  reep_sofa: 90,
  tm_votes: 80,
  fm_uid: 75,
  fm_votes: 60,
  reep_meta: 50,
  wiki_search: 20,
};

// Apply overrides first
const clubById = new Map(clubs.map(c => [c.club_id, c]));
for (const [cid, ov] of Object.entries(CLUB_OVERRIDES)) {
  const fsC = fsClubById.get(cid);
  if (!fsC) continue;
  const existing = clubById.get(cid) || {
    club_id: cid, nation_id: fsC.nation_id, nation_name: fsC.nation_name,
    stadium_id: fsC.stadium_id, fictional_name: fsC.name,
  };
  existing.real_name = ov.real_name;
  if (ov.real_stadium) existing.real_stadium = ov.real_stadium;
  existing.source = 'manual';
  clubById.set(cid, existing);
}

// Filter out bad wiki_search entries (city/province/region names or missing club words)
const BAD_WIKI_RE = /^(provincia de|departamento de|estado de|município de|el alto|oruro|cochabamba|santa cruz|são luís|boa vista|manaus|macapá|palmas|teresina|aracaju|pombal|penedo|itacoatiara|rio branco|porto velho|santarém)/i;
const CLUB_WORD_RE = /(fc|cf|sc|ac|ec|cd|ca|rc|sd|ud|ad|aa|se|cr|cs|club|clube|atlético|atletico|esporte|sport|futebol|fútbol|football|deportivo|sportivo|real|racing|união|uniao|unión|union|nacional|internacional|grêmio|gremio|associação|associacao|sociedade|operário|operario|ferroviário|ferroviario|comercial|juvenil|juventude|independente|independiente|desportiva|athletic|united|city|rovers|wanderers|athletic|sv|tsg|vfb|vfl|fsv|fk|sk|bk|if|ik|nk|as|ss|us|ogc|osc|aj)/i;

const droppedClubIds = new Set();
let filteredClubs = [];
for (const c of clubById.values()) {
  if (!c.real_name || c.real_name === 'Unknown') { droppedClubIds.add(c.club_id); continue; }
  // Fix truncated trailing backslash like "CA Newell\"
  c.real_name = c.real_name.replace(/\\+$/, '').trim();
  if (c.real_name === 'CA Newell') c.real_name = "CA Newell's Old Boys";

  if (c.source === 'wiki_search') {
    const fsC = fsClubById.get(c.club_id);
    const cityN = norm(fsC?.city_name || '');
    const realN = norm(c.real_name);
    // Reject if it literally matched the city name or province name or has no football club indicator
    if (BAD_WIKI_RE.test(c.real_name) || (cityN && realN === cityN) || !CLUB_WORD_RE.test(c.real_name)) {
      droppedClubIds.add(c.club_id);
      continue;
    }
  }
  filteredClubs.push(c);
}

// Enforce 1-to-1 uniqueness per (nation_id, normalized real_name)
// Also prevent Argentine clubs from being assigned to Chilean/other countries!
filteredClubs.sort((a, b) => (SOURCE_PRIO[b.source] || 0) - (SOURCE_PRIO[a.source] || 0) || (b.votes || 0) - (a.votes || 0));
const seenClubKey = new Set();
const uniqueClubs = [];
for (const c of filteredClubs) {
  const key = `${c.nation_id}|${norm(c.real_name)}`;
  // Also reject obvious cross-country false match (e.g. Club Atlético Tucumán in Chile)
  if (c.nation_id === 'cl' && /tucumán/i.test(c.real_name)) { droppedClubIds.add(c.club_id); continue; }
  if (seenClubKey.has(key)) {
    droppedClubIds.add(c.club_id);
    continue;
  }
  seenClubKey.add(key);
  uniqueClubs.push(c);
}

// Remove crests of dropped clubs so no wrong crest stays attached
let removedCrests = 0;
for (const cid of droppedClubIds) {
  const p = `${CRESTS_DIR}/${cid}.webp`;
  if (fs.existsSync(p)) {
    try { fs.unlinkSync(p); removedCrests++; } catch {}
  }
}

console.log(`=== CLUBS SANITIZED ===`);
console.log(`Kept unique clubs: ${uniqueClubs.length} / ${allFsClubs.length}`);
console.log(`Dropped duplicates/false positives: ${droppedClubIds.size} (removed ${removedCrests} wrong crests)`);
fs.writeFileSync(`${DATA}/ultimate_clubs.json`, JSON.stringify(uniqueClubs, null, 2));

// === 2. SANITIZE PLAYERS (1-to-1 uniqueness + identify true same-club base.db clones) ===
const allFsPlayers = JSON.parse(fs.readFileSync(`${DATA}/all_players.json`, 'utf8').replace(/^\uFEFF/, ''));
const fsPlayerById = new Map(allFsPlayers.map(p => [p.id, p]));
const players = JSON.parse(fs.readFileSync(`${DATA}/ultimate_players.json`, 'utf8'));

const P_PRIO = {
  fm_fid: 100,
  reep_sid: 95,
  'tm_club+dob': 85,
  wikidata: 80,
  tm_global: 60,
  reep_dob: 45,
  fm_dob: 30,
};

// Group by (normalized real_name, birth_date)
const byRealPerson = new Map();
for (const p of players) {
  const fsP = fsPlayerById.get(p.id);
  if (!fsP) continue;
  const key = `${norm(p.real_name)}|${fsP.birth_date || ''}`;
  if (!byRealPerson.has(key)) byRealPerson.set(key, []);
  byRealPerson.get(key).push({ ...p, fsP });
}

const cleanPlayers = [];
const sameClubCloneIdsToDelete = [];
let droppedCollisions = 0;

for (const [key, group] of byRealPerson.entries()) {
  if (group.length === 1) {
    const x = group[0];
    cleanPlayers.push({ id: x.id, real_name: x.real_name, fictional_name: x.fictional_name, source: x.source });
    continue;
  }

  // Sort best candidate first: highest source prio, then has club, then has ext_id, then highest CA
  group.sort((a, b) => {
    const dp = (P_PRIO[b.source] || 0) - (P_PRIO[a.source] || 0);
    if (dp !== 0) return dp;
    const da = (b.fsP.club_id ? 1 : 0) - (a.fsP.club_id ? 1 : 0);
    if (da !== 0) return da;
    return (b.fsP.current_ability || 0) - (a.fsP.current_ability || 0);
  });

  const winner = group[0];
  cleanPlayers.push({ id: winner.id, real_name: winner.real_name, fictional_name: winner.fictional_name, source: winner.source });

  for (let i = 1; i < group.length; i++) {
    const loser = group[i];
    // If loser is in the EXACT same club + same DOB + same nation + same primary position as winner,
    // it's a genuine duplicate clone inside FootSim's base.db (e.g. Diego Tarzia x2, Darío Benedetto x2)!
    if (
      winner.fsP.club_id &&
      loser.fsP.club_id === winner.fsP.club_id &&
      loser.fsP.nation_id === winner.fsP.nation_id &&
      loser.fsP.primary_position_id === winner.fsP.primary_position_id
    ) {
      sameClubCloneIdsToDelete.push({
        id: loser.id,
        kept_id: winner.id,
        real_name: winner.real_name,
        club_id: winner.fsP.club_id,
        birth_date: winner.fsP.birth_date
      });
    } else {
      // Matcher collision across different players -> drop the wrong rename (keep original fictional name)
      droppedCollisions++;
    }
  }
}

// Add Renê Sousa (Vitória) manual fix
const reneIdx = cleanPlayers.findIndex(p => p.id === 'raulisson-silva-br');
if (reneIdx >= 0) cleanPlayers[reneIdx].real_name = 'Renê Sousa';
else cleanPlayers.push({ id: 'raulisson-silva-br', real_name: 'Renê Sousa', fictional_name: 'Raulisson Silva', source: 'manual' });

console.log(`\n=== PLAYERS SANITIZED ===`);
console.log(`Kept unique renamed players: ${cleanPlayers.length}`);
console.log(`Dropped matcher collisions:  ${droppedCollisions}`);
console.log(`Same-club base.db clones to delete: ${sameClubCloneIdsToDelete.length}`);

fs.writeFileSync(`${DATA}/ultimate_players.json`, JSON.stringify(cleanPlayers, null, 2));
fs.writeFileSync(`${DATA}/same_club_clones_to_delete.json`, JSON.stringify(sameClubCloneIdsToDelete, null, 2));

// === 3. SANITIZE MANAGERS (1-to-1 uniqueness) ===
const allFsMgrs = JSON.parse(fs.readFileSync(`${DATA}/all_managers.json`, 'utf8').replace(/^\uFEFF/, ''));
const fsMgrById = new Map(allFsMgrs.map(m => [m.id, m]));
const mgrs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_managers.json`, 'utf8'));

const seenMgr = new Set();
const cleanMgrs = [];
const dupMgrIdsToDelete = [];
for (const m of mgrs) {
  const fsM = fsMgrById.get(m.id);
  const key = `${norm(m.real_name)}|${fsM?.birth_date || ''}`;
  if (seenMgr.has(key)) {
    dupMgrIdsToDelete.push(m.id);
    continue;
  }
  seenMgr.add(key);
  cleanMgrs.push(m);
}
console.log(`\n=== MANAGERS SANITIZED ===`);
console.log(`Kept unique managers: ${cleanMgrs.length}, duplicate managers dropped: ${dupMgrIdsToDelete.length}`);
fs.writeFileSync(`${DATA}/ultimate_managers.json`, JSON.stringify(cleanMgrs, null, 2));
