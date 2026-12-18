import fs from 'fs';
import path from 'path';
import { execFileSync, execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = 'C:/Users/artur.feijo/.gemini/antigravity/scratch/footsim-real-2026';
const OUT_DIR = `${ROOT}/assets/clubs`;
const TMP_DIR = `${ROOT}/data/tmp_crest_29`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const CWEBP = 'H:/msys64/ucrt64/bin/cwebp.exe';
const UA = 'FootSimOpenPatchBot/1.0 (https://github.com/arturorestes/openpatch; contact: openpatch@example.org)';

// Exact verified targets for the 29 clubs missing assets/clubs/{id}.webp
const TARGETS = [
  {
    id: 'alesund-havn-no',
    name: 'Aalesunds FK',
    files: [
      { site: 'en.wikipedia.org', title: 'File:Aalesunds FK logo.svg' },
      { site: 'no.wikipedia.org', title: 'Fil:Aalesunds FK logo.svg' },
      { site: 'commons.wikimedia.org', title: 'File:Aalesunds FK logo.svg' }
    ],
    urls: ['https://tmssl.akamaized.net/images/wappen/head/5619.png']
  },
  {
    id: 'alvinegro-de-ilheus-br',
    name: 'Barcelona de Ilhéus',
    files: [
      { site: 'en.wikipedia.org', title: 'File:Barcelona de Ilhéus.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Barcelona-BA.png' }
    ],
    urls: ['https://www.ogol.com.br/img/logos/equipas/62/255062_logo.png']
  },
  {
    id: 'arboleda-de-boquero-belmiro-bo',
    name: 'ABB (Academia del Balompié Boliviano)',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Academia del Balompié Boliviano.svg' },
      { site: 'es.wikipedia.org', title: 'Archivo:Academia del Balompié Boliviano.svg' }
    ],
    urls: ['https://tmssl.akamaized.net/images/wappen/head/87413.png']
  },
  {
    id: 'club-fc-uposatodefi-bo',
    name: 'Universitario de Vinto',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:U de Vinto.png' },
      { site: 'es.wikipedia.org', title: 'Archivo:U de Vinto.png' }
    ],
    urls: ['https://tmssl.akamaized.net/images/wappen/head/89871.png']
  },
  {
    id: 'moresby-red-pg',
    name: 'Hekari United',
    files: [
      { site: 'en.wikipedia.org', title: 'File:PNG Hekari Logo.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Hekari United FC.png' }
    ],
    urls: []
  },
  {
    id: 'tonisvorst-rot-wei-de',
    name: 'SC St. Tönis 11/20',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:SC Tönisvorst logo.svg' },
      { site: 'de.wikipedia.org', title: 'Datei:SC Tönisvorst logo.svg' },
      { site: 'de.wikipedia.org', title: 'Datei:SC St. Tönis 11-20.svg' }
    ],
    wikiPage: { site: 'de.wikipedia.org', title: 'SC St. Tönis 11/20' },
    urls: []
  },
  {
    id: 'ferroviario-san-francisco-ar',
    name: 'Club Sportivo Belgrano',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Escudo del Club Sportivo Belgrano de San Francisco.svg' }
    ],
    wikiPage: { site: 'es.wikipedia.org', title: 'Club Sportivo Belgrano' },
    urls: []
  },
  {
    id: 'metropolitano-de-rincon-de-los-sauces-ar',
    name: 'Club Deportivo Rincón',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Deportivo-rincon-rincon-de-los-sauces-neuquen.png' }
    ],
    wikiPage: { site: 'es.wikipedia.org', title: 'Club Deportivo Rincón (Neuquén)' },
    urls: []
  },
  {
    id: 'uniao-itacoatiara-br',
    name: 'JC Futebol Clube / Itacoatiara FC',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:JCItacoatiaraFC.png' },
      { site: 'commons.wikimedia.org', title: 'File:Escudo Itacoatiara FC.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Itacoatiara Futebol Clube' },
    urls: []
  },
  {
    id: 'porto-velho-tricolor-br',
    name: 'Sport Club Genus',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Sport Club Genus de Porto Velho.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Sport Club Genus de Porto Velho' },
    urls: []
  },
  {
    id: 'operario-boa-vista-br',
    name: 'Atlético Rio Negro Clube (RR)',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Atlético Rio Negro RR.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Atlético Rio Negro RR.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Atlético Rio Negro Clube (Roraima)' },
    urls: []
  },
  {
    id: 'esporte-clube-cachoeirinha-br',
    name: 'Serra Macaense',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:SerraMacaense.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Serra Macaense Futebol Clube' },
    urls: []
  },
  {
    id: 'popular-de-floriano-br',
    name: 'Cori-Sabbá',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:AACoriSabbá.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Associação Atlética Corisabbá' },
    urls: []
  },
  {
    id: 'vitoria-de-santo-antao-metropolitano-br',
    name: 'Vitória das Tabocas',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Associação Acadêmica e Desportiva Vitória das Tabocas.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:AAD Vitória das Tabocas.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Associação Acadêmica e Desportiva Vitória das Tabocas' },
    urls: []
  },
  {
    id: 'parnamirim-alvinegro-br',
    name: 'Quinho Futebol Clube (QFC)',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Quinho Futebol Clube SAF.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Quinho Futebol Clube' },
    urls: ['https://www.ogol.com.br/img/logos/equipas/00/322400_logo_20240522200712_qfc.png']
  },
  {
    id: 'castelo-popular-br',
    name: 'Forte Rio Bananal / Forte FC',
    files: [],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Forte Futebol Clube' },
    urls: []
  },
  {
    id: 'tricolor-de-serra-br',
    name: 'Porto Vitória / SD Serra (TM 29718)',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Escudo do Serra - 2017 PNG.png' },
      { site: 'commons.wikimedia.org', title: 'File:SFC-512p.png' }
    ],
    urls: ['https://tmssl.akamaized.net/images/wappen/head/29718.png']
  },
  {
    id: 'campina-grande-nacional-br',
    name: 'Campinense Clube',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Campinense Clube logo.svg' },
      { site: 'commons.wikimedia.org', title: 'File:Campinense Clube logo (7 stars, with name).png' }
    ],
    urls: []
  },
  {
    id: 'atletico-nossa-senhora-da-gloria-br',
    name: 'Atlético Gloriense',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Escudo Atlético Gloriense.svg' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:ADAGloriense.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Associação Desportiva Atlético Gloriense' },
    urls: []
  },
  {
    id: 'tricolor-de-neropolis-br',
    name: 'Centro-Oeste FC / Itauçu',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Centro Oeste FC.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:ItaucuEC.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Centro Oeste Futebol Clube' },
    urls: []
  },
  {
    id: 'uniao-bataguassu-br',
    name: 'AA Bataguassu',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Bataguassu-MS.png' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:Bataguassu-MS.png' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Associação Atlética Bataguassu' },
    urls: []
  },
  {
    id: 'nacional-de-vila-velha-br',
    name: 'Capixaba Sport Club',
    files: [],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Capixaba Sport Club' },
    urls: []
  },
  {
    id: 'tricolor-do-planalto-br',
    name: 'Esporte Clube Passo Fundo',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Esporte Clube Passo Fundo logo.svg' }
    ],
    wikiPage: { site: 'pt.wikipedia.org', title: 'Esporte Clube Passo Fundo' },
    urls: []
  },
  {
    id: 'shenyang-steel-cn',
    name: 'Liaoning Tieren / Shenyang Shenbei',
    files: [
      { site: 'en.wikipedia.org', title: 'File:Liaoning Tieren F.C.svg' },
      { site: 'ru.wikipedia.org', title: 'Файл:Shenyang Shenbei logo.png' }
    ],
    wikiPage: { site: 'en.wikipedia.org', title: 'Liaoning Tieren F.C.' },
    urls: []
  },
  {
    id: 'sute-avela-fc-ec',
    name: 'San Antonio FC (Ibarra) / Imbabura',
    files: [
      { site: 'pt.wikipedia.org', title: 'Ficheiro:San Antonio FC.png' },
      { site: 'commons.wikimedia.org', title: 'File:Imbabura.png' }
    ],
    wikiPage: { site: 'es.wikipedia.org', title: 'San Antonio Fútbol Club' },
    urls: []
  },
  {
    id: 'pedrera-ac-py',
    name: 'Paraguarí Atlético Club',
    files: [
      { site: 'commons.wikimedia.org', title: 'File:Paraguarí AC.png' }
    ],
    wikiPage: { site: 'es.wikipedia.org', title: 'Paraguarí Atlético Club' },
    urls: []
  },
  {
    id: 'miramar-sc-b-ve',
    name: 'Monagas S.C. B',
    files: [],
    wikiPage: { site: 'es.wikipedia.org', title: 'Monagas Sport Club' },
    urls: []
  },
  {
    id: 'verde-del-valle-hn',
    name: 'C.D. Marathón',
    files: [
      { site: 'en.wikipedia.org', title: 'File:CD Marathon.svg' },
      { site: 'pt.wikipedia.org', title: 'Ficheiro:CD Marathon.png' }
    ],
    wikiPage: { site: 'en.wikipedia.org', title: 'C.D. Marathón' },
    urls: []
  },
  {
    id: 'vila-palm-vu',
    name: 'Vanuatu United FC',
    files: [
      { site: 'en.wikipedia.org', title: 'File:Vanuatu United FC Logo.png' }
    ],
    wikiPage: { site: 'en.wikipedia.org', title: 'Vanuatu United FC' },
    urls: []
  }
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

