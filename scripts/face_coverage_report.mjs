import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

const hasPl = new Set(fs.readdirSync(`${ROOT}/assets/players_ea`).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));
const hasMg = new Set(fs.readdirSync(`${ROOT}/assets/managers_studio`).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')));

const players = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
  ATTACH DATABASE '${ROOT}/data/base.db' AS base;
  SELECT d.id, d.current_ability AS ca, d.club_id,
         CASE WHEN d.display_name != b.display_name THEN 1 ELSE 0 END AS is_renamed,
         CASE WHEN d.f_id IS NOT NULL OR d.s_id IS NOT NULL THEN 1 ELSE 0 END AS has_ext_id
  FROM main.players d JOIN base.players b ON b.id = d.id;
`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

const managers = JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `
  ATTACH DATABASE '${ROOT}/data/base.db' AS base;
  SELECT d.id, d.reputation,
         CASE WHEN d.display_name != b.display_name THEN 1 ELSE 0 END AS is_renamed
  FROM main.managers d JOIN base.managers b ON b.id = d.id;
`], { encoding: 'utf8' }));

const stats = (arr, set) => {
  const withF = arr.filter(x => set.has(x.id)).length;
  return { total: arr.length, withFace: withF, missing: arr.length - withF, pct: ((withF / Math.max(arr.length, 1)) * 100).toFixed(1) + '%' };
};

console.log('=== JOGADORES ===');
console.log('Total no banco:          ', stats(players, hasPl));
console.log('Com f_id ou s_id (reais):', stats(players.filter(p => p.has_ext_id), hasPl));
console.log('Renomeados (reais):      ', stats(players.filter(p => p.is_renamed), hasPl));
console.log('CA >= 75:                ', stats(players.filter(p => p.ca >= 75), hasPl));
console.log('CA >= 70:                ', stats(players.filter(p => p.ca >= 70), hasPl));
console.log('CA >= 65:                ', stats(players.filter(p => p.ca >= 65), hasPl));
console.log('CA >= 60:                ', stats(players.filter(p => p.ca >= 60), hasPl));

console.log('\n=== TREINADORES ===');
console.log('Total no banco:          ', stats(managers, hasMg));
console.log('Renomeados (reais):      ', stats(managers.filter(m => m.is_renamed), hasMg));
