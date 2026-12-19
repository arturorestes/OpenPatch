import fs from 'fs';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const FM27 = `${ROOT}/data/ext/fm27`;
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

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

async function main() {
  // 1. Clubs
  const ourClubs = q(DB, 'SELECT id, name, f_id, founded FROM clubs;');
  const clubByFid = new Map(ourClubs.filter(c => c.f_id).map(c => [String(c.f_id), c]));

  let cRows = 0, cFidHits = 0;
  const rlC = readline.createInterface({ input: fs.createReadStream(`${FM27}/clubes_completo.csv`, 'utf8'), crlfDelay: Infinity });
  let hC = null;
  for await (const line of rlC) {
    if (!line) continue;
    if (!hC) { hC = parseCSVLine(line); continue; }
    cRows++;
    const uid = line.slice(0, line.indexOf(','));
    if (clubByFid.has(uid)) cFidHits++;
  }
  console.log(`FM27 clubes_completo.csv: ${cRows.toLocaleString()} clubs | Exact f_id matches in OpenPatch: ${cFidHits} / ${clubByFid.size}`);

  // 2. Players
  const baseP = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const ourPlayers = q(DB, 'SELECT id, display_name, birth_date, club_id, f_id, contract_end_date FROM players;');
  const plByFid = new Map(ourPlayers.filter(p => p.f_id).map(p => [String(p.f_id), p]));

  let pRows = 0, pFidHits = 0, pTransferDiffs = 0, pUnrenamedHits = 0, pContractUpdates = 0;
  const tipos = {};
  const sampleTransfers = [];
  const rlP = readline.createInterface({ input: fs.createReadStream(`${FM27}/jogadores.csv`, 'utf8'), crlfDelay: Infinity });
  let hP = null, iUid, iTipo, iNome, iComum, iDob, iClubeUid, iClubeCurto, iContFim;
  for await (const line of rlP) {
    if (!line) continue;
    if (!hP) {
      hP = parseCSVLine(line.replace(/^\uFEFF/, ''));
      iUid = hP.indexOf('uid');
      iTipo = hP.indexOf('tipo_registro');
      iNome = hP.indexOf('nome');
      iComum = hP.indexOf('nome_comum');
      iDob = hP.indexOf('nascimento');
      iClubeUid = hP.indexOf('clube_uid');
      iClubeCurto = hP.indexOf('clube_curto');
      iContFim = hP.indexOf('contrato_fim');
      continue;
    }
    pRows++;
    const cols = parseCSVLine(line);
    const tipo = cols[iTipo] || 'unknown';
    tipos[tipo] = (tipos[tipo] || 0) + 1;

    const uid = cols[iUid];
    const hit = plByFid.get(uid);
    if (!hit) continue;
    pFidHits++;
    if (baseP.get(hit.id) === hit.display_name) pUnrenamedHits++;
    const fmClubUid = cols[iClubeUid];
    const destClub = fmClubUid ? clubByFid.get(fmClubUid) : null;
    if (destClub && destClub.id !== hit.club_id) {
      pTransferDiffs++;
      if (sampleTransfers.length < 12) {
        sampleTransfers.push(`${hit.display_name} (${cols[iDob]}) -> ${destClub.name}`);
      }
    }
    if (cols[iContFim] && cols[iContFim] !== hit.contract_end_date) pContractUpdates++;
  }
  console.log(`FM27 jogadores.csv:       ${pRows.toLocaleString()} rows | tipos=${JSON.stringify(tipos)}`);
  console.log(`Exact f_id matches in OpenPatch: ${pFidHits.toLocaleString()} / ${plByFid.size.toLocaleString()} (${((pFidHits / plByFid.size) * 100).toFixed(1)}%)`);
  console.log(`  - Unrenamed players unlocked:       ${pUnrenamedHits}`);
  console.log(`  - New 2027 club transfers detected: ${pTransferDiffs.toLocaleString()}`);
  console.log(`  - Contract end-date updates:        ${pContractUpdates.toLocaleString()}`);
  console.log('Sample FM27 transfers:', sampleTransfers.join(' | '));
}

main().catch(console.error);
