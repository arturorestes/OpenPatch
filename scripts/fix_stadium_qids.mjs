import fs from 'fs';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const UA = 'DreamPatchFootSim/0.9 (non-commercial personal project)';

function q(sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

async function resolveQids(qids) {
  const map = new Map();
  for (let i = 0; i < qids.length; i += 45) {
    const batch = qids.slice(i, i + 45);
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${batch.join('|')}&props=labels&format=json`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) continue;
    const data = await res.json();
    for (const [qid, ent] of Object.entries(data.entities || {})) {
      const labels = ent.labels || {};
      const pick = labels.pt?.value || labels['pt-br']?.value || labels.es?.value || labels.en?.value || labels.fr?.value || labels.de?.value || labels.it?.value || Object.values(labels)[0]?.value;
      if (pick) map.set(qid, pick);
    }
  }
  return map;
}

async function main() {
  const qidStads = q("SELECT id, name, city, nation_id FROM stadiums WHERE name GLOB 'Q[0-9]*';");
  const uniqueQids = [...new Set(qidStads.map(s => s.name))];
  console.log(`Found ${qidStads.length} stadium rows with ${uniqueQids.length} unique QIDs.`);
  const resolved = await resolveQids(uniqueQids);

  const patches = [];
  for (const s of qidStads) {
    const label = resolved.get(s.name);
    if (label) {
      patches.push({ id: s.id, real_name: label, old_name: s.name, nation_id: s.nation_id, city: s.city });
      console.log(`  [${s.nation_id}] ${s.id}: ${s.name} -> "${label}" (${s.city})`);
    } else {
      console.log(`  [UNRESOLVED] ${s.id}: ${s.name}`);
    }
  }

  // Also add manual fixes for weird English/fictional Brazilian stadium names we spotted
  const manualStads = [
    { id: 'estadio-municipal-de-macapa-br', real_name: 'Estádio Milton de Souza Corrêa (Zerão)' },
    { id: 'estadio-rubro-de-parintins-br', real_name: 'Estádio Francisco Garcia' },
    { id: 'estadio-municipal-de-paranoa-br', real_name: 'Estádio JK' },
  ];
  // Check Bahia's Campo de Pituá
  const pitua = q("SELECT id, name FROM stadiums WHERE name LIKE '%Pitu%' OR name LIKE '%Pitua%';");
  for (const p of pitua) {
    if (p.name === 'Campo de Pituá') {
      manualStads.push({ id: p.id, real_name: 'Estádio de Pituaçu' });
    }
  }
  for (const m of manualStads) {
    patches.push(m);
  }

  fs.mkdirSync(`${ROOT}/data/v09_patches`, { recursive: true });
  fs.writeFileSync(`${ROOT}/data/v09_patches/stadiums_v092_patch.json`, JSON.stringify(patches, null, 2));
  console.log(`\nSaved ${patches.length} stadium fixes to data/v09_patches/stadiums_v092_patch.json`);
}

main().catch(console.error);
