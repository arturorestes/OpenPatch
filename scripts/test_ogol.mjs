import fs from 'fs';
import { execFileSync } from 'child_process';

const FFMPEG = 'C:/Users/artur.feijo/AppData/Local/Microsoft/WinGet/Links/ffmpeg.exe';
const OUT_DIR = 'C:/Users/artur.feijo/.gemini/antigravity/brain/4033b30d-2866-468f-88e7-d0302256986a/scratch';
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const r = await fetch('https://www.ogol.com.br/search.php?inputString=Claudio+Giardino', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
  });
  console.log('Final URL:', r.url, 'status:', r.status);
  const t = await r.text();
  const ogImg = t.match(/property="og:image"\s+content="([^"]+)"/i)?.[1];
  const dob = t.match(/\b(19\d\d|20\d\d)-\d\d-\d\d\b/)?.[0];
  const imgMatches = [...t.matchAll(/(?:https?:)?\/\/[^"'\s>]+\/img\/(?:jogadores|treinadores|arbitros)[^"'\s>]+\.(?:jpg|jpeg|png|webp)/gi)].map(m => m[0]);
  console.log('og:image:', ogImg);
  console.log('DOB:', dob);
  console.log('imgs:', [...new Set(imgMatches)].slice(0, 8));

  const imgUrl = imgMatches[0] ? (imgMatches[0].startsWith('//') ? 'https:' + imgMatches[0] : imgMatches[0]) : ogImg;
  if (!imgUrl) return;
  const ir = await fetch(imgUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const buf = Buffer.from(await ir.arrayBuffer());
  const rawPath = `${OUT_DIR}/ogol_claudio_raw.jpg`;
  fs.writeFileSync(rawPath, buf);
  console.log('Downloaded raw:', buf.length, 'bytes from', imgUrl);

  // Crop waist-up portrait to head-and-shoulders 1:1 (top 68% of height, centered horizontally) -> 192x192 white bg + studio filter
  const cropPath = `${OUT_DIR}/ogol_claudio_cropped.png`;
  const filter = [
    "color=c=white:s=192x192[bg]",
    "[0:v]crop=min(iw\\,ih*0.68):ih*0.68:(iw-min(iw\\,ih*0.68))/2:0,scale=192:188:force_original_aspect_ratio=decrease,eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0[fg]",
    "[bg][fg]overlay=(W-w)/2:H-h:shortest=1"
  ].join(';');
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', rawPath, '-filter_complex', filter, '-frames:v', '1', cropPath]);
  console.log('Cropped saved to:', cropPath);
}

main().catch(console.error);