async function resolveWikiFileUrl(site, fileTitle) {
  const url = `https://${site}/w/api.php?action=query&format=json&redirects=1&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=256&titles=${encodeURIComponent(fileTitle)}`;
  const data = await fetchJson(url);
  const pages = Object.values(data.query?.pages || {});
  for (const p of pages) {
    const ii = p?.imageinfo?.[0];
    if (ii) {
      return ii.thumburl || ii.url;
    }
  }
  return null;
}

async function resolveInfoboxLogo(site, pageTitle) {
  const url = `https://${site}/w/api.php?action=query&format=json&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(pageTitle)}`;
  const data = await fetchJson(url);
  const pages = Object.values(data.query?.pages || {});
  const text = pages[0]?.revisions?.[0]?.slots?.main?.['*'] || '';
  if (!text) return null;
  const m = text.match(/\|\s*(?:image|logo|escudo|imagem|logotipo|wappen|bild)\s*=\s*([^\n\r}]+)/i);
  if (!m) return null;
  const raw = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  const fm = raw.match(/(?:(?:File|Image|Ficheiro|Imagem|Archivo|Datei|Fil):)?([^|\[\]\n\r]+?\.(?:svg|png|jpg|jpeg|webp))/i);
  if (!fm) return null;
  const fname = fm[1].trim();
  return await resolveWikiFileUrl(site, 'File:' + fname);
}

