import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE = `${ROOT}/data/base.db`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

const baseClubs = new Map(q(BASE, 'SELECT id, name FROM clubs;').map(c => [c.id, c.name]));
const baseStads = new Map(q(BASE, 'SELECT id, name FROM stadiums;').map(s => [s.id, s.name]));

const clubs = q(DB, `
  SELECT c.id, c.name, c.nation_id, c.founded, c.color_primary, c.color_secondary, c.s_id, c.f_id,
         c.stadium_id, s.name AS stadium_name, s.city AS stadium_city, s.capacity AS stadium_cap
  FROM clubs c
  LEFT JOIN stadiums s ON s.id = c.stadium_id
  ORDER BY c.nation_id, c.reputation DESC;
`);

const unrenamedClubs = clubs.filter(c => baseClubs.get(c.id) === c.name);
console.log(`=== CLUBS SUMMARY ===`);
console.log(`Total clubs:     ${clubs.length}`);
console.log(`Renamed clubs:   ${clubs.length - unrenamedClubs.length}`);
console.log(`Unrenamed clubs: ${unrenamedClubs.length}`);

// Group unrenamed clubs by nation
const byNat = {};
for (const c of unrenamedClubs) byNat[c.nation_id] = (byNat[c.nation_id] || 0) + 1;
console.log('Unrenamed clubs by nation:', Object.entries(byNat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(', '));

// Inspect Bahia clubs & stadiums
console.log('\n=== BAHIA CLUBS & STADIUMS ===');
const bahiaCities = ['salvador', 'feira de santana', 'alagoinhas', 'juazeiro', 'ilhéus', 'ilheus', 'itapetinga', 'vitória da conquista', 'vitoria da conquista', 'jacobina', 'jequié', 'jequie', 'porto seguro', 'senhor do bonfim', 'riachão do jacuípe', 'riachao do jacuipe', 'camaçari', 'camacari', 'barcelos', 'lauro de freitas', 'teixeira de freitas', 'barreiras', 'itabuna', 'pituacu'];
const bahiaClubs = clubs.filter(c => c.nation_id === 'br' && (
  bahiaCities.some(bc => (c.stadium_city || '').toLowerCase().includes(bc) || (c.id || '').toLowerCase().includes(bc.replace(/ /g, '-'))) ||
  /bahia|vitoria|jacuipense|juazeirense|alagoinhas|barcelona|itabuna|jequie|porto|jacobina|colo-colo/i.test(c.name)
));
for (const c of bahiaClubs) {
  const stChanged = baseStads.get(c.stadium_id) !== c.stadium_name ? 'RENAMED' : 'BASE';
  console.log(`  ${c.id} | ${c.name} (${c.founded}) | stad=[${stChanged}] "${c.stadium_name}" (${c.stadium_city}, cap=${c.stadium_cap})`);
}

// Stadiums summary
const stads = q(DB, 'SELECT id, name, city, capacity, nation_id, s_id FROM stadiums;');
const unrenamedStads = stads.filter(s => baseStads.get(s.id) === s.name);
const weirdStads = stads.filter(s =>
  /[_\[\]{}|\\<>]|^\d+$|wikipedia|file:|category:|list of|stadium\s+stadium|\(disambiguation\)|^estádio$/i.test(s.name) ||
  s.name.length > 65 ||
  (s.nation_id === 'br' && /\b(arena|stadium)\b/i.test(s.name) && /stadium/i.test(s.name))
);
console.log(`\n=== STADIUMS SUMMARY ===`);
console.log(`Total stadiums:     ${stads.length}`);
console.log(`Renamed stadiums:   ${stads.length - unrenamedStads.length}`);
console.log(`Unrenamed stadiums: ${unrenamedStads.length}`);
console.log(`Weird/suspect stadium names: ${weirdStads.length}`);
for (const s of weirdStads.slice(0, 35)) {
  console.log(`  WEIRD [${s.nation_id}] ${s.id} -> "${s.name}" (city=${s.city}, cap=${s.capacity})`);
}

// Save full lists for fixing
fs.writeFileSync(`${ROOT}/data/unrenamed_clubs_full.json`, JSON.stringify(unrenamedClubs, null, 2));
fs.writeFileSync(`${ROOT}/data/unrenamed_stadiums_full.json`, JSON.stringify(unrenamedStads, null, 2));
