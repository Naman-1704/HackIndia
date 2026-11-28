'use strict';
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const archiver = require('archiver');
const sharp = require('sharp');
const cfg = require('./config');
const { db, save, audit } = require('./store');
const ids = require('./ids');
const svc = require('./service');
const ai = require('./ai');
const importer = require('./importer');
const agent = require('./agent');
const enc = require('./encode');
const { verifyUrl } = require('./spec');
const pages = require('./pages');
const R = require('./certificate');

const app = express();
app.disable('x-powered-by'); app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' }); next(); });

// ---------- tiny helpers ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const k = req.ip + '|' + req.path.split('/').slice(0, 3).join('/'), now = Date.now(), h = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (h.length >= max) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' }); h.push(now); hits.set(k, h); next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 120000)) hits.delete(k); }, 60000).unref();

// ---------- admin auth: signed cookie ----------
const sign = (s) => crypto.createHmac('sha256', cfg.CERT_SECRET + '|admin').update(s).digest('base64url');
function makeToken() { const exp = String(Date.now() + 12 * 3600 * 1000); return exp + '.' + sign(exp); }
function tokenOk(t) { if (!t) return false; const [exp, sig] = t.split('.'); if (!exp || !sig || Number(exp) < Date.now()) return false; const a = Buffer.from(sign(exp)), b = Buffer.from(sig); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const cookie = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(n + '=')); return m ? decodeURIComponent(m.slice(n.length + 1)) : ''; };
const auth = (req, res, next) => (tokenOk(cookie(req, 'adm')) ? next() : res.status(401).json({ error: 'Sign in required.' }));
const isHttps = cfg.BASE_URL.startsWith('https');