async function inspectImageAlpha(filePath) {
  const { stdout } = await execFileAsync(
    FFMPEG,
    ['-loglevel', 'error', '-i', filePath, '-vf', 'scale=32:32', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { encoding: 'buffer', maxBuffer: 256 * 1024 }
  );
  if (stdout.length < 32 * 32 * 4) return { ok: false, reason: 'decode_failed' };
  let transp = 0;
  for (let i = 3; i < stdout.length; i += 4) {
    if (stdout[i] < 240) transp++;
  }
  const idx = (x, y) => (y * 32 + x) * 4;
  const corners = [idx(0, 0), idx(31, 0), idx(0, 31), idx(31, 31)].map(i => ({
    r: stdout[i], g: stdout[i + 1], b: stdout[i + 2], a: stdout[i + 3]
  }));
  const opaqueCorners = corners.filter(c => c.a > 200).length;
  const transpPct = Math.round((transp / 1024) * 100);
  return {
    ok: transp >= 20 && opaqueCorners <= 1,
    transp,
    transpPct,
    opaqueCorners,
    corners
  };
}

function getDimensions(filePath) {
  try {
    execFileSync(FFMPEG, ['-i', filePath], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const err = (e.stderr || '').toString();
    const m = err.match(/,\s*(\d{2,4})x(\d{2,4})[\s,]/);
    if (m) return { w: Number(m[1]), h: Number(m[2]) };
  }
  return null;
}

function bfsStripBg(buf, w, h, kind) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const isBg = (p) => {
    const i = p * 4;
    const r = buf[i], g = buf[i + 1], b = buf[i + 2], a = buf[i + 3];
    if (a < 30) return true;
    if (kind === 'white') return r > 235 && g > 235 && b > 235;
    if (kind === 'black') return r < 22 && g < 22 && b < 22;
    return false;
  };
  const push = (x, y) => {
    const p = y * w + x;
    if (!visited[p] && isBg(p)) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (head < tail) {
    const p = queue[head++];
    buf[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return tail;
}

async function tryDownloadAndConvert(url, clubId, allowBgFloodFill = false) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) return { ok: false, reason: `non-image ${ct}` };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500) return { ok: false, reason: 'too_small' };

  const ext = ct.includes('webp') ? '.webp' : (ct.includes('png') ? '.png' : (ct.includes('svg') ? '.svg' : '.jpg'));
  const tmpIn = `${TMP_DIR}/in_${clubId}${ext}`;
  const tmpPng = `${TMP_DIR}/scaled_${clubId}.png`;
  const outWebp = `${OUT_DIR}/${clubId}.webp`;

  fs.writeFileSync(tmpIn, buf);

  try {
    await execFileAsync(FFMPEG, [
      '-y', '-loglevel', 'error', '-i', tmpIn,
      '-vf', 'scale=256:256:force_original_aspect_ratio=decrease',
      '-frames:v', '1', tmpPng
    ]);
  } catch (e) {
    return { ok: false, reason: `ffmpeg_scale_err: ${e.message}` };
  }

  let check = await inspectImageAlpha(tmpPng);
  if (!check.ok && allowBgFloodFill && check.opaqueCorners >= 3) {
    const allWhite = check.corners.every(c => c.a > 200 && c.r > 235 && c.g > 235 && c.b > 235);
    const allBlack = check.corners.every(c => c.a > 200 && c.r < 22 && c.g < 22 && c.b < 22);
    const kind = allWhite ? 'white' : (allBlack ? 'black' : null);
    if (kind) {
      const dim = getDimensions(tmpPng);
      if (dim) {
        const { stdout } = await execFileAsync(
          FFMPEG,
          ['-loglevel', 'error', '-i', tmpPng, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
          { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }
        );
        const raw = Buffer.from(stdout);
        bfsStripBg(raw, dim.w, dim.h, kind);
        const tmpRaw = `${TMP_DIR}/raw_${clubId}.rgba`;
        fs.writeFileSync(tmpRaw, raw);
        await execFileAsync(FFMPEG, [
          '-y', '-loglevel', 'error',
          '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${dim.w}x${dim.h}`, '-i', tmpRaw,
          '-frames:v', '1', tmpPng
        ]);
        try { fs.unlinkSync(tmpRaw); } catch {}
        check = await inspectImageAlpha(tmpPng);
        if (check.ok) check.floodFilled = kind;
      }
    }
  }

  if (!check.ok) {
    return { ok: false, reason: `not_transparent (pct=${check.transpPct}%, opaqueCorners=${check.opaqueCorners})` };
  }

  await execFileAsync(CWEBP, ['-q', '85', '-m', '6', '-quiet', tmpPng, '-o', outWebp]);
  const bytes = fs.statSync(outWebp).size;
  return { ok: true, bytes, transpPct: check.transpPct, opaqueCorners: check.opaqueCorners, floodFilled: check.floodFilled || null, url };
}

async function run() {
  const results = [];
  for (const t of TARGETS) {
    if (fs.existsSync(`${OUT_DIR}/${t.id}.webp`)) {
      console.log(`[SKIP] ${t.id} already exists`);
      continue;
    }

    const candidates = [];
    for (const f of (t.files || [])) {
      try {
        const u = await resolveWikiFileUrl(f.site, f.title);
        if (u && !candidates.includes(u)) candidates.push(u);
      } catch {}
      await new Promise(r => setTimeout(r, 150));
    }
    if (t.wikiPage) {
      try {
        const u = await resolveInfoboxLogo(t.wikiPage.site, t.wikiPage.title);
        if (u && !candidates.includes(u)) candidates.push(u);
      } catch {}
      await new Promise(r => setTimeout(r, 150));
    }
    for (const u of (t.urls || [])) {
      if (!candidates.includes(u)) candidates.push(u);
    }

    let success = null;
    const errors = [];
    // Pass 1: strictly transparent without flood-fill
    for (const u of candidates) {
      try {
        const r = await tryDownloadAndConvert(u, t.id, false);
        if (r.ok) { success = r; break; }
        errors.push(`${u.slice(0, 70)} -> ${r.reason}`);
      } catch (e) {
        errors.push(`${u.slice(0, 70)} -> ${e.message}`);
      }
      await new Promise(r => setTimeout(r, 150));
    }
    // Pass 2: allow clean border flood-fill if solid white/black outer margin
    if (!success) {
      for (const u of candidates) {
        try {
          const r = await tryDownloadAndConvert(u, t.id, true);
          if (r.ok) { success = r; break; }
        } catch {}
        await new Promise(r => setTimeout(r, 150));
      }
    }

    if (success) {
      console.log(`[OK]   ${t.id} (${t.name}) -> ${success.bytes} B, transp=${success.transpPct}%, corners=${success.opaqueCorners}/4${success.floodFilled ? ' [flood:' + success.floodFilled + ']' : ''} | ${success.url}`);
      results.push({ id: t.id, status: 'ok', ...success });
    } else {
      console.log(`[MISS] ${t.id} (${t.name}) | candidates=${candidates.length} | ${errors.join(' ; ')}`);
      results.push({ id: t.id, status: 'miss', candidates, errors });
    }
  }

  // Fallback for miramar-sc-b-ve (Monagas S.C. B): if still missing, copy verified miramar-ve.webp (Monagas S.C.)
  if (!fs.existsSync(`${OUT_DIR}/miramar-sc-b-ve.webp`) && fs.existsSync(`${OUT_DIR}/miramar-ve.webp`)) {
    fs.copyFileSync(`${OUT_DIR}/miramar-ve.webp`, `${OUT_DIR}/miramar-sc-b-ve.webp`);
    console.log(`[COPY] miramar-sc-b-ve copied from miramar-ve.webp (Monagas S.C.)`);
  }

  fs.writeFileSync(`${TMP_DIR}/report.json`, JSON.stringify(results, null, 2));
  const totalWebp = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp')).length;
  console.log(`\nDone. Total crests in assets/clubs/: ${totalWebp}`);
}

run().catch(console.error);
