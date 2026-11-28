'use strict';
// Frames -> ffmpeg -> MP4 (primary) -> WebP / GIF derived from the MP4 -> size gate (< 3 MB).
// Rendering happens ONCE. Every size-gate retry is a cheap re-encode of the MP4, never a re-render.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const R = require('./certificate');
const raster = require('./raster');
const cfg = require('./config');

let FFMPEG = 'ffmpeg';
try { const p = require('ffmpeg-static'); if (p && fs.existsSync(p)) FFMPEG = p; } catch (e) { /* use PATH */ }
if (process.env.FFMPEG_PATH) FFMPEG = process.env.FFMPEG_PATH;

function run(args, opts) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], opts);
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject); p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg failed: ' + err.slice(-400)))));
  });
}
const size = (f) => fs.statSync(f).size;

// Render every frame of the loop and pipe raw RGBA straight into x264 (no PNG round trip).
async function renderMp4(spec, out, { width = cfg.VIDEO_WIDTH, fps = cfg.VIDEO_FPS, maxrateKbps, onProgress } = {}) {
  const w = width % 2 ? width + 1 : width, h = Math.round((w * R.H) / R.W / 2) * 2, n = Math.round(R.T * fps);
  const maxrate = maxrateKbps || Math.floor((cfg.SIZE_BUDGET * 8) / R.T / 1000 * 0.86);
  const p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps), '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-maxrate', maxrate + 'k', '-bufsize', maxrate * 2 + 'k', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
    '-x264-params', 'aq-mode=3:aq-strength=1.1:deblock=-1,-1', '-g', String(fps * 2), '-movflags', '+faststart', '-an', out]);
  let err = ''; p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((res, rej) => { p.on('error', rej); p.on('close', (c) => (c === 0 ? res() : rej(new Error('x264 failed: ' + err.slice(-400))))); });
  for (let i = 0; i < n; i++) {
    const { pixels, width: rw, height: rh } = raster.svgToRaw(R.renderFrame(spec, (i / fps) % R.T, { mode: 'loop' }), w);
    if (rw !== w || rh !== h) throw new Error(`unexpected frame size ${rw}x${rh}, wanted ${w}x${h}`);
    if (!p.stdin.write(pixels)) await new Promise((r) => p.stdin.once('drain', r));
    if (onProgress && i % 12 === 0) onProgress(i / n);
  }
  p.stdin.end(); await done; return { w, h, fps, frames: n, maxrate };
}

// Re-encode the MP4 smaller (resolution ladder) until it fits the budget.
async function gateMp4(file, limit = cfg.SIZE_LIMIT - 120 * 1024) {
  const steps = [{ scale: 1, crf: 24 }, { scale: 1, crf: 27 }, { scale: 0.85, crf: 28 }, { scale: 0.75, crf: 30 }, { scale: 0.6, crf: 32 }];
  let tries = 0, cur = size(file);
  for (const st of steps) {
    if (cur <= limit) break; tries++;
    const tmp = file + '.tmp.mp4', vf = st.scale === 1 ? 'null' : `scale=trunc(iw*${st.scale}/2)*2:trunc(ih*${st.scale}/2)*2:flags=lanczos`;
    await run(['-i', file, '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(st.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', tmp]);
    fs.renameSync(tmp, file); cur = size(file);
  }
  return { bytes: cur, tries };
}

// Animated WebP from the MP4, quality ladder until it fits.
async function makeWebp(mp4, out, limit = cfg.SIZE_LIMIT - 120 * 1024) {
  const ladder = [{ w: 640, fps: 20, q: 68 }, { w: 540, fps: 18, q: 58 }, { w: 480, fps: 15, q: 50 }, { w: 400, fps: 12, q: 42 }];
  let last;
  for (const l of ladder) {
    await run(['-i', mp4, '-vf', `fps=${l.fps},scale=${l.w}:-2:flags=lanczos`, '-c:v', 'libwebp_anim', '-quality', String(l.q), '-compression_level', '3', '-loop', '0', '-an', out]);
    last = size(out); if (last <= limit) return { bytes: last, ...l };
  }
  return { bytes: last, over: true };
}

