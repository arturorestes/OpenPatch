import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

const unren = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
  ATTACH DATABASE '${ROOT}/data/base.db' AS base;
  SELECT d.id, d.display_name, d.birth_date, d.f_id, d.club_id
  FROM main.players d JOIN base.players b ON b.id = d.id
  WHERE d.display_name = b.display_name AND d.f_id IS NOT NULL;
`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

const byFid = new Map(unren.map(p => [String(p.f_id), p]));
console.log('Unrenamed players with f_id:', byFid.size);

const lines = fs.readFileSync(`${ROOT}/data/ext/fm24_players.csv`, 'utf8').split(/\r?\n/);
console.log('FM24 CSV rows:', lines.length - 1);

let matched = 0, dobMatched = 0;
const sample = [];
for (let i = 1; i < lines.length; i++) {
  const line = lines[i];
  if (!line) continue;
  const parts = line.split(',');
  const uid = parts[1];
  if (!byFid.has(uid)) continue;
  const p = byFid.get(uid);
  const name = (parts[2] || '').replace(/^"|"$/g, '').trim();
  const dobRaw = (parts[4] || '').trim();
  const dm = dobRaw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const dob = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : '';
  matched++;
  if (!dob || !p.birth_date || dob === p.birth_date) {
    dobMatched++;
    if (sample.length < 15) sample.push(`${p.display_name} -> ${name} (${p.birth_date}, fid=${uid})`);
  }
}
console.log('Exact f_id matches:', matched, '| With exact DOB verified:', dobMatched);
console.log('Sample:');
for (const s of sample) console.log(' ', s);
