import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const S = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const q = (db, sql) => JSON.parse(execFileSync(S, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));

const inter = q(`${ROOT}/out/database.db`, "SELECT id, name FROM clubs WHERE nation_id='br' AND name LIKE '%Internacional%';");
console.log('Inter club(s):', inter);

const baseP = new Map(q(`${ROOT}/data/base.db`, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));

if (inter.length) {
  const cid = inter[0].id;
  const sq = q(`${ROOT}/out/database.db`, `SELECT id, display_name, birth_date, primary_position_id, ROUND(current_ability,1) ca, s_id, f_id FROM players WHERE club_id='${cid}' ORDER BY current_ability DESC;`);
  console.log(`\nInternacional squad (${sq.length} players):`);
  for (const p of sq) {
    const tag = p.id.startsWith('quality-player-') ? 'QUALITY_FILLER' : (baseP.get(p.id) === p.display_name ? 'UNRENAMED' : 'REAL');
    console.log(`  ${tag.padEnd(14)} ${p.display_name.padEnd(28)} ${p.birth_date} ${p.primary_position_id.padEnd(4)} CA=${String(p.ca).padEnd(5)} id=${p.id}`);
  }
}

console.log('\nSearch Bezerra in our DB:', q(`${ROOT}/out/database.db`, "SELECT id, display_name, birth_date, club_id FROM players WHERE display_name LIKE '%Bezerra%';"));
console.log('Search Bezerra in FootSim-Real:', q(`${ROOT}/data/tmp_footsim_real/database.db`, "SELECT id, display_name, birth_date, club_id FROM players WHERE display_name LIKE '%Bezerra%';"));

// Global breakdown of ALL 47,091 players in out/database.db
const allP = q(`${ROOT}/out/database.db`, 'SELECT p.id, p.display_name, p.club_id, c.name club_name, c.reputation club_rep FROM players p LEFT JOIN clubs c ON c.id=p.club_id;');
let qualityFiller = 0, unrenamedNonFiller = 0, realCount = 0;
const bigClubFillers = {};
const bigClubUnrenamed = {};
for (const p of allP) {
  const isFiller = p.id.startsWith('quality-player-');
  const isUnren = baseP.get(p.id) === p.display_name;
  if (isFiller && isUnren) {
    qualityFiller++;
    if ((p.club_rep || 0) >= 65) bigClubFillers[p.club_name] = (bigClubFillers[p.club_name] || 0) + 1;
  } else if (isUnren) {
    unrenamedNonFiller++;
    if ((p.club_rep || 0) >= 65) bigClubUnrenamed[p.club_name] = (bigClubUnrenamed[p.club_name] || 0) + 1;
  } else {
    realCount++;
  }
}
console.log('\n=== GLOBAL PLAYER BREAKDOWN (47,091 total) ===');
console.log(`REAL (renamed):                 ${realCount}`);
console.log(`QUALITY_FILLER (fictional DB):  ${qualityFiller}`);
console.log(`UNRENAMED (non-filler):         ${unrenamedNonFiller}`);
console.log('\nTop 15 big clubs (rep>=65) with QUALITY_FILLER players:', Object.entries(bigClubFillers).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}:${v}`).join(', '));
console.log('Top 15 big clubs (rep>=65) with UNRENAMED non-filler players:', Object.entries(bigClubUnrenamed).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}:${v}`).join(', '));
