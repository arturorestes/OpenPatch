#!/usr/bin/env node
/**
 * OpenPatch v0.4.0 — Extrator & Calibrador de Jovens Promessas do FM27 -> FootSim
 * Gera data/v040_patches/fm27_youngsters_insert.json com 0 duplicatas e escala calibrada.
 */
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const FM27_PL = `${ROOT}/data/ext/fm27/jogadores.csv`;
const OUT_DIR = `${ROOT}/data/v040_patches`;
const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
fs.mkdirSync(OUT_DIR, { recursive: true });

const MAX_TOTAL = parseInt(process.argv[2] || '1800', 10);
const MAX_PER_CLUB = 5;

function q(sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', DB, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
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

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function effPA(pa) {
  if (pa > 0) return pa;
  const map = { '-10': 185, '-95': 175, '-9': 165, '-85': 155, '-8': 145, '-75': 135, '-7': 125, '-65': 115, '-6': 105 };
  return map[String(pa)] || 90;
}

function cleanShortName(comum, primeiro, sobrenome, nome) {
  if (comum && comum.trim().length >= 2) return comum.trim();
  const p = (primeiro || '').trim().split(/\s+/)[0] || '';
  const s = (sobrenome || '').trim();
  if (p && s) {
    // If sobrenome has 2 words (Spanish/Portuguese), keep first surname unless particle (de/da/do/dos/das/van/del)
    const stoks = s.split(/\s+/);
    if (stoks.length >= 2 && !['de', 'da', 'do', 'dos', 'das', 'del', 'di', 'van', 'von', 'el', 'al'].includes(stoks[0].toLowerCase())) {
      return `${p} ${stoks[0]}`.trim();
    }
    return `${p} ${s}`.trim();
  }
  return (nome || '').trim();
}

// Map FM27 nation name -> FootSim nation_id
const NATION_ALIAS = {
  england: 'uk', scotland: 'sc', wales: 'wa', 'northern ireland': 'ni',
  'united states': 'us', 'korea republic': 'kr', 'south korea': 'kr', 'ivory coast': 'ci',
  "cote d'ivoire": 'ci', 'czech republic': 'cz', czechia: 'cz', 'republic of ireland': 'ie',
  ireland: 'ie', 'turkey': 'tr', turkiye: 'tr', 'bosnia and herzegovina': 'ba',
  'north macedonia': 'mk', georgia: 'ge_nat', niger: 'ne_nat', nicaragua: 'ni_ca',
  'dr congo': 'cd', 'cape verde': 'cv', 'guinea-bissau': 'gw', 'china pr': 'cn',
  'holland': 'nl', 'netherlands': 'nl', 'russia': 'ru', 'ukraine': 'ua', 'usa': 'us',
};

function makeFaceRecipe(seed) {
  const f = (n, mod) => String((Math.abs(seed * 31 + n * 17) % mod) + 1).padStart(3, '0');
  const skins = ['fair', 'light', 'medium', 'tan', 'brown', 'dark'];
  const hairs = ['black', 'brown', 'dark-brown', 'blonde'];
  const eyes = ['brown', 'dark-brown', 'hazel', 'blue', 'green'];
  return JSON.stringify({
    version: 1,
    face: `face-${f(1, 5)}`,
    eye: `eye-${f(2, 8)}`,
    eyebrow: `eyebrows-${f(3, 5)}`,
    nose: `nose-${f(4, 5)}`,
    mouth: `mouth-${f(5, 5)}`,
    hair: `hair-${f(6, 12)}`,
    facialHair: 'facial-hair-001',
    skinToneId: skins[seed % skins.length],
    hairColorId: hairs[seed % hairs.length],
    eyeColorId: eyes[seed % eyes.length],
  });
}

async function main() {
  const ourClubs = q('SELECT id, name, nation_id, f_id, reputation FROM clubs WHERE f_id IS NOT NULL;');
  const clubByFid = new Map(ourClubs.map(c => [String(c.f_id), c]));

  const nations = q('SELECT id, name FROM nations;');
  const nationByName = new Map();
  for (const n of nations) nationByName.set(norm(n.name), n.id);
  const validNationIds = new Set(nations.map(n => n.id));

  const ourPlayers = q('SELECT id, display_name, birth_date, nation_id, club_id, f_id FROM players;');
  const existingFids = new Set(ourPlayers.filter(p => p.f_id).map(p => String(p.f_id)));
  const existingClubDob = new Set(ourPlayers.filter(p => p.club_id && p.birth_date).map(p => `${p.club_id}|${p.birth_date}`));
  const existingDobNatTokens = new Map();
  for (const p of ourPlayers) {
    if (!p.birth_date || !p.nation_id) continue;
    const k = `${p.birth_date}|${p.nation_id}`;
    if (!existingDobNatTokens.has(k)) existingDobNatTokens.set(k, []);
    existingDobNatTokens.get(k).push(norm(p.display_name).split(' ').filter(t => t.length >= 3));
  }

  const candidates = [];
  const rl = readline.createInterface({ input: fs.createReadStream(FM27_PL, 'utf8'), crlfDelay: Infinity });
  let hdr = null, idx = {};

  for await (const rawLine of rl) {
    if (!rawLine) continue;
    if (!hdr) {
      hdr = parseCSVLine(rawLine.replace(/^\uFEFF/, ''));
      hdr.forEach((h, i) => { idx[h] = i; });
      continue;
    }
    const cols = parseCSVLine(rawLine);
    const dob = (cols[idx.nascimento] || '').slice(0, 10);
    if (!dob || dob < '2006-01-01' || dob > '2010-12-31') continue;

    const club = clubByFid.get(cols[idx.clube_uid]);
    if (!club) continue;

    const uid = cols[idx.uid];
    if (existingFids.has(uid)) continue;

    const ca = parseInt(cols[idx.capacidade_atual] || '0', 10);
    const pa = parseInt(cols[idx.potencial] || '0', 10);
    const epa = effPA(pa);

    // Filter to genuine high-potential youngsters & top prospects
    const isBr = club.nation_id === 'br';
    const qualifies = isBr
      ? (epa >= 120 || ca >= 80 || pa <= -7)
      : (epa >= 135 || ca >= 92 || pa <= -75);
    if (!qualifies) continue;

    // Anti-duplicate guard #1: exact same club + exact same birth_date
    if (existingClubDob.has(`${club.id}|${dob}`)) continue;

    // Resolve FootSim nation_id
    const natNorm = norm(cols[idx.nacao]);
    let natId = NATION_ALIAS[natNorm] || nationByName.get(natNorm) || club.nation_id;
    if (!validNationIds.has(natId)) natId = club.nation_id;

    const displayName = cleanShortName(cols[idx.nome_comum], cols[idx.primeiro_nome], cols[idx.sobrenome], cols[idx.nome]);
    if (!displayName || displayName.length < 2) continue;

    // Anti-duplicate guard #2: same birth_date + nation_id + ANY shared name token (>= 3 chars)
    const nameToks = norm(cols[idx.nome] + ' ' + displayName).split(' ').filter(t => t.length >= 3);
    const existingPeers = existingDobNatTokens.get(`${dob}|${natId}`) || [];
    const collides = existingPeers.some(peerToks => peerToks.some(pt => nameToks.includes(pt)));
    if (collides) continue;

    // Determine primary position
    const posScores = [
      ['GK', parseInt(cols[idx.pos_Pgoa] || '0', 10)],
      ['CB', Math.max(parseInt(cols[idx.pos_Pdce] || '0', 10), parseInt(cols[idx.pos_Pswe] || '0', 10))],
      ['FB', Math.max(parseInt(cols[idx.pos_Pdls] || '0', 10), parseInt(cols[idx.pos_Pdrs] || '0', 10), parseInt(cols[idx.pos_Pwbl] || '0', 10), parseInt(cols[idx.pos_Pwbr] || '0', 10))],
      ['DM', parseInt(cols[idx.pos_Pdmc] || '0', 10)],
      ['CM', parseInt(cols[idx.pos_Pmce] || '0', 10)],
      ['WM', Math.max(parseInt(cols[idx.pos_Pmls] || '0', 10), parseInt(cols[idx.pos_Pmrs] || '0', 10))],
      ['AM', parseInt(cols[idx.pos_Pamc] || '0', 10)],
      ['WG', Math.max(parseInt(cols[idx.pos_Paml] || '0', 10), parseInt(cols[idx.pos_Pamr] || '0', 10))],
      ['ST', parseInt(cols[idx.pos_Pace] || '0', 10)],
    ].sort((a, b) => b[1] - a[1]);
    const pos = posScores[0][1] > 0 ? posScores[0][0] : 'CM';

    // Calibrate FootSim CA & projection_peak
    const fsCa = Number(clamp((ca > 20 ? ca : 65) * 0.56, 40, 82).toFixed(2));
    const fsPeak = Number(clamp(epa * 0.56, fsCa + 6, 95).toFixed(2));

    // Convert FM 1-20 attributes (fallback to fsCa-calibrated if 0)
    const fmAttr = (k) => {
      const v = parseInt(cols[idx[k]] || '0', 10);
      return v > 0 ? clamp(Math.round(v * 4.6), 25, 95) : null;
    };
    const avgAttr = (keys, bias = 0) => {
      const vals = keys.map(fmAttr).filter(v => v !== null);
      if (vals.length > 0) return clamp(Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), 25, 95);
      return clamp(Math.round(fsCa + bias), 30, 88);
    };

    const lf = parseInt(cols[idx['attr_Left Foot']] || '0', 10);
    const rf = parseInt(cols[idx['attr_Right Foot']] || '0', 10);
    const foot = (lf >= 15 && rf >= 15) ? 'both' : (lf > rf ? 'left' : 'right');

    const isGk = pos === 'GK';
    const contFim = /^\d{4}-\d{2}-\d{2}$/.test(cols[idx.contrato_fim] || '') ? cols[idx.contrato_fim].slice(0, 10) : '2029-06-30';
    const wageGbp = parseInt(cols[idx.salario_semanal_gbp] || '0', 10);
    const salary = wageGbp > 0 ? clamp(wageGbp, 500, 80000) : clamp(Math.round(fsCa * 120), 1000, 18000);

    candidates.push({
      score: epa * 1.4 + ca + (isBr ? 15 : 0) + (club.reputation || 0) * 0.2,
      club_name: club.name,
      fm_ca: ca,
      fm_pa: pa,
      row: {
        id: `fm27-${uid}-${natId}`,
        display_name: displayName,
        birth_date: dob,
        nation_id: natId,
        current_ability: fsCa,
        primary_position_id: pos,
        primary_effectiveness: 100,
        preferred_foot: foot,
        attr_goalkeeping: isGk ? avgAttr(['attr_Handling', 'attr_Reflexes', 'attr_Aerial Reach']) : null,
        attr_tackling: isGk ? null : avgAttr(['attr_Tackling', 'attr_Marking'], pos === 'CB' || pos === 'DM' ? 4 : -6),
        attr_physical: isGk ? null : avgAttr(['attr_Strength', 'attr_Stamina', 'attr_Balance', 'attr_Jumping Reach'], 0),
        attr_positioning: null,
        attr_pace: isGk ? null : avgAttr(['attr_Pace', 'attr_Acceleration', 'attr_Agility'], pos === 'WG' || pos === 'ST' ? 5 : 0),
        attr_passing: isGk ? null : avgAttr(['attr_Passing', 'attr_Vision', 'attr_Crossing'], pos === 'CM' || pos === 'AM' ? 4 : 0),
        attr_technique: isGk ? null : avgAttr(['attr_Technique', 'attr_First Touch', 'attr_Dribbling', 'attr_Flair'], 2),
        attr_finishing: isGk ? null : avgAttr(['attr_Finishing', 'attr_Long Shots', 'attr_Off The Ball'], pos === 'ST' ? 6 : -6),
        club_id: club.id,
        contract_salary: salary,
        contract_end_date: contFim,
        reputation: clamp(Math.round(fsCa / 20), 1, 5),
        photo: '__generated__',
        f_id: parseInt(uid, 10),
        attr_gk_reflexes: isGk ? avgAttr(['attr_Reflexes']) : null,
        attr_gk_positioning: isGk ? avgAttr(['attr_Positioning', 'attr_Anticipation']) : null,
        attr_gk_handling: isGk ? avgAttr(['attr_Handling']) : null,
        attr_gk_agility: isGk ? avgAttr(['attr_Agility']) : null,
        attr_gk_command: isGk ? avgAttr(['attr_Command Of Area', 'attr_Communication']) : null,
        attr_gk_distribution: isGk ? avgAttr(['attr_Kicking', 'attr_Throwing', 'attr_Passing']) : null,
        height_cm: isGk ? 187 : (pos === 'CB' ? 185 : 178),
        weight_kg: isGk ? 80 : (pos === 'CB' ? 78 : 71),
        projection_peak: fsPeak,
        face_recipe: makeFaceRecipe(parseInt(uid, 10) || 12345),
      }
    });
  }

  // Sort by wonderkid score descending, enforce max 5 per club and MAX_TOTAL
  candidates.sort((a, b) => b.score - a.score);
  const perClub = new Map();
  const picked = [];
  const pickedTriples = new Set();

  for (const c of candidates) {
    if (picked.length >= MAX_TOTAL) break;
    const cid = c.row.club_id;
    if ((perClub.get(cid) || 0) >= MAX_PER_CLUB) continue;
    const tr = `${norm(c.row.display_name)}|${c.row.birth_date}|${cid}`;
    if (pickedTriples.has(tr)) continue;
    pickedTriples.add(tr);
    perClub.set(cid, (perClub.get(cid) || 0) + 1);
    picked.push(c);
  }

  fs.writeFileSync(`${OUT_DIR}/fm27_youngsters_insert.json`, JSON.stringify(picked.map(x => x.row), null, 2));
  const brCount = picked.filter(x => x.row.nation_id === 'br').length;
  console.log(`=== FM27 YOUNGSTERS EXTRACTED ===`);
  console.log(`Qualified non-duplicate candidates: ${candidates.length.toLocaleString()}`);
  console.log(`Selected for OpenPatch v0.4.0:      ${picked.length.toLocaleString()} (Brazilian: ${brCount}, Clubs enriched: ${perClub.size})`);
  console.log('\nTop 20 Wonderkids Added:');
  for (const x of picked.slice(0, 20)) {
    console.log(`  [${x.row.nation_id}] ${x.row.display_name.padEnd(24)} (${x.row.birth_date}, ${x.row.primary_position_id}) | ${x.club_name.padEnd(22)} | FM CA=${x.fm_ca} PA=${x.fm_pa} -> FS CA=${x.row.current_ability} Peak=${x.row.projection_peak}`);
  }
}

main().catch(console.error);
