'use strict';
// Business logic shared by the REST API and the AI agent, so both do exactly the same thing.
const path = require('path');
const fs = require('fs');
const { db, save, audit } = require('./store');
const cfg = require('./config');
const ids = require('./ids');
const ai = require('./ai');
const queue = require('./queue');
const { buildSpec, verifyUrl } = require('./spec');
const R = require('./certificate');
const { sendCertificateEmail } = require('./mailer');

const mediaDir = (id) => path.join(cfg.MEDIA, id);
const nowIso = () => new Date().toISOString();

// ---- events --------------------------------------------------------------------------------
function eventCodeFor(name, date) {
  const initials = String(name).replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => (/^\d+$/.test(w) ? '' : w[0])).join('').toUpperCase().slice(0, 3) || 'EV';
  const yr = String(date || new Date().getFullYear()).slice(2, 4).padStart(2, '0'); return (initials + yr).slice(0, 5);
}
function createEvent(b) {
  if (!b.name || !String(b.name).trim()) throw httpErr(400, 'Event name is required.');
  const id = 'ev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const date = b.date || new Date().toISOString().slice(0, 10);
  const ev = { id, name: String(b.name).trim().slice(0, 100), edition: String(b.edition || '').slice(0, 80), date, location: String(b.location || '').slice(0, 80), orgName: String(b.orgName || cfg.ORG_NAME).slice(0, 40),
    code: String(b.code || eventCodeFor(b.name, date)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'HI26', theme: b.theme === 'dark' ? 'dark' : 'light', styles: {}, tierRules: {}, createdAt: nowIso() };
  db.events[id] = ev; save(); audit('admin', 'event.create', ev.name); return ev;
}
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }

// ---- look & feel -----------------------------------------------------------------------------
const DEFAULT_STYLE = { winner: { palette: 'gold_ember' }, runner_up: { palette: 'saffron_wave' }, second_runner_up: { palette: 'saffron_wave' }, finalist: { palette: 'emerald_dawn' }, participant: { palette: 'tricolor_mist' }, special: { palette: 'tricolor_mist' } };
const PATTERN_BY_TRACK = [[/ai|ml|machine|data/i, 'constellation'], [/web3|block|crypto|chain/i, 'hex_grid'], [/iot|hardware|robot/i, 'wave_lines'], [/health|bio|med/i, 'guilloche']];
function genomeFor(cert, ev) {
  const st = Object.assign({}, DEFAULT_STYLE[cert.tier], (ev.styles || {})[cert.tier] || {}), g = { palette: st.palette };
  if (st.pattern) g.pattern = st.pattern; else { const m = PATTERN_BY_TRACK.find((p) => p[0].test(cert.track || '')); if (m && cert.tier !== 'participant') g.pattern = m[1]; }
  if (st.badge) g.badge = st.badge; return g;
}
const themeFor = (cert, ev) => ((ev.styles || {})[cert.tier] || {}).theme || ev.theme || 'light';

// ---- certificates -----------------------------------------------------------------------------
function allocId(ev, tier) { for (let i = 0; i < 20; i++) { const id = ids.makeId(ev.code, tier); if (!db.certs[id]) return id; } throw new Error('Could not allocate a unique ID'); }
const dedupeKey = (ev, r) => [ev.id, (r.email || '').toLowerCase(), r.name.toLowerCase(), (r.team || '').toLowerCase(), r.rank == null ? '' : r.rank].join('|');