app.post('/api/login', limit(10, 60000), (req, res) => {
  const given = Buffer.from(String((req.body && req.body.password) || '')), want = Buffer.from(cfg.ADMIN_PASSWORD);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return res.status(401).json({ error: 'Wrong password.' });
  res.set('Set-Cookie', `adm=${encodeURIComponent(makeToken())}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${isHttps ? '; Secure' : ''}`); res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { res.set('Set-Cookie', 'adm=; HttpOnly; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/me', (req, res) => res.json({ signedIn: tokenOk(cookie(req, 'adm')), ai: ai.enabled(), model: cfg.OPENAI_MODEL, baseUrl: cfg.BASE_URL, usingDefaultPassword: cfg.ADMIN_PASSWORD === 'admin123', smtp: !!cfg.SMTP_URL }));

// ---------- admin API ----------
const getEvent = (req) => { const ev = db.events[req.params.id]; if (!ev) throw svc.httpErr(404, 'Event not found.'); return ev; };
const evOut = (ev) => Object.assign({}, ev, { logoDataUri: undefined, hasLogo: !!ev.logoDataUri });

app.get('/api/events', auth, (req, res) => res.json(Object.values(db.events).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((ev) => Object.assign(evOut(ev), { count: svc.certsOf(ev.id).length }))));
app.post('/api/events', auth, wrap((req, res) => res.json(evOut(svc.createEvent(req.body || {})))));
app.get('/api/events/:id', auth, wrap((req, res) => { const ev = getEvent(req); res.json({ event: evOut(ev), stats: svc.eventStats(ev.id), certs: svc.certsOf(ev.id).sort((a, b) => (a.rank == null) - (b.rank == null) || a.rank - b.rank || a.name.localeCompare(b.name)).map(svc.summary) }); }));
app.patch('/api/events/:id', auth, wrap((req, res) => { const ev = getEvent(req), b = req.body || {}; ['name', 'edition', 'location', 'orgName'].forEach((k) => { if (typeof b[k] === 'string') ev[k] = b[k].slice(0, 100); }); if (b.date) ev.date = b.date; if (b.theme === 'dark' || b.theme === 'light') ev.theme = b.theme; save(); res.json(evOut(ev)); }));
app.delete('/api/events/:id', auth, wrap((req, res) => { const ev = getEvent(req); svc.certsOf(ev.id).forEach((c) => { delete db.certs[c.verificationId]; fs.rmSync(svc.mediaDir(c.verificationId), { recursive: true, force: true }); }); delete db.events[ev.id]; save(); audit('admin', 'event.delete', ev.name); res.json({ ok: true }); }));
app.post('/api/events/:id/logo', auth, upload.single('logo'), wrap(async (req, res) => {
  const ev = getEvent(req); if (!req.file) throw svc.httpErr(400, 'Choose a PNG, JPG or SVG logo.');
  const png = await sharp(req.file.buffer, { density: 200 }).resize({ width: 520, height: 150, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  ev.logoDataUri = 'data:image/png;base64,' + png.toString('base64'); save(); res.json({ ok: true, note: 'Logo saved. Click "Re-render all" to apply it to existing certificates.' });
}));
app.delete('/api/events/:id/logo', auth, wrap((req, res) => { const ev = getEvent(req); delete ev.logoDataUri; save(); res.json({ ok: true }); }));
app.post('/api/events/:id/regenerate-all', auth, wrap((req, res) => { const ev = getEvent(req); const cs = svc.certsOf(ev.id); cs.forEach((c) => { c.genome = svc.genomeFor(c, ev); c.theme = (ev.styles[c.tier] || {}).theme || ev.theme; svc.queueRender(c, { resetStills: false }); }); audit('admin', 'event.rerender', ev.name); res.json({ queued: cs.length }); }));

app.post('/api/events/:id/import', auth, upload.single('file'), wrap(async (req, res) => {
  const ev = getEvent(req); if (!req.file) throw svc.httpErr(400, 'Choose a CSV or XLSX file.');
  let rules = {}; try { rules = JSON.parse(req.body.rules || '{}'); } catch (e) { /* defaults */ }
  try { res.json(await importer.analyse(req.file.buffer, req.file.originalname, Object.assign({}, ev.tierRules, rules))); } catch (e) { throw svc.httpErr(400, e.message); }
}));
app.get('/api/sample.csv', (req, res) => res.type('text/csv').sendFile(path.join(cfg.ROOT, 'sample', 'results.csv')));
app.post('/api/events/:id/import-sample', auth, wrap(async (req, res) => { const ev = getEvent(req); const f = path.join(cfg.ROOT, 'sample', 'results.csv'); res.json(await importer.analyse(fs.readFileSync(f), 'results.csv', ev.tierRules)); }));

const TIERS = Object.keys(R.TIERS);
function cleanRow(r) {
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F​-‏‪-‮﻿]/g, ' ').replace(/<[^>]*>?/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const rank = Number.isInteger(r.rank) && r.rank > 0 && r.rank < 100000 ? r.rank : null, name = s(r.name, 120).replace(/[<>{}]/g, '');
  const tier = TIERS.includes(r.tier) ? r.tier : 'participant';
  return { name, email: s(r.email, 120).toLowerCase(), emailBad: !!r.emailBad, team: s(r.team, 80), track: s(r.track, 60), project: s(r.project, 80), award: s(r.award, 40), rank, tier, skip: !!r.skip || !name };
}
app.post('/api/events/:id/commit', auth, wrap(async (req, res) => {
  const ev = getEvent(req), rows = (req.body && req.body.rows) || []; if (!Array.isArray(rows) || !rows.length) throw svc.httpErr(400, 'There are no rows to generate.');
  if (rows.length > 5000) throw svc.httpErr(400, 'Too many rows (max 5,000 per upload).');
  if (req.body.tierRules) ev.tierRules = req.body.tierRules;
  const out = await svc.generate(ev, rows.map(cleanRow)); res.json(out);
}));
app.get('/api/events/:id/progress', auth, wrap((req, res) => { const ev = getEvent(req); const cs = svc.certsOf(ev.id); res.json({ total: cs.length, stills: cs.filter((c) => c.media.stills).length, ready: cs.filter((c) => c.media.video === 'ready').length, errors: cs.filter((c) => c.media.video === 'error').length, queue: require('./queue').stats(), items: cs.filter((c) => c.media.video !== 'ready').slice(0, 30).map((c) => ({ id: c.verificationId, video: c.media.video, progress: c.media.progress })) }); }));
app.get('/api/events/:id/links.csv', auth, wrap((req, res) => {
  const ev = getEvent(req), q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
  const rows = [['name', 'email', 'tier', 'rank', 'team', 'verification_id', 'verify_url', 'status'].join(',')].concat(svc.certsOf(ev.id).map((c) => [c.name, c.email, c.tier, c.rank, c.team, c.verificationId, verifyUrl(c.verificationId), c.status].map(q).join(',')));
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="certificate-links.csv"').send('﻿' + rows.join('\n'));
}));
app.get('/api/events/:id/export.zip', auth, wrap((req, res) => {
  const ev = getEvent(req); res.type('application/zip').set('Content-Disposition', `attachment; filename="${safeName(ev.name)}-certificates.zip"`);
  const z = archiver('zip', { zlib: { level: 0 } }); z.on('error', (e) => { console.error(e); res.destroy(); }); z.pipe(res);
  const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"', lines = ['name,email,tier,rank,verification_id,verify_url,status'];
  svc.certsOf(ev.id).forEach((c) => {
    lines.push([c.name, c.email, c.tier, c.rank, c.verificationId, verifyUrl(c.verificationId), c.status].map(q).join(','));
    if (c.status !== 'valid') return; const dir = svc.mediaDir(c.verificationId), base = `${c.tier}/${safeName(c.name)}-${c.verificationId}`;
    ['mp4', 'png', 'pdf', 'webp', 'gif'].forEach((f) => { const p = path.join(dir, 'cert.' + f); if (fs.existsSync(p)) z.file(p, { name: `${base}.${f}` }); });
  });
  z.append('﻿' + lines.join('\n'), { name: 'links.csv' }); z.finalize();
}));
app.post('/api/events/:id/email', auth, wrap(async (req, res) => { const ev = getEvent(req); res.json(await svc.emailAll(ev.id)); }));

const certOr404 = (req) => { const c = svc.find(req.params.cid); if (!c) throw svc.httpErr(404, 'Certificate not found.'); return c; };
app.post('/api/certs/:cid/revoke', auth, wrap((req, res) => res.json(svc.summary(svc.revoke(req.params.cid, (req.body || {}).reason)))));
app.post('/api/certs/:cid/restore', auth, wrap((req, res) => res.json(svc.summary(svc.restore(req.params.cid)))));
app.post('/api/certs/:cid/regenerate', auth, wrap((req, res) => res.json(svc.summary(svc.regenerate(req.params.cid)))));
app.post('/api/certs/:cid/email', auth, wrap(async (req, res) => res.json(await svc.emailCert(certOr404(req), true))));
app.post('/api/certs/:cid/theme', auth, wrap((req, res) => { const c = certOr404(req); if (!['light', 'dark'].includes(req.body.theme)) throw svc.httpErr(400, 'Theme must be light or dark.'); c.theme = req.body.theme; svc.queueRender(c); res.json(svc.summary(c)); }));
app.get('/api/audit', auth, (req, res) => res.json(db.audit.slice(-80).reverse()));

app.post('/api/agent', auth, limit(40, 60000), wrap(async (req, res) => {
  const ev = db.events[req.body.eventId]; if (!ev) throw svc.httpErr(404, 'Pick an event first.');
  const message = String(req.body.message || '').slice(0, 600); if (!message.trim()) throw svc.httpErr(400, 'Type a message.');
  res.json(await agent.handle(message, { event: ev, history: Array.isArray(req.body.history) ? req.body.history.filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-6).map((m) => ({ role: m.role, content: m.content.slice(0, 600) })) : [] }));
}));
app.post('/api/agent/confirm', auth, wrap(async (req, res) => { const ev = db.events[req.body.eventId]; if (!ev) throw svc.httpErr(404, 'Pick an event first.'); res.json(await agent.confirm(req.body.action, req.body.args, { event: ev })); }));

// ---------- public: verification ----------
function publicStatus(rawId) {
  const id = ids.normalizeId(rawId), c = db.certs[id];
  if (c) { const sigOk = ids.signatureOk(c); return { state: !sigOk ? 'tampered' : c.status === 'revoked' ? 'revoked' : 'valid', cert: c, id, sigOk }; }
  return { state: ids.validFormat(id) ? 'not_found' : 'bad_format', id };
}
function publicJson(p) {
  if (!p.cert) return { status: p.state, id: p.id };
  const c = p.cert, ev = db.events[c.eventId];
  return { status: p.state, id: c.verificationId, name: c.name, tier: c.tier, award: c.award, rank: c.rank, track: c.track, team: c.team, project: c.project, citation: c.citation, event: { name: ev.name, edition: ev.edition, date: ev.date, location: ev.location, organiser: ev.orgName },
    issuedAt: c.issuedAt, revokedAt: c.revokedAt || null, signatureValid: p.sigOk, verifiedAt: new Date().toISOString(), url: verifyUrl(c.verificationId) };
}
app.get('/api/verify/:id', limit(60, 60000), (req, res) => { const p = publicStatus(req.params.id); if (p.cert) { p.cert.stats.verifies++; save(); } res.status(p.cert ? 200 : 404).json(publicJson(p)); });
app.get('/api/public/:id/spec', limit(120, 60000), (req, res) => { const p = publicStatus(req.params.id); if (!p.cert) return res.status(404).json({ error: 'Not found' }); res.set('Cache-Control', 'public, max-age=60').json(svc.specFor(p.cert)); });
app.post('/api/public/:id/track', limit(60, 60000), (req, res) => {
  const c = svc.find(req.params.id); if (!c) return res.status(404).end(); const [kind, what] = String(req.body.kind || '').split(':');
  if (kind === 'share' && /^[a-z_]{2,20}$/.test(what || '')) c.stats.shares[what] = (c.stats.shares[what] || 0) + 1; save(); res.json({ ok: true });
});
app.post('/api/public/:id/caption', limit(20, 60000), wrap(async (req, res) => {
  const c = svc.find(req.params.id); if (!c || c.status !== 'valid') throw svc.httpErr(404, 'Certificate not found.');
  res.json(await ai.caption(c, db.events[c.eventId], req.body.tone, verifyUrl(c.verificationId)));
}));
app.get('/c/:id/credential.json', (req, res) => {
  const p = publicStatus(req.params.id); if (!p.cert) return res.status(404).json({ error: 'Not found' }); const c = p.cert, ev = db.events[c.eventId];
  const cred = { '@context': ['https://www.w3.org/ns/credentials/v2', 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json'], id: verifyUrl(c.verificationId), type: ['VerifiableCredential', 'OpenBadgeCredential'],
    issuer: { id: cfg.BASE_URL, type: ['Profile'], name: ev.orgName }, validFrom: c.issuedAt, name: `${ev.name} - ${c.tier === 'special' && c.award ? c.award : R.TIERS[c.tier].label}`,
    credentialSubject: { type: ['AchievementSubject'], identifier: [{ type: 'IdentityObject', identityType: 'name', hashed: false, identityHash: c.name }], achievement: { type: ['Achievement'], id: cfg.BASE_URL + '/achievement/' + ev.id + '/' + c.tier, name: R.TIERS[c.tier].label, achievementType: 'Award', criteria: { narrative: c.citation || '' }, description: `${ev.name}, ${ev.date}` }, result: c.rank != null ? [{ type: ['Result'], resultType: 'RankInList', value: String(c.rank) }] : undefined },
    credentialStatus: { id: cfg.BASE_URL + '/api/verify/' + c.verificationId, type: 'HackIndiaStatusList' }, evidence: [{ type: ['Evidence'], id: verifyUrl(c.verificationId) }],
    proof: { type: 'HmacSha256Integrity', created: c.issuedAt, verificationMethod: cfg.BASE_URL + '/api/verify/' + c.verificationId, proofValue: c.signature, note: 'Integrity check by the issuer. Confirm status at credentialStatus.id; this is not a W3C Data Integrity (Ed25519) signature.' } };
  res.set('Content-Disposition', `inline; filename="${c.verificationId}.json"`).type('application/json').send(JSON.stringify(cred, null, 2));
});
const safeName = (s) => String(s).normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || 'certificate';
const MIME = { mp4: 'video/mp4', webp: 'image/webp', gif: 'image/gif', png: 'image/png', pdf: 'application/pdf' };
app.get('/m/:id/:file', limit(240, 60000), wrap(async (req, res) => {
  const p = publicStatus(req.params.id); if (!p.cert) return res.status(404).send('Not found');
  const c = p.cert, f = req.params.file, dir = svc.mediaDir(c.verificationId), preview = f === 'og.png' || f === 'thumb.png';
  const m = /^cert\.(mp4|webp|gif|png|pdf)$/.exec(f); if (!preview && !m) return res.status(404).send('Not found');
  if (!preview && c.status !== 'valid') return res.status(410).send('This certificate has been revoked.');
  let file = path.join(dir, f);
  if (m && (m[1] === 'webp' || m[1] === 'gif') && !fs.existsSync(file)) { if (!fs.existsSync(path.join(dir, 'cert.mp4'))) return res.status(409).json({ error: 'The animation is still rendering. Try again in a minute.' }); file = await enc.ensureFormat(dir, m[1]); const sz = fs.statSync(file).size; c.media.sizes = Object.assign(c.media.sizes || {}, { [m[1]]: sz }); save(); }
  if (!fs.existsSync(file)) { if (m && m[1] === 'mp4') require('./queue').bump(c.verificationId); return res.status(409).json({ error: 'Still rendering. Try again in a minute.' }); }
  if (req.query.dl) { const ext = f.split('.').pop(); res.set('Content-Disposition', `attachment; filename="${safeName(c.name)}-${safeName(db.events[c.eventId].name)}.${ext}"`); const k = ext; c.stats.downloads[k] = (c.stats.downloads[k] || 0) + 1; save(); }
  res.set('Cache-Control', 'public, max-age=300').type(MIME[f.split('.').pop()]).sendFile(file);
}));
app.get('/verify/:id', limit(120, 60000), (req, res) => {
  const p = publicStatus(req.params.id); if (p.cert) { p.cert.stats.views++; save(); }
  res.status(p.cert ? 200 : 404).type('html').send(pages.verifyPage(p, p.cert ? db.events[p.cert.eventId] : null));
});
app.get(['/verify', '/'], (req, res) => { const q = req.query.id; if (q) return res.redirect('/verify/' + encodeURIComponent(ids.normalizeId(q))); res.type('html').send(pages.homePage()); });
app.get('/admin', (req, res) => res.sendFile(path.join(cfg.ROOT, 'public', 'admin.html')));

// ---------- static ----------
app.use('/fonts', express.static(path.join(cfg.ROOT, 'assets', 'fonts'), { maxAge: '30d' }));
app.get('/static/certificate.js', (req, res) => res.sendFile(path.join(cfg.ROOT, 'src', 'certificate.js')));
app.use('/static', express.static(path.join(cfg.ROOT, 'public'), { maxAge: 0 }));

app.use((err, req, res, next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500); if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. Check the terminal for details.' : err.message });
});

function start() {
  svc.resumeUnfinished();
  return app.listen(cfg.PORT, () => {
    console.log(`\n  Certificate Agent is running\n  Admin:    ${cfg.BASE_URL}/admin   (password: ${cfg.ADMIN_PASSWORD === 'admin123' ? 'admin123, change it in .env' : '(from .env)'})\n  Verify:   ${cfg.BASE_URL}/verify\n  AI:       ${ai.enabled() ? 'OpenAI ' + cfg.OPENAI_MODEL : 'off (rule-based mode, add OPENAI_API_KEY to .env)'}\n  Renderers: ${cfg.RENDER_WORKERS} parallel\n`);
  });
}
if (require.main === module) start();
module.exports = { app, start };
