import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const DATA = `${ROOT}/data`;
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crests`;
const UA = 'FootSimRealDBBuilder/1.0 (https://github.com/personal-footsim-db; personal use)';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';

async function sparql(query) {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return JSON.parse(await res.text());
}

async function downloadBuffer(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const ct = res.headers.get('content-type') || '';
  if (!ct.startsWith('image/')) throw new Error('Not image: ' + ct);
  return { buf: Buffer.from(await res.arrayBuffer()), ct };
}

async function run() {
  const clubs = JSON.parse(fs.readFileSync(`${DATA}/ultimate_clubs.json`, 'utf8'));
  const need = clubs.filter(c => c.wikidata_qid && !fs.existsSync(`${OUT_DIR}/${c.club_id}.webp`));
  console.log(`Clubs with QID needing crest: ${need.length}`);

  const logoByQid = new Map();
  for (let i = 0; i < need.length; i += 80) {
    const batch = need.slice(i, i + 80);
    const values = batch.map(c => `wd:${c.wikidata_qid}`).join(' ');
    const q = `
      SELECT ?club ?logo ?coa WHERE {
        VALUES ?club { ${values} }
        OPTIONAL { ?club wdt:P154 ?logo . }
        OPTIONAL { ?club wdt:P94 ?coa . }
      }
    `;
    try {
      const data = await sparql(q);
      for (const b of data.results.bindings) {
        const qid = b.club.value.split('/').pop();
        const u = b.logo?.value || b.coa?.value;
        if (u && !logoByQid.has(qid)) {
          const fname = decodeURIComponent(u.split('/').pop());
          logoByQid.set(qid, `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fname)}?width=256`);
        }
      }
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  console.log(`Wikidata P154/P94 logos found: ${logoByQid.size}`);

  let ok = 0, failed = 0;
  for (const c of need) {
    const url = logoByQid.get(c.wikidata_qid);
    if (!url) continue;
    const outPath = `${OUT_DIR}/${c.club_id}.webp`;
    try {
      const { buf, ct } = await downloadBuffer(url);
      let ext = ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : (ct.includes('webp') ? '.webp' : '.png');
      if (ext === '.webp') fs.writeFileSync(outPath, buf);
      else {
        const tmp = `${TMP_DIR}/ex_${c.club_id}${ext}`;
        fs.writeFileSync(tmp, buf);
        try { execFileSync(CWEBP, ['-q', '80', '-m', '5', '-quiet', tmp, '-o', outPath], { stdio: 'ignore' }); }
        catch { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=256:256:force_original_aspect_ratio=decrease', '-c:v', 'libwebp', '-q:v', '80', outPath], { stdio: 'ignore' }); }
        try { fs.unlinkSync(tmp); } catch {}
      }
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) ok++;
      else failed++;
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 150));
  }

  const totalFiles = fs.readdirSync(OUT_DIR).length;
  console.log(`Extra crests added: +${ok} (failed: ${failed}). TOTAL WebP crests on disk: ${totalFiles}`);
}

run().catch(console.error);
