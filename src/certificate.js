/*
 * certificate.js — the single source of truth for how a certificate looks and moves.
 *
 * It is a pure function of (spec, time). The browser calls it every animation frame for the
 * live view; the server calls it once per video frame and rasterises with resvg. Because both
 * run THIS file, the live page, the MP4, the WebP, the GIF, the PNG and the PDF always match.
 *
 * Loop contract (mode "loop"): frame(0) === frame(T) so the exported video loops seamlessly.
 * Live mode skips the closing fade and keeps the ambient motion going, with a recurring sweep.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CertRenderer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 1080, H = 1350, T = 8, FINAL_T = 5.9, TAU = Math.PI * 2;
  const BADGE = { cx: 540, cy: 425, R: 135 };

  // ---------- small maths helpers ----------
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const eOut = (t) => 1 - Math.pow(1 - t, 3);
  const eInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const eBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const f = (n, d = 2) => { const m = Math.pow(10, d); return Math.round(n * m) / m; };
  const mod = (a, n) => ((a % n) + n) % n;
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function hashStr(s) {
    let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const DEVA = /[\u0900-\u097F]/, needsOutline = (x) => DEVA.test(String(x || ''));
  const SANS_STACK = "Sora,'Noto Sans Devanagari',sans-serif", SERIF_STACK = "'Playfair Display','Noto Sans Devanagari',serif";
  const famSans = (txt) => (DEVA.test(txt) ? "'Noto Sans Devanagari',Sora,sans-serif" : SANS_STACK);
  const famSerif = (txt) => (DEVA.test(txt) ? "'Noto Sans Devanagari','Playfair Display',serif" : SERIF_STACK);
  function ordinal(n) {
    const v = n % 100; if (v >= 11 && v <= 13) return n + 'th';
    return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  }

  // ---------- brand + tiers ----------
  const BRAND = { orange: '#FF7A1A', orangeSoft: '#FFB067', green: '#12A150', greenSoft: '#7BD8A1', gold: '#F5C451' };
  const TIERS = {
    winner:           { label: 'Winner',           code: 'WIN', a: '#F9DA7B', b: '#E39A12', badge: 'laurel',  intensity: 1.0 },
    runner_up:        { label: 'First runner-up',  code: 'RU1', a: '#EEF2F8', b: '#9AA6B8', badge: 'star',    intensity: 0.8 },
    second_runner_up: { label: 'Second runner-up', code: 'RU2', a: '#F0BE8E', b: '#B06A30', badge: 'star',    intensity: 0.7 },
    finalist:         { label: 'Finalist',         code: 'FIN', a: '#7BD8A1', b: '#12A150', badge: 'hex',     intensity: 0.6 },
    participant:      { label: 'Participant',      code: 'PAR', a: '#BFEBD0', b: '#3FAF74', badge: 'rosette', intensity: 0.4 },
    special:          { label: 'Special award',    code: 'SPL', a: '#FFC58A', b: '#FF7A1A', badge: 'shield',  intensity: 0.7 },
  };
  const THEMES = {
    light: { bg0: '#FFFCF7', bg1: '#FFEBD3', bg2: '#E4F7EC', ink: '#14213D', muted: '#59627A', disk: '#FFFDF8', hair: '#14213D', sweep: '#FFFFFF', dark: false },
    dark:  { bg0: '#0B1322', bg1: '#1A2440', bg2: '#0C2A24', ink: '#F6F2E9', muted: '#AAB5CB', disk: '#0F1A33', hair: '#F6F2E9', sweep: '#FFFFFF', dark: true },
  };
  const PALETTES = {
    saffron_wave:  { blobs: [['#FF7A1A', 0.40, 150, 150, 620], ['#F5C451', 0.34, 930, 1210, 560], ['#12A150', 0.16, 980, 220, 340]] },
    emerald_dawn:  { blobs: [['#12A150', 0.30, 140, 1180, 640], ['#7BD8A1', 0.34, 960, 190, 520], ['#FF7A1A', 0.20, 880, 1180, 380]] },
    gold_ember:    { blobs: [['#F5C451', 0.46, 880, 180, 620], ['#FF7A1A', 0.32, 130, 1150, 600], ['#12A150', 0.14, 170, 260, 320]] },
    tricolor_mist: { blobs: [['#FF7A1A', 0.36, 120, 140, 600], ['#FFFFFF', 0.55, 540, 700, 520], ['#12A150', 0.32, 960, 1230, 620]] },
  };

  // ---------- QR + static geometry (computed once per spec) ----------
  function polar(cx, cy, r, a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
  const pt = (p) => f(p[0], 1) + ' ' + f(p[1], 1);

  function guillochePath(r, cx, cy) {
    const k = 6 + Math.floor(r() * 7), rings = 11, d = [];
    const base = 70 + r() * 30, step = 25 + r() * 8, amp0 = 0.05 + r() * 0.05, drift = 0.6 + r() * 1.2;
    for (let i = 0; i < rings; i++) {
      const R = base + i * step, amp = amp0 * (1 + i * 0.12), ph = (i * drift) % TAU, pts = [];
      for (let j = 0; j <= 180; j++) {
        const a = (j / 180) * TAU, rr = R * (1 + amp * Math.cos(k * a + ph));
        pts.push(pt(polar(cx, cy, rr, a)));
      }
      d.push('M' + pts.join('L') + 'Z');
    }
    return { d: d.join(''), symmetry: k };
  }
  function raysPath(r, cx, cy) {
    const n = 72, d = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r1 = 90 + (i % 3) * 18, r2 = 520 + (i % 2 ? 90 : 0) + (i % 6 === 0 ? 40 : 0);
      d.push('M' + pt(polar(cx, cy, r1, a)) + 'L' + pt(polar(cx, cy, r2, a)));
    }
    return { d: d.join(''), symmetry: n / 6 };
  }
  function wavePath(r) {
    const lines = 26, d = [], phase = r() * TAU, k = 1.5 + r() * 2;
    for (let i = 0; i < lines; i++) {
      const y0 = 40 + i * 54, pts = [];
      for (let x = -60; x <= W + 60; x += 30) pts.push(f(x, 0) + ' ' + f(y0 + Math.sin(x / W * TAU * k + phase + i * 0.35) * (22 + i), 1));
      d.push('M' + pts.join('L'));
    }
    return { d: d.join('') };
  }
  function constellation(r) {
    const pts = [];
    for (let i = 0; i < 46; i++) pts.push([r() * W, r() * H]);
    const lines = [], dots = [];
    pts.forEach((p, i) => {
      dots.push('M' + f(p[0], 0) + ' ' + f(p[1], 0) + 'm-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0');
      let best = [];
      pts.forEach((q, j) => { if (i !== j) best.push([Math.hypot(p[0] - q[0], p[1] - q[1]), j]); });
      best.sort((a, b) => a[0] - b[0]);
      best.slice(0, 2).forEach((b) => { if (b[0] < 260) lines.push('M' + pt(p) + 'L' + pt(pts[b[1]])); });
    });
    return { d: lines.join(''), dots: dots.join('') };
  }
  function hexGrid(r) {
    const s = 64, d = [], h = Math.sqrt(3) * s;
    for (let row = -1; row < H / (h / 2) + 2; row++) {
      for (let col = -1; col < W / (s * 1.5) + 2; col++) {
        const cx = col * s * 1.5, cy = row * (h / 2) + (col % 2 ? h / 2 : 0);
        if ((row + col) % 2) continue;
        const pts = []; for (let i = 0; i < 6; i++) pts.push(pt(polar(cx, cy, s * 0.92, (i / 6) * TAU + Math.PI / 6)));
        d.push('M' + pts.join('L') + 'Z');
      }
    }
    return { d: d.join('') };
  }

  function badgeShape(style, R, r) {
    if (style === 'rosette') {
      const pts = []; for (let j = 0; j < 180; j++) { const a = (j / 180) * TAU; pts.push(pt(polar(0, 0, R * (1.08 + 0.05 * Math.cos(28 * a)), a))); }
      return '<path d="M' + pts.join('L') + 'Z"/>';
    }
    if (style === 'star') {
      const pts = []; for (let j = 0; j < 32; j++) { const a = (j / 32) * TAU - Math.PI / 2; pts.push(pt(polar(0, 0, j % 2 ? R * 0.99 : R * 1.22, a))); }
      return '<path d="M' + pts.join('L') + 'Z" stroke-linejoin="round"/>';
    }
    if (style === 'hex') {
      const pts = []; for (let j = 0; j < 6; j++) pts.push(pt(polar(0, 0, R * 1.14, (j / 6) * TAU - Math.PI / 2)));
      return '<path d="M' + pts.join('L') + 'Z" stroke-linejoin="round" stroke-width="14" stroke="url(#tierG)"/>';
    }
    if (style === 'shield') {
      const s = R / 135;
      return '<path d="M' + f(-122 * s) + ' ' + f(-118 * s) + 'H' + f(122 * s) + 'V' + f(8 * s) + 'C' + f(122 * s) + ' ' + f(96 * s) + ' ' + f(48 * s) + ' ' + f(148 * s) + ' 0 ' + f(178 * s) + 'C' + f(-48 * s) + ' ' + f(148 * s) + ' ' + f(-122 * s) + ' ' + f(96 * s) + ' ' + f(-122 * s) + ' ' + f(8 * s) + 'Z" stroke-linejoin="round" stroke-width="10" stroke="url(#tierG)"/>';
    }
    // laurel
    let leaves = '';
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 11; i++) {
        const ang = (90 + side * (12 + i * 14.5)) * Math.PI / 180, p = polar(0, 0, R * 1.13, ang);
        const rot = (ang * 180 / Math.PI) + 90 + side * 28 * -1;
        leaves += '<ellipse cx="0" cy="0" rx="10" ry="26" transform="translate(' + pt(p) + ') rotate(' + f(rot, 1) + ')"/>';
      }
    }
    return '<g>' + leaves + '</g><circle r="' + f(R * 1.02) + '"/>';
  }

  function starPoly(cx, cy, R, r2) {
    const pts = []; for (let j = 0; j < 10; j++) pts.push(pt(polar(cx, cy, j % 2 ? r2 : R, (j / 10) * TAU - Math.PI / 2)));
    return 'M' + pts.join('L') + 'Z';
  }

  const sceneCache = new WeakMap();
  function scene(spec) {
    let s = sceneCache.get(spec); if (s) return s;
    const seed = hashStr(String(spec.id || spec.name || 'cert')), r = rng(seed);
    const tier = TIERS[spec.tier] || TIERS.participant, g = spec.genome || {};
    // fixed draw order so every number below is stable for a given ID
    const rPalette = r(), rPattern = r(), rAngle = r(), rBadge = r(), rSweep = r(), rBlob = r();
    const palKeys = Object.keys(PALETTES), patKeys = ['guilloche', 'rays', 'wave_lines', 'constellation', 'hex_grid'];
    const palette = PALETTES[g.palette] ? g.palette : palKeys[Math.floor(rPalette * palKeys.length)];
    const pattern = patKeys.indexOf(g.pattern) >= 0 ? g.pattern : patKeys[Math.floor(rPattern * patKeys.length)];
    const badge = ['rosette', 'star', 'hex', 'shield', 'laurel'].indexOf(g.badge) >= 0 ? g.badge : tier.badge;
    const angle = (g.accent_angle != null ? g.accent_angle : 20 + rAngle * 50) * Math.PI / 180;
    const rp = rng(seed ^ 0x9e3779b9), prt = [], nP = Math.round(10 + tier.intensity * 16 * (g.motion_intensity ? clamp(g.motion_intensity / 3, 0.3, 1.4) : 1));
    for (let i = 0; i < nP; i++) prt.push({ x: rp() * W, y: rp() * H, s: 1.6 + rp() * 3.4, m: rp() > 0.55 ? 2 : 1, ph: rp(), sp: rp() > 0.7, kx: 1 + Math.floor(rp() * 2), c: rp() });
    const rf = rng(seed ^ 0x85ebca6b), cells = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) cells.push({ x, y, on: rf() > 0.42, c: rf() });
    const rg = rng(seed ^ 0xc2b2ae35);
    let pat = {};
    if (pattern === 'guilloche') pat = guillochePath(rg, BADGE.cx, BADGE.cy);
    else if (pattern === 'rays') pat = raysPath(rg, BADGE.cx, BADGE.cy);
    else if (pattern === 'wave_lines') pat = wavePath(rg);
    else if (pattern === 'constellation') pat = constellation(rg);
    else pat = hexGrid(rg);
    let qrPath = '';
    const qr = spec.qr; if (qr && qr.path) qrPath = qr.path;
    s = { seed, tier, palette, pattern, badge, angle, prt, cells, pat, sweepSkew: 18 + rSweep * 8, blobShift: rBlob,
      shape: badgeShape(badge, BADGE.R, rg), qrPath };
    sceneCache.set(spec, s);
    return s;
  }

  // ---------- frame ----------
  function frameInner(spec, t, opts) {
    opts = opts || {};
    const S = scene(spec), tier = S.tier, th = THEMES[spec.theme] || THEMES.light;
    const live = opts.mode === 'live';
    const p = (a, b) => clamp((t - a) / (b - a));
    const exit = live ? 0 : eInOut(p(7.15, 8.0)), vis = 1 - exit;
    const cx = BADGE.cx, cy = BADGE.cy, R = BADGE.R;
    const o = [], defs = [];
    const SANS = SANS_STACK, SERIF = SERIF_STACK;
    // text helper: uses pre-shaped vector outlines when the server supplied them for this string
    function txt(str, x, y, a) {
      const ol = spec.outlines && spec.outlines[(a.weight >= 600 ? 'b|' : 'r|') + str];
      const fill = a.fill, op = a.opacity != null ? ' fill-opacity="' + a.opacity + '"' : '';
      if (ol) {
        const k = a.size / 1000, w = ol.w * k, x0 = a.anchor === 'middle' ? x - w / 2 : a.anchor === 'end' ? x - w : x;
        return '<path d="' + ol.d + '" transform="translate(' + f(x0, 1) + ' ' + f(y, 1) + ') scale(' + f(k, 5) + ' ' + f(-k, 5) + ')" fill="' + (fill === 'url(#tierText)' ? 'url(#tierTextOB)' : fill) + '"' + op + '/>';
      }
      return '<text x="' + f(x, 1) + '" y="' + f(y, 1) + '"' + (a.anchor ? ' text-anchor="' + a.anchor + '"' : '') + ' font-family="' + (a.serif ? SERIF : SANS) + '" font-weight="' + a.weight + '"'
        + (a.italic ? ' font-style="italic"' : '') + ' font-size="' + a.size + '"' + (a.ls ? ' letter-spacing="' + a.ls + '"' : '') + ' fill="' + fill + '"' + op + '>' + esc(str) + '</text>';
    }

    // gradients -------------------------------------------------
    const dirx = Math.cos(S.angle), diry = Math.sin(S.angle), phase = Math.sin(TAU * t / T) * 260;
    const gx1 = 540 - dirx * 750 + dirx * phase, gy1 = 675 - diry * 750 + diry * phase;
    defs.push('<linearGradient id="bgFlow" gradientUnits="userSpaceOnUse" spreadMethod="reflect" x1="' + f(gx1) + '" y1="' + f(gy1) + '" x2="' + f(gx1 + dirx * 1500) + '" y2="' + f(gy1 + diry * 1500) + '">'
      + '<stop offset="0" stop-color="' + th.bg0 + '"/><stop offset="0.38" stop-color="' + th.bg1 + '"/><stop offset="0.68" stop-color="' + th.bg2 + '"/><stop offset="1" stop-color="' + th.bg0 + '"/></linearGradient>');
    defs.push('<linearGradient id="tierG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + tier.a + '"/><stop offset="1" stop-color="' + tier.b + '"/></linearGradient>');
    defs.push('<linearGradient id="tierText" gradientUnits="userSpaceOnUse" x1="240" y1="0" x2="840" y2="0"><stop offset="0" stop-color="' + tier.b + '"/><stop offset="0.5" stop-color="' + (th.dark ? tier.a : tier.b) + '"/><stop offset="1" stop-color="' + BRAND.orange + '"/></linearGradient>');
    defs.push('<linearGradient id="tierTextOB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + tier.b + '"/><stop offset="0.55" stop-color="' + (th.dark ? tier.a : tier.b) + '"/><stop offset="1" stop-color="' + BRAND.orange + '"/></linearGradient>');
    defs.push('<linearGradient id="brandG" gradientUnits="userSpaceOnUse" x1="96" y1="0" x2="330" y2="0"><stop offset="0" stop-color="' + BRAND.orange + '"/><stop offset="1" stop-color="' + BRAND.green + '"/></linearGradient>');
    defs.push('<linearGradient id="lineG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + BRAND.orange + '" stop-opacity="0"/><stop offset="0.25" stop-color="' + BRAND.orange + '"/><stop offset="0.5" stop-color="' + BRAND.gold + '"/><stop offset="0.75" stop-color="' + BRAND.green + '"/><stop offset="1" stop-color="' + BRAND.green + '" stop-opacity="0"/></linearGradient>');
    defs.push('<linearGradient id="ribO" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFA24D"/><stop offset="1" stop-color="#E4600A"/></linearGradient>');
    defs.push('<linearGradient id="ribG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3CCB80"/><stop offset="1" stop-color="#0D8441"/></linearGradient>');
    defs.push('<radialGradient id="sheen" cx="0.3" cy="0.22" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.65"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></radialGradient>');
    defs.push('<radialGradient id="halo"><stop offset="0" stop-color="' + tier.a + '" stop-opacity="0.65"/><stop offset="1" stop-color="' + tier.a + '" stop-opacity="0"/></radialGradient>');
    // rotating border gradient (conic-gradient look)
    const bang = 360 * t / T;
    defs.push('<linearGradient id="borderG" gradientUnits="userSpaceOnUse" x1="26" y1="26" x2="1054" y2="1324" gradientTransform="rotate(' + f(bang, 1) + ' 540 675)">'
      + '<stop offset="0" stop-color="' + BRAND.orange + '"/><stop offset="0.28" stop-color="' + BRAND.gold + '"/><stop offset="0.5" stop-color="' + BRAND.green + '"/><stop offset="0.78" stop-color="' + BRAND.gold + '"/><stop offset="1" stop-color="' + BRAND.orange + '"/></linearGradient>');
    // holographic sweep band
    const sw = th.dark
      ? '<stop offset="0" stop-color="#FF9A4D" stop-opacity="0"/><stop offset="0.36" stop-color="#FF9A4D" stop-opacity="0.22"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.55"/><stop offset="0.64" stop-color="#4FD18F" stop-opacity="0.22"/><stop offset="1" stop-color="#4FD18F" stop-opacity="0"/>'
      : '<stop offset="0" stop-color="#FF9A4D" stop-opacity="0"/><stop offset="0.34" stop-color="#FFB067" stop-opacity="0.28"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.95"/><stop offset="0.66" stop-color="#7BD8A1" stop-opacity="0.30"/><stop offset="1" stop-color="#7BD8A1" stop-opacity="0"/>';
    defs.push('<linearGradient id="sweepG" x1="0" y1="0" x2="1" y2="0">' + sw + '</linearGradient>');
    defs.push('<clipPath id="cardClip"><rect x="26" y="26" width="1028" height="1298" rx="46"/></clipPath>');
    defs.push('<clipPath id="innerClip"><rect x="40" y="40" width="1000" height="1270" rx="38"/></clipPath>');

    // background ------------------------------------------------
    o.push('<rect width="' + W + '" height="' + H + '" fill="url(#bgFlow)"/>');
    const pal = PALETTES[S.palette], ba = th.dark ? 0.8 : 1;
    pal.blobs.forEach((b, i) => {
      const k = 1 + (i % 2), ph = (i * 0.31 + S.blobShift) % 1;
      const bx = b[2] + Math.cos(TAU * (k * t / T + ph)) * 70, by = b[3] + Math.sin(TAU * (k * t / T + ph)) * 60;
      defs.push('<radialGradient id="blob' + i + '"><stop offset="0" stop-color="' + b[0] + '" stop-opacity="' + f(b[1] * ba) + '"/><stop offset="1" stop-color="' + b[0] + '" stop-opacity="0"/></radialGradient>');
      o.push('<circle cx="' + f(bx) + '" cy="' + f(by) + '" r="' + b[4] + '" fill="url(#blob' + i + ')"/>');
    });

    // security pattern ------------------------------------------
    {
      const pa = th.dark ? 0.16 : 0.13;
      let tr = '';
      if (S.pattern === 'guilloche' || S.pattern === 'rays') tr = ' transform="rotate(' + f(360 / S.pat.symmetry * (t / T), 3) + ' ' + cx + ' ' + cy + ')"';
      else tr = ' transform="translate(' + f(Math.sin(TAU * t / T) * 26, 1) + ' ' + f(Math.cos(TAU * t / T) * 18, 1) + ')"';
      let body = '<path d="' + S.pat.d + '" fill="none" stroke="' + tier.b + '" stroke-width="1.15" stroke-opacity="' + pa + '"/>';
      if (S.pat.dots) body += '<path d="' + S.pat.dots + '" fill="' + tier.b + '" fill-opacity="' + pa * 1.8 + '"/>';
      o.push('<g clip-path="url(#innerClip)"><g' + tr + '>' + body + '</g></g>');
    }

    // particles --------------------------------------------------
    S.prt.forEach((q, i) => {
      const y = mod(q.y - q.m * H * (t / T), H), x = q.x + Math.sin(TAU * (q.kx * t / T + q.ph)) * 14;
      const edge = Math.sin(Math.PI * y / H), tw = 0.5 + 0.5 * Math.sin(TAU * (2 * t / T + q.ph));
      const a = f(edge * (0.25 + 0.55 * tw) * (th.dark ? 0.95 : 0.8));
      const col = q.c < 0.45 ? tier.a : q.c < 0.75 ? BRAND.orange : BRAND.green;
      if (q.sp) o.push('<path d="M' + f(x) + ' ' + f(y - q.s * 3) + 'L' + f(x + q.s * 0.8) + ' ' + f(y - q.s * 0.8) + 'L' + f(x + q.s * 3) + ' ' + f(y) + 'L' + f(x + q.s * 0.8) + ' ' + f(y + q.s * 0.8) + 'L' + f(x) + ' ' + f(y + q.s * 3) + 'L' + f(x - q.s * 0.8) + ' ' + f(y + q.s * 0.8) + 'L' + f(x - q.s * 3) + ' ' + f(y) + 'L' + f(x - q.s * 0.8) + ' ' + f(y - q.s * 0.8) + 'Z" fill="' + col + '" fill-opacity="' + a + '"/>');
      else o.push('<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(q.s) + '" fill="' + col + '" fill-opacity="' + a + '"/>');
    });

    // border -----------------------------------------------------
    {
      const bx = 26, by = 26, bw = 1028, bh = 1298, rr = 46;
      const L = 2 * (bw - 2 * rr) + 2 * (bh - 2 * rr) + TAU * rr;
      const d = 'M' + (bx + rr) + ' ' + by + 'H' + (bx + bw - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (bx + bw) + ' ' + (by + rr) + 'V' + (by + bh - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (bx + bw - rr) + ' ' + (by + bh) + 'H' + (bx + rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + bx + ' ' + (by + bh - rr) + 'V' + (by + rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (bx + rr) + ' ' + by + 'Z';
      const draw = eInOut(p(0, 1.15)), glow = (0.75 + 0.25 * Math.sin(TAU * 2 * t / T)) * vis * draw;
      const dash = ' stroke-dasharray="' + f(L * draw, 1) + ' ' + f(L, 1) + '" stroke-linecap="round" fill="none"';
      [[24, 0.10], [15, 0.16], [8, 0.26]].forEach((w) => o.push('<path d="' + d + '" stroke="url(#borderG)" stroke-width="' + w[0] + '" stroke-opacity="' + f(w[1] * glow * (th.dark ? 1.25 : 1)) + '"' + dash + '/>'));
      o.push('<path d="' + d + '" stroke="url(#borderG)" stroke-width="4.5" stroke-opacity="' + f(vis * clamp(draw * 25)) + '"' + dash + '/>');
      // travelling comet (two laps per loop)
      const cA = eOut(p(1.0, 1.7)) * vis;
      if (cA > 0.01) {
        const cl = L * 0.11, pos = L * mod(2 * t / T, 1);
        const cd = ' stroke-dasharray="' + f(cl, 1) + ' ' + f(L - cl, 1) + '" stroke-dashoffset="' + f(-pos, 1) + '" stroke-linecap="round" fill="none"';
        o.push('<path d="' + d + '" stroke="' + BRAND.orange + '" stroke-width="16" stroke-opacity="' + f(0.22 * cA) + '"' + cd + '/>');
        o.push('<path d="' + d + '" stroke="' + BRAND.gold + '" stroke-width="8" stroke-opacity="' + f(0.55 * cA) + '"' + cd + '/>');
        o.push('<path d="' + d + '" stroke="#FFFFFF" stroke-width="3.2" stroke-opacity="' + f(0.95 * cA) + '"' + cd + '/>');
      }
      const ha = eOut(p(0.3, 1.2)) * vis;
      o.push('<rect x="54" y="54" width="972" height="1242" rx="32" fill="none" stroke="' + th.hair + '" stroke-opacity="' + f(0.16 * ha) + '" stroke-width="1.5"/>');
      [[54, 54], [1026, 54], [54, 1296], [1026, 1296]].forEach((c) => o.push('<path d="M' + c[0] + ' ' + (c[1] - 9) + 'l9 9l-9 9l-9 -9Z" fill="url(#tierG)" fill-opacity="' + f(ha) + '"/>'));
    }

    // header -----------------------------------------------------
    {
      const e = eOut(p(0.3, 1.2)) * vis, dy = (1 - eOut(p(0.3, 1.2))) * -14;
      o.push('<g opacity="' + f(e) + '" transform="translate(0 ' + f(dy, 1) + ')">');
      if (spec.logo) o.push('<image href="' + esc(spec.logo) + '" x="96" y="78" width="260" height="76" preserveAspectRatio="xMinYMid meet"/>');
      else o.push('<text x="96" y="130" font-family="' + SANS + '" font-weight="700" font-size="46" letter-spacing="-0.5" fill="url(#brandG)">' + esc((spec.orgName || 'HackIndia')) + '</text>');
      o.push(txt(spec.eventEdition || '', 98, 162, { size: 19, weight: 400, fill: th.muted }));
      o.push('<text x="984" y="124" text-anchor="end" font-family="' + SANS + '" font-weight="600" font-size="21" fill="' + th.ink + '">' + esc(spec.eventDate || '') + '</text>');
      o.push(txt(spec.eventLocation || '', 984, 154, { size: 19, weight: 400, fill: th.muted, anchor: 'end' }));
      o.push('</g>');
    }
    // title
    {
      const e = eOut(p(0.5, 1.4)) * vis;
      o.push('<g opacity="' + f(e) + '" transform="translate(0 ' + f((1 - eOut(p(0.5, 1.4))) * 10, 1) + ')">');
      o.push('<text x="540" y="232" text-anchor="middle" font-family="' + SANS + '" font-weight="600" font-size="27" letter-spacing="9" fill="' + th.ink + '">CERTIFICATE OF ACHIEVEMENT</text>');
      const lw = 220 * eOut(p(0.6, 1.5));
      o.push('<path d="M' + f(540 - 40 - lw) + ' 260H' + f(540 - 40) + 'M' + f(540 + 40) + ' 260H' + f(540 + 40 + lw) + '" stroke="url(#tierG)" stroke-width="2" stroke-linecap="round"/>');
      o.push('<path d="M540 250l10 10l-10 10l-10 -10Z" fill="url(#tierG)"/>');
      o.push('</g>');
    }

    // badge ------------------------------------------------------
    {
      const bp = p(0.8, 1.75), e = clamp(bp * 3) * vis, sc = Math.max(0.001, eBack(bp)), rot = -16 * (1 - eOut(bp));
      const pulse = 0.8 + 0.2 * Math.sin(TAU * 2 * t / T);
      o.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + f(R * 2.05 * sc) + '" fill="url(#halo)" opacity="' + f(e * pulse * (th.dark ? 0.9 : 0.8)) + '"/>');
      o.push('<g opacity="' + f(e) + '" transform="translate(' + cx + ' ' + cy + ') rotate(' + f(rot, 2) + ') scale(' + f(sc, 3) + ')">');
      // ribbons
      o.push('<g transform="rotate(10 -50 70)"><path d="M-82 62H-18V196L-50 172L-82 196Z" fill="url(#ribO)"/></g>');
      o.push('<g transform="rotate(-10 50 70)"><path d="M18 62H82V196L50 172L18 196Z" fill="url(#ribG)"/></g>');
      // body
      o.push('<g fill="url(#tierG)" stroke="#fff" stroke-opacity="0.55" stroke-width="3">' + S.shape + '</g>');
      o.push('<circle r="' + f(R * 0.9) + '" fill="none" stroke="' + tier.b + '" stroke-width="7"/>');
      o.push('<circle r="' + f(R * 0.82) + '" fill="' + th.disk + '" stroke="' + tier.a + '" stroke-width="2.5"/>');
      o.push('<circle r="' + f(R * 0.9) + '" fill="url(#sheen)" opacity="0.7"/>');
      // lit ticks (progress ring)
      const lit = eOut(p(3.3, 4.4)), nT = 60; let tk = '';
      for (let i = 0; i < nT; i++) {
        const a = (i / nT) * TAU - Math.PI / 2, on = i / nT < lit - 1e-6;
        const a1 = polar(0, 0, R * 0.70, a), a2 = polar(0, 0, R * 0.77, a);
        tk += '<path d="M' + pt(a1) + 'L' + pt(a2) + '" stroke="' + (on ? tier.b : th.hair) + '" stroke-opacity="' + (on ? 1 : 0.16) + '" stroke-width="3" stroke-linecap="round"/>';
      }
      o.push(tk);
      // centre content
      if (spec.rank != null) {
        const n = Math.round(spec.rank * eOut(p(3.3, 4.4))), sz = String(spec.rank).length >= 3 ? 78 : String(spec.rank).length === 2 ? 96 : 116;
        o.push('<text x="0" y="-44" text-anchor="middle" font-family="' + SANS + '" font-weight="600" font-size="14" letter-spacing="3.5" fill="' + th.muted + '">FINAL RANK</text>');
        o.push('<text x="0" y="' + f(sz * 0.36 + 6) + '" text-anchor="middle" font-family="' + SERIF + '" font-weight="900" font-size="' + sz + '" fill="' + th.ink + '">' + n + '</text>');
      } else {
        o.push('<path d="' + starPoly(0, -6, 52, 22) + '" fill="url(#tierG)" stroke="' + tier.b + '" stroke-width="2" stroke-linejoin="round"/>');
        o.push('<text x="0" y="62" text-anchor="middle" font-family="' + SANS + '" font-weight="600" font-size="16" letter-spacing="4" fill="' + th.muted + '">' + esc((spec.tier === 'special' ? 'AWARD' : 'ACHIEVER')) + '</text>');
      }
      o.push('</g>');
      // sparkle burst on pop
      const bu = p(1.2, 2.2);
      if (bu > 0 && bu < 1 && !opts.noBurst) {
        let rays = ''; const ba2 = (1 - bu) * 0.9 * vis;
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + 0.2, r1 = R * (1.15 + 0.9 * eOut(bu)), r2 = r1 + 20 + (i % 2) * 14; rays += 'M' + pt(polar(cx, cy, r1, a)) + 'L' + pt(polar(cx, cy, r2, a)); }
        o.push('<path d="' + rays + '" stroke="' + tier.a + '" stroke-width="4" stroke-linecap="round" stroke-opacity="' + f(ba2) + '" fill="none"/>');
      }
    }

    // name -------------------------------------------------------
    const lines = spec.nameLines && spec.nameLines.length ? spec.nameLines : [spec.name || ''], nsize = spec.nameSize || 84;
    const lh = nsize * 1.06, first = 692 + nsize * 0.72;
    const lastBase = first + (lines.length - 1) * lh;
    {
      const e = p(1.5, 2.8), ee = eOut(e);
      o.push('<g opacity="' + f(clamp(e * 4) * vis) + '"><text x="540" y="668" text-anchor="middle" font-family="' + SANS + '" font-weight="400" font-size="23" letter-spacing="0.6" fill="' + th.muted + '">This certificate is proudly presented to</text></g>');
      const pos = ee * 1.3;
      defs.push('<linearGradient id="wipeG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="' + f(clamp(pos - 0.3)) + '" stop-color="#fff"/><stop offset="' + f(clamp(pos)) + '" stop-color="#000"/><stop offset="1" stop-color="#000"/></linearGradient>');
      defs.push('<mask id="nameMask" maskUnits="userSpaceOnUse" x="40" y="' + (first - nsize) + '" width="1000" height="' + f(lines.length * lh + 60) + '"><rect x="40" y="' + (first - nsize) + '" width="1000" height="' + f(lines.length * lh + 60) + '" fill="url(#wipeG)"/></mask>');
      let tx = '';
      lines.forEach((ln, i) => { tx += txt(ln, 540, first + i * lh, { size: nsize, weight: 700, serif: true, fill: th.ink, anchor: 'middle' }); });
      o.push('<g opacity="' + f(vis) + '" mask="url(#nameMask)" transform="translate(0 ' + f((1 - ee) * 16, 1) + ')">' + tx + '</g>');
      const uw = 250 * eOut(p(2.3, 3.1)), uy = lastBase + 32;
      o.push('<g opacity="' + f(vis) + '"><path d="M' + f(540 - uw) + ' ' + f(uy) + 'H' + f(540 + uw) + '" stroke="url(#lineG)" stroke-width="3.5" stroke-linecap="round"/></g>');
    }
    // tier title + track -----------------------------------------
    const tierY = lastBase + 102;
    {
      const e = p(2.5, 3.4), ee = eOut(e), tl = spec.tier === 'special' && spec.award ? spec.award : tier.label;
      const tsz = tl.length > 22 ? 34 : tl.length > 16 ? 40 : 48;
      o.push('<g opacity="' + f(ee * vis) + '" transform="translate(0 ' + f((1 - ee) * 18, 1) + ')">');
      o.push(txt(needsOutline(tl) ? tl : tl.toUpperCase(), 540, tierY, { size: tsz, weight: 700, ls: 3, fill: 'url(#tierText)', anchor: 'middle' }));
      const tr = [spec.track ? spec.track : '', spec.tier === 'special' && spec.award ? tier.label : ''].filter(Boolean).join('  |  ');
      if (tr) o.push(txt(tr, 540, tierY + 42, { size: 23, weight: 500, fill: th.ink, opacity: 0.82, anchor: 'middle' }));
      o.push('</g>');
    }
    // citation + team --------------------------------------------
    {
      const cl = (spec.citationLines || []).slice(0, lines.length > 1 ? 2 : 3), y0 = tierY + 90, clh = 38;
      cl.forEach((ln, i) => {
        const e = eOut(p(3.0 + i * 0.25, 3.9 + i * 0.25));
        o.push(txt(ln, 540, y0 + i * clh + (1 - e) * 8, { size: 29, weight: 400, serif: true, italic: true, fill: th.ink, opacity: f(0.88 * e * vis), anchor: 'middle' }));
      });
      const sub = [spec.team, spec.project].filter(Boolean).join('  ·  ');
      if (sub) { const e = eOut(p(3.6, 4.4)); o.push('<text x="540" y="' + f(y0 + (cl.length - 1) * clh + 44) + '" text-anchor="middle" font-family="' + famSans(sub) + '" font-weight="500" font-size="21" fill="' + th.muted + '" fill-opacity="' + f(e * vis) + '">' + esc(sub.length > 70 ? sub.slice(0, 69) + '…' : sub) + '</text>'); }
    }
    // footer -------------------------------------------------------
    {
      const e = eOut(p(4.1, 5.0)) * vis;
      o.push('<g opacity="' + f(e) + '" transform="translate(0 ' + f((1 - eOut(p(4.1, 5.0))) * 12, 1) + ')">');
      o.push('<path d="M96 1136H984" stroke="' + th.hair + '" stroke-opacity="0.16" stroke-width="1.5"/>');
      // fingerprint (identicon from the ID)
      let fp = '';
      S.cells.forEach((c) => {
        if (!c.on) return; const col = c.c < 0.4 ? tier.b : c.c < 0.7 ? BRAND.orange : BRAND.green;
        fp += '<rect x="' + (96 + c.x * 9) + '" y="' + (1162 + c.y * 9) + '" width="8" height="8" rx="2" fill="' + col + '"/>';
        if (c.x < 2) fp += '<rect x="' + (96 + (4 - c.x) * 9) + '" y="' + (1162 + c.y * 9) + '" width="8" height="8" rx="2" fill="' + col + '"/>';
      });
      o.push(fp);
      o.push(txt(spec.eventName || '', 162, 1180, { size: 22, weight: 600, fill: th.ink }));
      o.push('<text x="162" y="1208" font-family="' + SANS + '" font-weight="400" font-size="19" fill="' + th.muted + '">' + esc([spec.eventDate, spec.eventLocation].filter(Boolean).join('  ·  ')) + '</text>');
      o.push('<text x="96" y="1252" font-family="' + SANS + '" font-weight="600" font-size="21" letter-spacing="1.4" fill="' + th.ink + '">' + esc(spec.id || '') + '</text>');
      o.push('<text x="96" y="1278" font-family="' + SANS + '" font-weight="400" font-size="16" fill="' + th.muted + '">' + esc(spec.verifyShort || '') + '</text>');
      o.push('<text x="838" y="1196" text-anchor="end" font-family="' + SANS + '" font-weight="600" font-size="19" fill="' + th.ink + '">Scan to verify</text>');
      o.push('<text x="838" y="1220" text-anchor="end" font-family="' + SANS + '" font-weight="400" font-size="16" fill="' + th.muted + '">Digitally signed credential</text>');
      // QR on a white plate
      const q = spec.qr; if (q && q.path) {
        const box = 132, qx = 852, qy = 1152, pad = 10, m = (box - pad * 2) / q.n;
        o.push('<rect x="' + qx + '" y="' + qy + '" width="' + box + '" height="' + box + '" rx="14" fill="#FFFFFF" stroke="' + th.hair + '" stroke-opacity="0.12"/>');
        o.push('<path transform="translate(' + (qx + pad) + ' ' + (qy + pad) + ') scale(' + f(m, 4) + ')" d="' + q.path + '" fill="#14213D" shape-rendering="crispEdges"/>');
      }
      o.push('</g>');
    }

    // light sweep (left to right) ----------------------------------
    {
      let sp = -1, sp2 = -1;
      if (live) { if (t >= 4.0) { const c = (t - 4.0) % 7.0; if (c < 1.35) sp = c / 1.35; } }
      else { const a = p(4.0, 5.35); if (a > 0 && a < 1) sp = a; if (tier.intensity >= 0.9) { const b = p(6.0, 6.95); if (b > 0 && b < 1) sp2 = b; } }
      [sp, sp2].forEach((v) => {
        if (v <= 0 || v >= 1) return; const x = lerp(-330, 1650, eInOut(v));
        o.push('<g clip-path="url(#cardClip)"><rect x="0" y="-60" width="320" height="' + (H + 120) + '" fill="url(#sweepG)" transform="translate(' + f(x) + ' 0) skewX(-' + f(S.sweepSkew, 1) + ')" opacity="' + f(Math.sin(Math.PI * clamp(v * 1.04)) * 1) + '"/></g>');
      });
    }

    return '<defs>' + defs.join('') + '</defs>' + o.join('');
  }

  // opts.uid namespaces every gradient/mask/clip id so several certificates can share one HTML page
  function nsIds(str, uid) {
    return str.replace(/ id="([A-Za-z0-9]+)"/g, ' id="' + uid + '$1"').replace(/url\(#([A-Za-z0-9]+)\)/g, 'url(#' + uid + '$1)');
  }
  function renderFrame(spec, t, opts) {
    let inner = frameInner(spec, t, opts);
    if (opts && opts.uid) inner = nsIds(inner, opts.uid);
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' + inner + '</svg>';
  }

  // 1200x630 link-preview card: copy on the left, the certificate itself on the right
  function ogSVG(spec) {
    const th = THEMES[spec.theme] || THEMES.light, S = scene(spec), tier = S.tier, sc = 590 / H;
    const SANS = "Sora,'Noto Sans Devanagari',sans-serif", SERIF = "'Playfair Display','Noto Sans Devanagari',serif";
    const name = spec.name || '', parts = name.length > 18 && name.indexOf(' ') > 0 ? (function () {
      const w = name.split(' '); let best = 0, bd = 1e9, acc = 0; const tot = name.length;
      w.forEach((x, i) => { acc += x.length + 1; if (i < w.length - 1 && Math.abs(acc - tot / 2) < bd) { bd = Math.abs(acc - tot / 2); best = i; } });
      return [w.slice(0, best + 1).join(' '), w.slice(best + 1).join(' ')];
    })() : [name];
    const longest = Math.max.apply(null, parts.map((x) => x.length)), nsz = Math.max(30, Math.min(70, 560 / (longest * 0.56)));
    const tl = spec.tier === 'special' && spec.award ? spec.award : tier.label;
    let y = 250;
    const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">',
      '<defs><linearGradient id="ogbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + th.bg0 + '"/><stop offset="0.6" stop-color="' + th.bg1 + '"/><stop offset="1" stop-color="' + th.bg2 + '"/></linearGradient>',
      '<linearGradient id="ogTier" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="520" y2="0"><stop offset="0" stop-color="' + tier.b + '"/><stop offset="1" stop-color="' + BRAND.orange + '"/></linearGradient>',
      '<linearGradient id="ogBrand" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="260" y2="0"><stop offset="0" stop-color="' + BRAND.orange + '"/><stop offset="1" stop-color="' + BRAND.green + '"/></linearGradient></defs>',
      '<rect width="1200" height="630" fill="url(#ogbg)"/>',
      '<text x="60" y="84" font-family="' + SANS + '" font-weight="700" font-size="34" fill="url(#ogBrand)">' + esc(spec.orgName || 'HackIndia') + '</text>',
      '<text x="60" y="150" font-family="' + SANS + '" font-weight="600" font-size="19" letter-spacing="3" fill="' + th.muted + '">VERIFIED DIGITAL CREDENTIAL</text>',
      '<text x="60" y="' + y + '" font-family="' + SANS + '" font-weight="700" font-size="30" letter-spacing="2" fill="url(#ogTier)">' + esc(tl.toUpperCase()) + '</text>'];
    parts.forEach((ln, i) => out.push('<text x="60" y="' + f(y + 62 + nsz * 0.2 + i * nsz * 1.08) + '" font-family="' + famSerif(ln) + '" font-weight="700" font-size="' + f(nsz) + '" fill="' + th.ink + '">' + esc(ln) + '</text>'));
    const yb = y + 62 + nsz * 0.2 + (parts.length - 1) * nsz * 1.08 + 56;
    out.push('<text x="60" y="' + f(yb) + '" font-family="' + SANS + '" font-weight="500" font-size="24" fill="' + th.ink + '" fill-opacity="0.85">' + esc(spec.eventName || '') + '</text>');
    out.push('<text x="60" y="' + f(yb + 34) + '" font-family="' + SANS + '" font-weight="400" font-size="20" fill="' + th.muted + '">' + esc([spec.track, spec.eventDate].filter(Boolean).join('  ·  ')) + '</text>');
    out.push('<text x="60" y="582" font-family="' + SANS + '" font-weight="600" font-size="18" letter-spacing="1.2" fill="' + th.muted + '">' + esc(spec.id || '') + '</text>');
    const tx = 1200 - 60 - W * sc;
    out.push('<rect x="' + f(tx + 8) + '" y="48" width="' + f(W * sc) + '" height="590" rx="26" fill="#000" fill-opacity="0.10"/>');
    out.push('<g transform="translate(' + f(tx) + ' 20) scale(' + f(sc, 4) + ')">' + frameInner(spec, FINAL_T, { mode: 'live', noBurst: true }) + '</g>');
    out.push('</svg>');
    return out.join('');
  }

  return { W, H, T, FINAL_T, TIERS, THEMES, BRAND, PALETTES, renderFrame, frameInner, ogSVG, hashStr, rng, ordinal, esc };
});
