const sharp = require('sharp'); const { buildSpec } = require('../src/spec'); const { makeId } = require('../src/ids'); const raster = require('../src/raster');
const ev = { name: 'HackIndia 2026 — Grand Finale', edition: 'National Hackathon · Season 5', date: '2026-11-02', location: 'Mumbai · Hybrid' };
const c = { name: 'Rohan Sharma', tier: process.argv[3] || 'winner', rank: 1, track: 'AI & Machine Learning', team: 'Team Quantum', project: 'FloodSense', citation: 'For building FloodSense, a flood-alert system that led the AI track at HackIndia 2026.', verificationId: makeId('HI26', 'winner'), theme: process.argv[4] || 'light' };
const spec = buildSpec(c, ev);
const ts = (process.argv[2] || '0,0.6,1.2,2.0,2.8,3.6,4.4,4.8,5.9,6.5,7.5,7.99').split(',').map(Number);
(async () => {
  const w = 270, h = 338;
  const tiles = await Promise.all(ts.map(async (t) => ({ input: await sharp(raster.framePng(spec, t, w)).toBuffer(), }))); 
  const cols = 6, rows = Math.ceil(ts.length / cols);
  const sheet = sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: '#888' } });
  await sheet.composite(tiles.map((t, i) => ({ input: t.input, left: (i % cols) * w, top: Math.floor(i / cols) * h }))).png().toFile('/tmp/sheet.png');
  const a = raster.svgToRaw(require('../src/certificate').renderFrame(spec, 0), 540).pixels, b = raster.svgToRaw(require('../src/certificate').renderFrame(spec, 8 - 1e-9), 540).pixels;
  let diff = 0; for (let i = 0; i < a.length; i += 4) diff = Math.max(diff, Math.abs(a[i] - b[i]), Math.abs(a[i+1] - b[i+1]), Math.abs(a[i+2] - b[i+2]));
  console.log('max channel difference between t=0 and t=8:', diff);
})();
