import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function inspectFsim(fsimPath, label) {
  const ps = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead('${fsimPath}')
$m = $z.GetEntry('manifest.json')
$sr = New-Object System.IO.StreamReader($m.Open())
$mj = $sr.ReadToEnd(); $sr.Close()
$entries = @($z.Entries | ForEach-Object { $_.FullName })
$z.Dispose()
@{ manifest = $mj; count = $entries.Count; entries = $entries } | ConvertTo-Json -Depth 3 -Compress
`;
  const raw = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  const obj = JSON.parse(raw);
  console.log(`\n=== ${label} (${obj.count} entries) ===`);
  console.log('manifest:', obj.manifest.replace(/\s+/g, ' ').slice(0, 500));
  const nonAscii = obj.entries.filter(e => /[^\x20-\x7E]/.test(e));
  console.log('Non-ASCII entry names:', nonAscii.length, nonAscii.slice(0, 5));
  const backslashes = obj.entries.filter(e => e.includes('\\'));
  console.log('Backslash entry names:', backslashes.length);
  return obj.entries;
}

const opEntries = inspectFsim('D:/Users/artur.feijo/Documents/OpenPatch v0.1 Beta.fsim', 'OpenPatch v0.1 Beta');
inspectFsim('H:/Downloads/lucsfn-v2.0.fsim', 'lucsfn-v2.0');
inspectFsim('H:/Downloads/FootSim-Real-1.0.0.fsim', 'FootSim-Real-1.0.0');

// Check for ORPHAN asset files in OpenPatch (files whose ID does NOT exist in out/database.db!)
function getIds(tbl) {
  return new Set(JSON.parse(execFileSync(SQLITE3, ['-json', `${ROOT}/out/database.db`, `SELECT id FROM ${tbl};`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).map(r => r.id));
}
const dbIds = {
  clubs: getIds('clubs'),
  competitions: getIds('competitions'),
  sponsors: getIds('sponsors'),
  nations: getIds('nations'),
  stadiums: getIds('stadiums'),
  players: getIds('players'),
  managers: getIds('managers'),
  referees: getIds('referees'),
};

console.log('\n=== CHECKING ORPHAN ASSETS IN OPENPATCH ===');
const orphansByCat = {};
for (const e of opEntries) {
  const m = e.match(/^assets\/([^/]+)\/(.+)\.webp$/);
  if (!m) continue;
  const [, cat, id] = m;
  if (!dbIds[cat] || !dbIds[cat].has(id)) {
    if (!orphansByCat[cat]) orphansByCat[cat] = [];
    orphansByCat[cat].push(id);
  }
}
for (const [cat, arr] of Object.entries(orphansByCat)) {
  console.log(`  ORPHAN in ${cat}: ${arr.length} -> ${arr.slice(0, 10).join(', ')}`);
}
if (Object.keys(orphansByCat).length === 0) console.log('  0 orphan assets!');