// Animated GIF (fallback for apps that reject MP4/WebP). Gradients band in 256 colours, so it's the last resort.
async function makeGif(mp4, out, limit = cfg.SIZE_LIMIT - 120 * 1024) {
  const ladder = [{ w: 540, fps: 15, colors: 192 }, { w: 480, fps: 12, colors: 160 }, { w: 420, fps: 12, colors: 128 }, { w: 360, fps: 10, colors: 96 }, { w: 300, fps: 10, colors: 64 }];
  let last;
  for (const l of ladder) {
    const vf = `fps=${l.fps},scale=${l.w}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${l.colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
    await run(['-i', mp4, '-vf', vf, '-loop', '0', out]);
    last = size(out); if (last <= limit) return { bytes: last, ...l };
  }
  return { bytes: last, over: true };
}

// Static outputs: final-state PNG (1080x1350), OG card, JPEG-backed PDF.
async function makeStills(spec, dir) {
  const sharp = require('sharp');
  const png = raster.framePng(spec, R.FINAL_T, R.W, { mode: 'live', noBurst: true });
  fs.writeFileSync(path.join(dir, 'cert.png'), png);
  fs.writeFileSync(path.join(dir, 'og.png'), raster.ogPng(spec));
  fs.writeFileSync(path.join(dir, 'thumb.png'), await sharp(png).resize({ width: 360 }).png({ compressionLevel: 9 }).toBuffer());
  const jpg = await sharp(raster.framePng(spec, R.FINAL_T, Math.round(R.W * 1.5), { mode: 'live', noBurst: true })).flatten({ background: '#fff' }).jpeg({ quality: 88 }).toBuffer();
  await new Promise((resolve, reject) => {
    const PDFDocument = require('pdfkit'); const doc = new PDFDocument({ size: [R.W, R.H], margin: 0, info: { Title: 'Certificate ' + spec.id, Author: spec.orgName, Subject: 'Verify at ' + spec.verifyShort } });
    const ws = fs.createWriteStream(path.join(dir, 'cert.pdf')); doc.pipe(ws); doc.image(jpg, 0, 0, { width: R.W, height: R.H });
    doc.link(852, 1152, 132, 132, spec.verifyShort ? 'https://' + spec.verifyShort : '');
    doc.end(); ws.on('finish', resolve); ws.on('error', reject);
  });
}

// Tiered rendering: the MP4 + stills are produced up front (fast, and they cover downloads, LinkedIn and
// the verify page). WebP / GIF are derived from the cached MP4 the first time somebody asks for them.
async function renderAll(spec, dir, onProgress, opts) {
  opts = opts || {}; fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now(), mp4 = path.join(dir, 'cert.mp4');
  const info = await renderMp4(spec, mp4, { onProgress: (x) => onProgress && onProgress(x * 0.85) });
  const gate = await gateMp4(mp4); onProgress && onProgress(0.88);
  await makeStills(spec, dir); onProgress && onProgress(opts.extras ? 0.93 : 1);
  const out = { video: { width: info.w, height: info.h, fps: info.fps, seconds: R.T, gateTries: gate.tries } };
  if (opts.extras) { out.webp = await makeWebp(mp4, path.join(dir, 'cert.webp')); out.gif = await makeGif(mp4, path.join(dir, 'cert.gif')); onProgress && onProgress(1); }
  out.sizes = sizesOf(dir); out.ms = Date.now() - t0; return out;
}
function sizesOf(dir) { const s = {}; for (const f of ['mp4', 'webp', 'gif', 'png', 'pdf']) { const p = path.join(dir, 'cert.' + f); if (fs.existsSync(p)) s[f] = size(p); } return s; }
// Lazily create a derived format (webp | gif) from the cached MP4.
const pending = new Map();
async function ensureFormat(dir, fmt) {
  const file = path.join(dir, 'cert.' + fmt); if (fs.existsSync(file)) return file;
  if (!fs.existsSync(path.join(dir, 'cert.mp4'))) throw new Error('MP4 not rendered yet');
  const key = file; if (pending.has(key)) return pending.get(key);
  const pr = (fmt === 'webp' ? makeWebp : makeGif)(path.join(dir, 'cert.mp4'), file).then(() => file).finally(() => pending.delete(key));
  pending.set(key, pr); return pr;
}
// Fast phase (~0.5 s): PNG / OG card / thumbnail / PDF only, so galleries and link previews work before the video exists.
async function renderStills(spec, dir) { fs.mkdirSync(dir, { recursive: true }); await makeStills(spec, dir); return sizesOf(dir); }
module.exports = { renderAll, renderStills, ensureFormat, sizesOf, renderMp4, gateMp4, makeWebp, makeGif, makeStills, FFMPEG };
