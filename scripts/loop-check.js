// Verifies the seamless-loop contract on many IDs / tiers / themes: frame(0) must equal frame(T).
const R = require('../src/certificate'); const raster = require('../src/raster'); const { buildSpec } = require('../src/spec'); const { makeId } = require('../src/ids');
const tiers = Object.keys(R.TIERS); let worst = 0, bad = 0;
for (let i = 0; i < 30; i++) {
  const tier = tiers[i % tiers.length], theme = i % 2 ? 'dark' : 'light';
  const spec = buildSpec({ name: 'Test Person ' + i, tier, rank: tier === 'participant' ? null : i + 1, award: tier === 'special' ? 'Best Use of AI' : null, track: 'Track', verificationId: makeId('HI26', tier), theme, citation: 'For a test.' }, { name: 'Ev', date: '2026-11-02' });
  const a = raster.svgToRaw(R.renderFrame(spec, 0), 270).pixels, b = raster.svgToRaw(R.renderFrame(spec, R.T - 1e-9), 270).pixels;
  let d = 0; for (let k = 0; k < a.length; k++) d = Math.max(d, Math.abs(a[k] - b[k]));
  worst = Math.max(worst, d); if (d > 2) { bad++; console.log('seam', tier, theme, spec.id, 'diff', d, 'pattern', require('../src/certificate').frameInner ? '' : ''); }
}
console.log('worst diff', worst, 'bad', bad);
