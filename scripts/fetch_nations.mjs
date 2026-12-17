import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const nations = JSON.parse(fs.readFileSync(`${ROOT}/data/all_nations.json`, 'utf8').replace(/^\uFEFF/, ''));
const OUT_DIR = `${ROOT}/assets/nations`;
const TMP_DIR = `${ROOT}/data/tmp_nations`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const SPECIAL = {
  ge_nat: 'ge',
  ne_nat: 'ne',
  ni_ca: 'ni',
  uk: 'gb-eng',
  sc: 'gb-sct',
  wa: 'gb-wls',
  ni: 'gb-nir',
};

async function run() {
  let ok = 0, failed = [];
  let idx = 0;

  async function worker(wid) {
    while (true) {
      const i = idx++;
      if (i >= nations.length) break;
      const n = nations[i];
      const outPath = `${OUT_DIR}/${n.id}.webp`;
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 100) {
        ok++;
        continue;
      }
      const code = SPECIAL[n.id] || n.id.toLowerCase();
      const url = `https://flagcdn.com/w320/${code}.png`;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status} (${code})`);
        const buf = Buffer.from(await res.arrayBuffer());
        const tmp = `${TMP_DIR}/w${wid}_${n.id}.png`;
        fs.writeFileSync(tmp, buf);
        execFileSync(CWEBP, ['-q', '82', '-m', '6', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' });
        try { fs.unlinkSync(tmp); } catch {}
        ok++;
      } catch (e) {
        failed.push(`${n.id} (${n.name}): ${e.message}`);
      }
    }
  }

  await Promise.all([worker(1), worker(2), worker(3), worker(4)]);

  let totalBytes = 0;
  for (const f of fs.readdirSync(OUT_DIR)) totalBytes += fs.statSync(path.join(OUT_DIR, f)).size;
  console.log(`Nations flags WebP: ${ok} / ${nations.length} (failed: ${failed.length})`);
  console.log(`Total size: ${(totalBytes / 1024).toFixed(1)} KB (avg ${(totalBytes / Math.max(ok, 1) / 1024).toFixed(1)} KB/flag)`);
  if (failed.length) console.log('Failed:', failed);
}

run().catch(console.error);
