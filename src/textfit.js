'use strict';
// Measures real glyph widths with fontkit so the server can fit names / wrap citations
// before handing a spec to the (font-agnostic) renderer.
const path = require('path');
const fontkit = require('fontkit');
const { FONTS } = require('./config');

const cache = {};
function font(file) { return cache[file] || (cache[file] = fontkit.openSync(path.join(FONTS, file))); }
const FILES = {
  serifBold: 'PlayfairDisplay_700Bold.ttf', serifItalic: 'PlayfairDisplay_400Regular_Italic.ttf',
  sans: 'Sora_500Medium.ttf', devaBold: 'NotoSansDevanagari_700Bold.ttf', devaReg: 'NotoSansDevanagari_400Regular.ttf',
};
const isDeva = (ch) => /[ऀ-ॿ]/.test(ch);

function measure(text, style, size) {
  const main = font(FILES[style]), deva = font(style === 'serifItalic' ? FILES.devaReg : FILES.devaBold);
  let w = 0, run = '', runDeva = null;
  const flush = () => { if (!run) return; const fnt = runDeva ? deva : main; w += fnt.layout(run).advanceWidth * size / fnt.unitsPerEm; run = ''; };
  for (const ch of Array.from(text)) {
    const d = isDeva(ch); if (runDeva === null) runDeva = d;
    if (d !== runDeva) { flush(); runDeva = d; } run += ch;
  }
  flush(); return w;
}

function wrap(text, style, size, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (measure(test, style, size) <= maxW || !cur) cur = test; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines); let last = keep[maxLines - 1];
    while (last.length > 1 && measure(last + '…', style, size) > maxW) last = last.slice(0, -1);
    keep[maxLines - 1] = last.replace(/[\s,;:.-]+$/, '') + '…'; return keep;
  }
  return lines;
}

// largest size that fits one line; otherwise a balanced two-line split
function fitName(name, maxW = 880) {
  name = String(name || '').replace(/\s+/g, ' ').trim();
  for (let s = 96; s >= 60; s -= 2) if (measure(name, 'serifBold', s) <= maxW) return { lines: [name], size: s };
  const words = name.split(' ');
  if (words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const w = Math.max(measure(a, 'serifBold', 70), measure(b, 'serifBold', 70));
      if (!best || w < best.w) best = { a, b, w };
    }
    for (let s = 84; s >= 40; s -= 2) if (Math.max(measure(best.a, 'serifBold', s), measure(best.b, 'serifBold', s)) <= maxW) return { lines: [best.a, best.b], size: s };
  }
  let s = 56; while (s > 24 && measure(name, 'serifBold', s) > maxW) s -= 2;
  return { lines: wrap(name, 'serifBold', s, maxW, 2), size: s };
}
// Vector outline (em = 1000 units, y-up) of a shaped string. Used for scripts where the
// rasteriser's own shaper is unreliable (Devanagari); the renderer draws it as a <path>.
const outlineCache = new Map();
function outline(str, bold) {
  const key = (bold ? 'b|' : 'r|') + str; if (outlineCache.has(key)) return outlineCache.get(key);
  const fnt = font(bold ? FILES.devaBold : FILES.devaReg), run = fnt.layout(str), k = 1000 / fnt.unitsPerEm;
  let x = 0, d = '';
  const n = (v) => Math.round(v * k * 10) / 10;
  run.glyphs.forEach((g, i) => {
    const pos = run.positions[i], ox = x + (pos.xOffset || 0), oy = pos.yOffset || 0;
    g.path.commands.forEach((c) => {
      const a = c.args;
      if (c.command === 'moveTo') d += 'M' + n(a[0] + ox) + ' ' + n(a[1] + oy);
      else if (c.command === 'lineTo') d += 'L' + n(a[0] + ox) + ' ' + n(a[1] + oy);
      else if (c.command === 'quadraticCurveTo') d += 'Q' + n(a[0] + ox) + ' ' + n(a[1] + oy) + ' ' + n(a[2] + ox) + ' ' + n(a[3] + oy);
      else if (c.command === 'bezierCurveTo') d += 'C' + n(a[0] + ox) + ' ' + n(a[1] + oy) + ' ' + n(a[2] + ox) + ' ' + n(a[3] + oy) + ' ' + n(a[4] + ox) + ' ' + n(a[5] + oy);
      else if (c.command === 'closePath') d += 'Z';
    });
    x += pos.xAdvance;
  });
  const r = { d, w: Math.round(x * k * 10) / 10 }; outlineCache.set(key, r); return r;
}
const needsOutline = (s) => /[\u0900-\u097F]/.test(String(s || ''));
const fitCitation = (text) => wrap(text, 'serifItalic', 29, 860, 3);
module.exports = { measure, wrap, fitName, fitCitation, outline, needsOutline };