async function generate(ev, rows) {
  const have = new Set(Object.values(db.certs).filter((c) => c.eventId === ev.id).map((c) => c.dedupeKey));
  const created = [], skipped = [];
  rows.filter((r) => !r.skip && r.name).forEach((r) => {
    const dk = dedupeKey(ev, r); if (have.has(dk)) { skipped.push(r.name); return; } have.add(dk);
    const c = { verificationId: allocId(ev, r.tier), eventId: ev.id, name: r.name.slice(0, 120), email: r.emailBad ? '' : (r.email || ''), team: (r.team || '').slice(0, 80), track: (r.track || '').slice(0, 60), project: (r.project || '').slice(0, 80),
      rank: r.rank == null ? null : r.rank, tier: r.tier, award: r.tier === 'special' ? (r.award || 'Special Award').slice(0, 40) : null, issuedAt: nowIso(), status: 'valid', dedupeKey: dk,
      media: { stills: false, video: 'queued', progress: 0 }, stats: { views: 0, verifies: 0, downloads: {}, shares: {} } };
    c.signature = ids.signPayload(c); db.certs[c.verificationId] = c; created.push(c);
  });
  // citations in batch (AI when available, constrained template otherwise)
  const cit = await ai.citations(created, ev);
  created.forEach((c) => { c.citation = cit.out[c.verificationId]; c.genome = genomeFor(c, ev); c.theme = themeFor(c, ev); });
  save(); created.forEach((c) => queueRender(c)); audit('admin', 'certs.generate', `${created.length} created, ${skipped.length} duplicates skipped (${ev.name})`);
  return { created: created.length, skipped: skipped.length, usedAI: cit.usedAI };
}
function specFor(cert) { return buildSpec(cert, db.events[cert.eventId]); }
function queueRender(cert, opts) {
  opts = opts || {}; const spec = specFor(cert), dir = mediaDir(cert.verificationId);
  cert.media.video = 'queued'; cert.media.progress = 0; cert.media.error = null; if (opts.resetStills) cert.media.stills = false; save();
  queue.enqueue('stills', cert.verificationId, { type: 'stills', spec, dir });
  queue.enqueue('video', cert.verificationId, { type: 'video', spec, dir });
}
queue.on({
  progress(job, p) { const c = db.certs[job.id]; if (c) { c.media.video = 'rendering'; c.media.progress = Math.round(p * 100); } },
  done(job, m) {
    const c = db.certs[job.id]; if (!c) return;
    if (job.type === 'stills') { c.media.stills = true; c.media.sizes = Object.assign(c.media.sizes || {}, m.sizes); }
    else { c.media.video = 'ready'; c.media.progress = 100; c.media.sizes = m.result.sizes; c.media.ms = m.result.ms; c.media.info = m.result.video; c.media.renderedAt = nowIso(); }
    save();
  },
  error(job, e) { const c = db.certs[job.id]; console.error('[render] ' + job.id + ': ' + e.message); if (c && job.type !== 'stills') { c.media.video = 'error'; c.media.error = e.message; save(); } },
});
function resumeUnfinished() {
  Object.values(db.certs).forEach((c) => {
    const need = !c.media.stills || c.media.video !== 'ready'; if (!need) return;
    if (!fs.existsSync(path.join(mediaDir(c.verificationId), 'cert.png'))) c.media.stills = false;
    const spec = specFor(c), dir = mediaDir(c.verificationId);
    if (!c.media.stills) queue.enqueue('stills', c.verificationId, { type: 'stills', spec, dir });
    if (c.media.video !== 'ready') { c.media.video = 'queued'; queue.enqueue('video', c.verificationId, { type: 'video', spec, dir }); }
  }); save();
}

// ---- lifecycle --------------------------------------------------------------------------------
const find = (id) => db.certs[ids.normalizeId(id)];
function revoke(id, reason, actor) { const c = find(id); if (!c) throw httpErr(404, 'No certificate with ID ' + id); c.status = 'revoked'; c.revokedAt = nowIso(); c.revokeReason = String(reason || '').slice(0, 200); save(); audit(actor || 'admin', 'cert.revoke', c.verificationId + ' ' + (reason || '')); return c; }
function restore(id, actor) { const c = find(id); if (!c) throw httpErr(404, 'No certificate with ID ' + id); c.status = 'valid'; c.revokedAt = null; c.revokeReason = ''; save(); audit(actor || 'admin', 'cert.restore', c.verificationId); return c; }
function regenerate(id) { const c = find(id); if (!c) throw httpErr(404, 'No certificate with ID ' + id); const ev = db.events[c.eventId]; c.genome = genomeFor(c, ev); c.theme = themeFor(c, ev); queueRender(c, { resetStills: false }); audit('admin', 'cert.regenerate', c.verificationId); return c; }
function setStyle(eventId, tier, patch) {
  const ev = db.events[eventId]; if (!ev) throw httpErr(404, 'Event not found');
  const ok = { palette: Object.keys(R.PALETTES), pattern: ['guilloche', 'rays', 'wave_lines', 'constellation', 'hex_grid'], badge: ['rosette', 'star', 'hex', 'shield', 'laurel'], theme: ['light', 'dark'] };
  const clean = {}; Object.keys(patch || {}).forEach((k) => { if (ok[k] && ok[k].includes(patch[k])) clean[k] = patch[k]; });
  if (!Object.keys(clean).length) throw httpErr(400, 'Nothing valid to change. Options: palette ' + ok.palette.join(', ') + '; theme light or dark; pattern ' + ok.pattern.join(', ') + '; badge ' + ok.badge.join(', ') + '.');
  const tiers = tier === 'all' ? Object.keys(R.TIERS) : [tier]; if (tiers.some((t) => !R.TIERS[t])) throw httpErr(400, 'Unknown tier ' + tier);
  ev.styles = ev.styles || {}; tiers.forEach((t) => { ev.styles[t] = Object.assign({}, ev.styles[t] || {}, clean); });
  let n = 0; Object.values(db.certs).forEach((c) => { if (c.eventId === eventId && tiers.includes(c.tier)) { c.genome = genomeFor(c, ev); c.theme = themeFor(c, ev); queueRender(c); n++; } });
  save(); audit('admin', 'style.set', `${eventId} ${tier} ${JSON.stringify(clean)} -> ${n} certificates`); return { tiers, applied: clean, regenerated: n };
}

