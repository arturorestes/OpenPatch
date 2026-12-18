import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const SRC = fs.existsSync(`${ROOT}/data/tmp_crest_29/faltantes`)
  ? `${ROOT}/data/tmp_crest_29/faltantes`
  : 'D:/Users/artur.feijo/Downloads/faltantes';
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crest_29`;
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';

const MAP = [
  { file: 'AACoriSabba.png', id: 'popular-de-floriano-br', name: 'Cori-Sabbá' },
  { file: 'AADVitoriaT.png', id: 'vitoria-de-santo-antao-metropolitano-br', name: 'Vitória das Tabocas' },
  { file: 'Academia_del_Balompié_Boliviano.svg.webp', id: 'arboleda-de-boquero-belmiro-bo', name: 'ABB' },
  { file: 'Forte Rio Bananal.png', id: 'castelo-popular-br', name: 'Forte Rio Bananal' },
  { file: 'SCCapixaba.png', id: 'nacional-de-vila-velha-br', name: 'Capixaba' }
];

async function inspectAlpha(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 256 * 1024 }
  );
  let transp = 0;
  for (let i = 3; i < stdout.length; i += 4) if (stdout[i] < 240) transp++;
  const idx = (x, y) => (y * 32 + x) * 4;
  const corners = [idx(0, 0), idx(31, 0), idx(0, 31), idx(31, 31)].map(i => ({
    r: stdout[i], g: stdout[i + 1], b: stdout[i + 2], a: stdout[i + 3]
  }));
  const opaqueCorners = corners.filter(c => c.a > 200).length;
  return { transpPct: Math.round((transp / 1024) * 100), opaqueCorners, corners };
}

async function run() {
  console.log(`Reading 5 crests from: ${SRC}`);
  for (const item of MAP) {
    const srcPath = `${SRC}/${item.file}`;
    if (!fs.existsSync(srcPath)) {
      console.log(`[MISSING] ${srcPath}`);
      continue;
    }
    const tmpPng = `${TMP_DIR}/final5_${item.id}.png`;
    const outWebp = `${OUT_DIR}/${item.id}.webp`;

    await execFileAsync(FFMPEG, [
      '-y', '-loglevel', 'error', '-i', srcPath,
      '-vf', 'scale=256:256:force_original_aspect_ratio=decrease',
      '-frames:v', '1', tmpPng
    ]);

    const check = await inspectAlpha(tmpPng);
    console.log(`${item.id} (${item.name}): transp=${check.transpPct}%, opaqueCorners=${check.opaqueCorners}/4`);

    if (check.opaqueCorners <= 1 && check.transpPct >= 5) {
      await execFileAsync(CWEBP, ['-q', '85', '-m', '6', '-quiet', tmpPng, '-o', outWebp]);
      console.log(`  -> SAVED ${outWebp} (${fs.statSync(outWebp).size} B)`);
    } else {
      console.log(`  -> NOT SAVED (opaque background detected: ${JSON.stringify(check.corners)})`);
    }
  }

  const total = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp')).length;
  console.log(`\nTotal crests in assets/clubs/: ${total}`);
}

run().catch(console.error);
