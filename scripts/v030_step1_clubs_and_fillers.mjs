import fs from 'fs';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DB = `${ROOT}/out/database.db`;
const BASE_DB = `${ROOT}/data/base.db`;
const OUT_DIR = `${ROOT}/data/v030_patches`;
const TMP = `${ROOT}/data/tmp_v030_crests`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const SQLITE3 = 'H:/msys64/ucrt64/bin/sqlite3.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function q(db, sql) {
  return JSON.parse(execFileSync(SQLITE3, ['-json', db, sql], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }));
}

// 1. Club + transparent crest pairs flagged in the 2026-12-18 audit
const clubFixes = [
  { id: 'alvinegro-de-natal-br', real_name: 'América-RN', so: '2016' },
  { id: 'esporte-clube-arapiraca-br', real_name: 'CSA', so: '2010' },
  { id: 'atletico-arapiraca-br', real_name: 'ASA', so: '21857' },
  { id: 'rio-branco-nacional-br', real_name: 'Vasco-AC', so: '34008' },
  { id: 'palmeira-dos-indios-nacional-br', real_name: 'CSE', so: '149129' },
  { id: 'atletico-aracaju-br', real_name: 'Falcon', so: '378283' },
  { id: 'esporte-clube-rio-de-janeiro-br', real_name: 'Madureira', so: '2019' },
  { id: 'atletico-rio-de-janeiro-br', real_name: 'America-RJ', so: '2007' },
  { id: 'associacao-brasilia-br', real_name: 'Capital-DF', so: '299271' },
  { id: 'dorado-laguna-cl', real_name: 'Deportes Limache', so: '382192' },
  { id: 'azul-del-sur-hn', real_name: 'Motagua', so: '5511' },
  { id: 'cd-real-terraalta-bo', real_name: 'Real Tomayapo', so: '369546' },
  { id: 'belmiro-sc-ve', real_name: 'Angostura', so: '253263' },
  { id: 'yufalujo-fc-ve', real_name: 'Yaracuyanos', so: '46610' },
];

async function hasAlpha(filePath) {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG, ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 }
    );
    if (stdout.length < 32 * 32 * 4) return false;
    let t = 0;
    for (let i = 3; i < stdout.length; i += 4) if (stdout[i] < 240) t++;
    return t >= 20;
  } catch { return false; }
}

async function main() {
  // Check existing names to avoid duplicates before adding clubFixes
  const curClubs = q(DB, 'SELECT id, name, nation_id, s_id FROM clubs;');
  const byNatName = new Map(curClubs.map(c => [`${c.nation_id}|${c.name.toLowerCase()}`, c.id]));
  const curById = new Map(curClubs.map(c => [c.id, c]));

  const safeClubPatches = [];
  let crestsUpdated = 0;

  for (const fx of clubFixes) {
    const cur = curById.get(fx.id);
    if (!cur) continue;
    const collision = byNatName.get(`${cur.nation_id}|${fx.real_name.toLowerCase()}`);
    if (collision && collision !== fx.id) {
      console.log(`  [SKIP DUP] ${fx.id} -> "${fx.real_name}" already used by ${collision}`);
      continue;
    }
    safeClubPatches.push({ id: fx.id, real_name: fx.real_name });
    byNatName.set(`${cur.nation_id}|${fx.real_name.toLowerCase()}`, fx.id);

    // Try SofaScore transparent crest
    const urls = [];
    if (fx.so) urls.push(`https://img.sofascore.com/api/v1/team/${fx.so}/image`);
    if (cur.s_id) urls.push(`https://img.sofascore.com/api/v1/team/${cur.s_id}/image`);
    for (const u of [...new Set(urls)]) {
      try {
        const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 800) continue;
        const tmpIn = `${TMP}/in_${fx.id}.png`;
        const tmpOut = `${TMP}/out_${fx.id}.png`;
        fs.writeFileSync(tmpIn, buf);
        if (await hasAlpha(tmpIn)) {
          await execFileAsync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmpIn, '-vf', 'scale=192:192:force_original_aspect_ratio=decrease', '-frames:v', '1', tmpOut]);
          await execFileAsync(CWEBP, ['-q', '78', '-m', '6', '-quiet', tmpOut, '-o', `${ROOT}/assets/clubs/${fx.id}.webp`]);
          crestsUpdated++;
          console.log(`  [CREST+NAME] ${fx.id} -> ${fx.real_name} (${u})`);
          fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut);
          break;
        }
        fs.unlinkSync(tmpIn);
      } catch {}
    }
  }

  fs.writeFileSync(`${OUT_DIR}/clubs_v030_patch.json`, JSON.stringify(safeClubPatches, null, 2));
  console.log(`\nClub name patches saved: ${safeClubPatches.length} | Transparent crests updated: ${crestsUpdated}`);

  // 2. Identify safe fictional quality-player-* fillers to remove:
  //    - ONLY unrenamed quality-player-* (name == base.db name)
  //    - AND either free agents (club_id IS NULL) OR in a club that ALREADY has >= 20 real non-filler players!
  const baseP = new Map(q(BASE_DB, 'SELECT id, display_name FROM players;').map(p => [p.id, p.display_name]));
  const allP = q(DB, 'SELECT id, display_name, club_id FROM players;');

  const realCountByClub = new Map();
  for (const p of allP) {
    if (!p.club_id) continue;
    const isFiller = p.id.startsWith('quality-player-') && baseP.get(p.id) === p.display_name;
    if (!isFiller) realCountByClub.set(p.club_id, (realCountByClub.get(p.club_id) || 0) + 1);
  }

  const fillersToDelete = [];
  for (const p of allP) {
    const isUnrenamedFiller = p.id.startsWith('quality-player-') && baseP.get(p.id) === p.display_name;
    if (!isUnrenamedFiller) continue;
    if (!p.club_id || (realCountByClub.get(p.club_id) || 0) >= 20) {
      fillersToDelete.push({ id: p.id, club_id: p.club_id });
    }
  }

  fs.writeFileSync(`${OUT_DIR}/fillers_v030_delete.json`, JSON.stringify(fillersToDelete, null, 2));
  console.log(`Safe fictional quality-player-* fillers queued for deletion: ${fillersToDelete.length}`);
}

main().catch(console.error);
