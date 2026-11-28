'use strict';
// Turns a stored certificate (+ its event) into the spec the shared renderer understands.
const QRCode = require('qrcode');
const { BASE_URL, ORG_NAME } = require('./config');
const { fitName, fitCitation, outline, needsOutline } = require('./textfit');

const qrCache = new Map();
function qrData(url) {
  if (qrCache.has(url)) return qrCache.get(url);
  const q = QRCode.create(url, { errorCorrectionLevel: 'Q' }), n = q.modules.size, d = q.modules.data;
  let path = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (d[y * n + x]) { let x2 = x; while (x2 < n && d[y * n + x2]) x2++; path += `M${x} ${y}h${x2 - x}v1h-${x2 - x}z`; x = x2; } else x++;
    }
  }
  const r = { n, path }; qrCache.set(url, r); return r;
}
const verifyUrl = (id) => `${BASE_URL}/verify/${id}`;
const shortUrl = (id) => verifyUrl(id).replace(/^https?:\/\//, '');

function dateText(d) { try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return String(d || ''); } }

function buildSpec(cert, event) {
  const nm = fitName(cert.name);
  const spec = {
    id: cert.verificationId, name: cert.name, nameLines: nm.lines, nameSize: nm.size,
    tier: cert.tier, award: cert.award || null, rank: cert.rank == null ? null : cert.rank,
    track: cert.track || '', team: cert.team || '', project: cert.project || '',
    citationLines: cert.citation ? fitCitation(cert.citation) : [],
    orgName: (event && event.orgName) || ORG_NAME,
    eventName: event ? event.name : '', eventEdition: event ? event.edition || '' : '',
    eventDate: event && event.date ? dateText(event.date) : '', eventLocation: event ? event.location || '' : '',
    logo: event && event.logoDataUri ? event.logoDataUri : '',
    theme: cert.theme || (event && event.theme) || 'light',
    genome: cert.genome || {},
    verifyShort: shortUrl(cert.verificationId), qr: qrData(verifyUrl(cert.verificationId)),
  };
  // any string in a script our rasteriser cannot shape reliably is shipped as vector outlines
  const strs = new Set([...spec.nameLines, ...spec.citationLines, spec.track, spec.team, spec.project, spec.eventName, spec.eventEdition, spec.eventLocation, spec.award, spec.orgName,
    [spec.team, spec.project].filter(Boolean).join('  \u00B7  '), [spec.track, ''].filter(Boolean).join('  |  ')].filter(needsOutline));
  if (strs.size) { spec.outlines = {}; strs.forEach((x) => { spec.outlines['b|' + x] = outline(x, true); spec.outlines['r|' + x] = outline(x, false); }); }
  return spec;
}
module.exports = { buildSpec, verifyUrl, shortUrl, qrData, dateText };