// ---- views & stats ----------------------------------------------------------------------------
function summary(c) {
  return { id: c.verificationId, name: c.name, tier: c.tier, award: c.award, rank: c.rank, team: c.team, track: c.track, email: c.email ? c.email.replace(/^(.).*(@.*)$/, '$1•••$2') : '', hasEmail: !!c.email, status: c.status,
    media: { stills: c.media.stills, video: c.media.video, progress: c.media.progress, sizes: c.media.sizes || {}, ms: c.media.ms, error: c.media.error }, emailedAt: c.emailedAt || null, stats: c.stats, theme: c.theme };
}
function certsOf(eventId) { return Object.values(db.certs).filter((c) => c.eventId === eventId); }
function eventStats(eventId) {
  const cs = certsOf(eventId), by = {}; let views = 0, verifies = 0, downloads = 0, shares = 0, ready = 0, stills = 0, revoked = 0, over = 0, totalMp4 = 0, nMp4 = 0, maxSize = 0;
  cs.forEach((c) => {
    by[c.tier] = (by[c.tier] || 0) + 1; views += c.stats.views; verifies += c.stats.verifies; downloads += Object.values(c.stats.downloads).reduce((a, b) => a + b, 0); shares += Object.values(c.stats.shares).reduce((a, b) => a + b, 0);
    if (c.media.video === 'ready') ready++; if (c.media.stills) stills++; if (c.status === 'revoked') revoked++;
    Object.values(c.media.sizes || {}).forEach((s) => { maxSize = Math.max(maxSize, s); if (s >= cfg.SIZE_LIMIT) over++; }); if (c.media.sizes && c.media.sizes.mp4) { totalMp4 += c.media.sizes.mp4; nMp4++; }
  });
  return { total: cs.length, byTier: by, ready, stills, revoked, views, verifies, downloads, shares, overLimit: over, largestFileBytes: maxSize, avgMp4Bytes: nMp4 ? Math.round(totalMp4 / nMp4) : 0, queue: queue.stats(), ai: { enabled: ai.enabled(), model: cfg.OPENAI_MODEL, calls: db.ai.calls, tokensIn: db.ai.tokensIn, tokensOut: db.ai.tokensOut } };
}

// ---- email --------------------------------------------------------------------------------------
async function emailCert(cert, force) {
  if (!cert.email) return { ok: false, reason: 'no email on file' }; if (cert.status !== 'valid') return { ok: false, reason: 'revoked' }; if (cert.emailedAt && !force) return { ok: false, reason: 'already sent' };
  const ev = db.events[cert.eventId]; const r = await sendCertificateEmail(cert, ev, verifyUrl(cert.verificationId), mediaDir(cert.verificationId));
  cert.emailedAt = nowIso(); cert.emailMode = r.mode; save(); return { ok: true, mode: r.mode };
}
async function emailAll(eventId) {
  const res = { sent: 0, skipped: 0, failed: 0, mode: null };
  for (const c of certsOf(eventId)) { try { const r = await emailCert(c); if (r.ok) { res.sent++; res.mode = r.mode; } else res.skipped++; } catch (e) { res.failed++; console.error('[mail]', c.verificationId, e.message); } await new Promise((r) => setTimeout(r, 60)); }
  audit('admin', 'email.all', JSON.stringify(res)); return res;
}
module.exports = { createEvent, generate, specFor, queueRender, resumeUnfinished, find, revoke, restore, regenerate, setStyle, summary, certsOf, eventStats, emailCert, emailAll, genomeFor, mediaDir, httpErr, eventCodeFor, DEFAULT_STYLE };
