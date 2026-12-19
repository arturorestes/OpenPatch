#!/usr/bin/env node
/**
 * OpenPatch — Conversor Aberto FM27 CSV -> FootSim Patches
 *
 * Converte exportações CSV do Football Manager 2027 (base padrão ou updates comunitários)
 * em patches JSON auditáveis e 100% seguros para o OpenPatch (FootSim).
 *
 * Uso:
 *   node tools/fm27_to_footsim.mjs --fm27-dir data/ext/fm27 --out data/v031_patches [--apply-transfers] [--min-contract-start 2026-07-01]
 *
 * Idealização da comunidade: Jadir Júnior + mantenedores do OpenPatch.
 */
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';

function parseArgs(argv) {
  const opts = {
    fm27Dir: `${ROOT}/data/ext/fm27`,
    db: `${ROOT}/out/database.db`,
    baseDb: `${ROOT}/data/base.db`,
    outDir: `${ROOT}/data/v031_patches`,
    applyTransfers: false,
    minContractStart: '2026-07-01',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--fm27-dir' && argv[i + 1]) opts.fm27Dir = argv[++i];
    else if (a === '--db' && argv[i + 1]) opts.db = argv[++i];
    else if (a === '--base-db' && argv[i + 1]) opts.baseDb = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--apply-transfers') opts.applyTransfers = true;
    else if (a === '--min-contract-start' && argv[i + 1]) opts.minContractStart = argv[++i];
  }
  return opts;
}

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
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
  const opts = parseArgs(process.argv);
  const clubsCsv = path.join(opts.fm27Dir, 'clubes_completo.csv');
  const playersCsv = path.join(opts.fm27Dir, 'jogadores.csv');
  if (!fs.existsSync(clubsCsv) || !fs.existsSync(playersCsv)) {
    console.error(`Erro: arquivos clubes_completo.csv e jogadores.csv não encontrados em ${opts.fm27Dir}`);
    process.exit(1);
  }
  fs.mkdirSync(opts.outDir, { recursive: true });

  // 1. Index OpenPatch clubs by f_id
  const ourClubs = q(opts.db, 'SELECT id, name, nation_id, f_id FROM clubs;');
  const clubByFid = new Map(ourClubs.filter(c => c.f_id).map(c => [String(c.f_id), c]));

  // 2. Index OpenPatch players by f_id and by (norm(display_name) + birth_date)
  const baseP = new Map(q(opts.baseDb, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const ourPlayers = q(opts.db, 'SELECT id, display_name, birth_date, club_id, f_id, contract_end_date FROM players;');
  const plByFid = new Map(ourPlayers.filter(p => p.f_id).map(p => [String(p.f_id), p]));
  const usedTriples = new Set(ourPlayers.map(p => `${norm(p.display_name)}|${p.birth_date}|${p.club_id || ''}`));

  const namePatches = [];
  const contractPatches = [];
  const transferPatches = [];
  const seenPl = new Set();

  let scanned = 0, fidMatches = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(playersCsv, 'utf8'), crlfDelay: Infinity });
  let hdr = null, iUid, iNome, iComum, iDob, iClubeUid, iContIni, iContFim;

  for await (const rawLine of rl) {
    if (!rawLine) continue;
    if (!hdr) {
      hdr = parseCSVLine(rawLine.replace(/^\uFEFF/, ''));
      iUid = hdr.indexOf('uid');
      iNome = hdr.indexOf('nome');
      iComum = hdr.indexOf('nome_comum');
      iDob = hdr.indexOf('nascimento');
      iClubeUid = hdr.indexOf('clube_uid');
      iContIni = hdr.indexOf('contrato_inicio');
      iContFim = hdr.indexOf('contrato_fim');
      continue;
    }
    scanned++;
    const cols = parseCSVLine(rawLine);
    const uid = cols[iUid];
    const hit = plByFid.get(uid);
    if (!hit || seenPl.has(hit.id)) continue;
    seenPl.add(hit.id);
    fidMatches++;

    const fmDob = (cols[iDob] || '').slice(0, 10);
    // Safety guard: if both DOBs exist, require birth year within ±1 year
    if (fmDob && hit.birth_date && Math.abs(parseInt(fmDob.slice(0, 4), 10) - parseInt(hit.birth_date.slice(0, 4), 10)) > 1) {
      continue;
    }

    const bestName = (cols[iComum] || cols[iNome] || '').trim();
    const isUnrenamed = baseP.get(hit.id) === hit.display_name;
    if (isUnrenamed && bestName && bestName !== hit.display_name) {
      const triple = `${norm(bestName)}|${hit.birth_date}|${hit.club_id || ''}`;
      if (!usedTriples.has(triple)) {
        usedTriples.add(triple);
        namePatches.push({ id: hit.id, real_name: bestName, fm27_uid: uid });
      }
    }

    const contIni = (cols[iContIni] || '').slice(0, 10);
    const contFim = (cols[iContFim] || '').slice(0, 10);
    if (contFim && /^\d{4}-\d{2}-\d{2}$/.test(contFim) && contFim >= '2026-12-01' && contFim !== hit.contract_end_date) {
      contractPatches.push({ id: hit.id, contract_end_date: contFim, fm27_uid: uid });
    }

    if (opts.applyTransfers && contIni && contIni >= opts.minContractStart) {
      const destClub = cols[iClubeUid] ? clubByFid.get(cols[iClubeUid]) : null;
      if (destClub && destClub.id !== hit.club_id) {
        const destTriple = `${norm(hit.display_name)}|${hit.birth_date}|${destClub.id}`;
        if (!usedTriples.has(destTriple)) {
          usedTriples.add(destTriple);
          transferPatches.push({
            id: hit.id,
            display_name: hit.display_name,
            old_club_id: hit.club_id,
            new_club_id: destClub.id,
            new_club_name: destClub.name,
            contract_start: contIni,
            fm27_uid: uid
          });
        }
      }
    }
  }

  fs.writeFileSync(path.join(opts.outDir, 'fm27_names_patch.json'), JSON.stringify(namePatches, null, 2));
  fs.writeFileSync(path.join(opts.outDir, 'fm27_contracts_patch.json'), JSON.stringify(contractPatches, null, 2));
  if (opts.applyTransfers) {
    fs.writeFileSync(path.join(opts.outDir, 'fm27_transfers_patch.json'), JSON.stringify(transferPatches, null, 2));
  }

  console.log('=== FM27 -> FOOTSIM CONVERTER REPORT ===');
  console.log(`FM27 rows scanned:             ${scanned.toLocaleString()}`);
  console.log(`Exact f_id matches in OpenPatch: ${fidMatches.toLocaleString()}`);
  console.log(`New real player names:         +${namePatches.length}`);
  console.log(`Updated contract end dates:    +${contractPatches.length}`);
  if (opts.applyTransfers) {
    console.log(`Transfers (>= ${opts.minContractStart}): +${transferPatches.length}`);
  }
  console.log(`Output written to: ${opts.outDir}`);
}

main().catch(err => { console.error(err); process.exit(1); });
