import fs from 'fs';
import zlib from 'zlib';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const SQ = 'H:/msys64/ucrt64/bin/sqlite3.exe';

// 1. Check tm_games.csv.gz for Besiktas, Hannover, Aberdeen, etc. (>= 2026-01-01)
const targets = [
  'besiktas', 'hannover', 'aberdeen', 'hansa rostock', 'saarbrucken', 'jong ajax',
  'benfica b', 'colo-colo', 'universidad catolica', 'universidad de chile', 'bolivar',
  'alianza lima', 'universitario', 'cerro porteno', 'olimpia', 'deportivo cali',
  'the strongest', 'deportivo tachira', 'melgar', 'cienciano'
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const latest = new Map();
const rl = readline.createInterface({ input: fs.createReadStream(`${ROOT}/data/ext/tm_games.csv.gz`).pipe(zlib.createGunzip()) });
let h = null, iDate, iHome, iAway, iHm, iAm;
for await (const line of rl) {
  const cols = line.split(',').map(s => s.replace(/^"|"$/g, ''));
  if (!h) {
    h = cols;
    iDate = h.indexOf('date'); iHome = h.indexOf('home_club_name'); iAway = h.indexOf('away_club_name');
    iHm = h.indexOf('home_club_manager_name'); iAm = h.indexOf('away_club_manager_name');
    continue;
  }
  const dt = cols[iDate];
  if (!dt || dt < '2026-01-01') continue;
  for (const [cn, mn] of [[cols[iHome], cols[iHm]], [cols[iAway], cols[iAm]]]) {
    if (!cn || !mn) continue;
    const cnn = norm(cn);
    for (const t of targets) {
      if (cnn.includes(t)) {
        const cur = latest.get(t);
        if (!cur || dt > cur.dt) latest.set(t, { dt, club: cn, manager: mn });
      }
    }
  }
}
console.log('=== TM 2026 MANAGERS FOUND ===');
for (const [k, v] of [...latest.entries()].sort()) console.log(`  ${k}: ${v.manager} (${v.club}, ${v.dt})`);

// 2. Also query Wikipedia/Wikidata via SPARQL for South American & European clubs
const wdClubs = [
  { id: 'abdullah-balci-tr', label: 'Beşiktaş J.K.' },
  { id: 'andres-bernedo-cl', label: 'Colo-Colo' },
  { id: 'aaron-benitez-cl', label: 'Club Deportivo Universidad Católica' },
  { id: 'adrian-bastias-cl', label: 'Club Universidad de Chile' },
  { id: 'alvaro-baldomar-bo', label: 'Club Bolívar' },
  { id: 'angelo-barba-pe', label: 'Alianza Lima' },
  { id: 'andy-bolivar-pe', label: 'Universitario de Deportes' },
  { id: 'aquilino-baruja-py', label: 'Club Cerro Porteño' },
  { id: 'alcides-barro-py', label: 'Club Olimpia' },
  { id: 'abner-borre-co', label: 'Deportivo Cali' },
  { id: 'adalid-ballivian-bo', label: 'The Strongest' },
  { id: 'aron-boyer-ve', label: 'Deportivo Táchira F.C.' },
  { id: 'arijon-bungart-de', label: 'Hannover 96' },
  { id: 'adam-bates-sc', label: 'Aberdeen F.C.' }
];
const ua = 'OpenPatch/0.5 (https://github.com/arturorestes/OpenPatch)';
console.log('=== WIKIPEDIA INFOBOX MANAGERS ===');
for (const c of wdClubs) {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(c.label)}&prop=revisions&rvprop=content&rvslots=main&format=json`;
    const r = await fetch(url, { headers: { 'User-Agent': ua } });
    const d = await r.json();
    const p = Object.values(d?.query?.pages || {})[0];
    const txt = p?.revisions?.[0]?.slots?.main?.['*'] || '';
    const m = txt.match(/\|\s*(?:manager|head\s*coach|coach)\s*=\s*(?:\[\[([^|\]]+)(?:\|([^\]]+))?\]\]|([^\n<|{]+))/i);
    const mgr = m ? (m[2] || m[1] || m[3] || '').replace(/<!--.*?-->/g, '').trim() : 'NOT_FOUND';
    console.log(`  ${c.id} (${c.label}) -> ${mgr}`);
  } catch (e) {
    console.log(`  ${c.id} ERR: ${e.message}`);
  }
  await new Promise(r => setTimeout(r, 200));
}
