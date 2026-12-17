import fs from 'fs';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;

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

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const players = JSON.parse(fs.readFileSync(`${DATA}/ultimate_players.json`, 'utf8'));
const allP = JSON.parse(fs.readFileSync(`${DATA}/all_players.json`, 'utf8').replace(/^\uFEFF/, ''));
const pMeta = new Map(allP.map(p => [p.id, p]));

const tmLines = fs.readFileSync(`${DATA}/ext/player_profiles.csv`, 'utf8').split(/\r?\n/);
const tmImgByNameDob = new Map();
for (let i = 1; i < tmLines.length; i++) {
  if (!tmLines[i]) continue;
  const cols = parseCSVLine(tmLines[i]);
  const name = (cols[2] || '').replace(/\s*\(\d+\)\s*$/, '').trim();
  const img = cols[3] || '';
  const dob = (cols[5] || '').slice(0, 10);
  if (img && img.startsWith('http') && !img.includes('default.jpg') && dob.length === 10) {
    // Use portrait/big or portrait/header
    tmImgByNameDob.set(`${norm(name)}|${dob}`, img);
  }
}

const faceTargets = [];
for (const p of players) {
  const m = pMeta.get(p.id);
  if (!m) continue;
  const k = `${norm(p.real_name)}|${m.birth_date || ''}`;
  const img = tmImgByNameDob.get(k);
  if (img) {
    faceTargets.push({
      id: p.id,
      real_name: p.real_name,
      club_id: m.club_id,
      ca: m.current_ability || 0,
      url: img,
    });
  }
}

faceTargets.sort((a, b) => b.ca - a.ca);

console.log(`Total matched players with real portrait URL: ${faceTargets.length}`);
console.log(`  CA >= 75: ${faceTargets.filter(x => x.ca >= 75).length}`);
console.log(`  CA >= 70: ${faceTargets.filter(x => x.ca >= 70).length}`);
console.log(`  CA >= 65: ${faceTargets.filter(x => x.ca >= 65).length}`);
console.log(`  CA >= 60: ${faceTargets.filter(x => x.ca >= 60).length}`);
console.log(`Sample top 5:`);
for (const x of faceTargets.slice(0, 5)) console.log(`  ${x.real_name} (CA ${Math.round(x.ca)}) -> ${x.url}`);

fs.writeFileSync(`${DATA}/face_targets.json`, JSON.stringify(faceTargets, null, 2));
