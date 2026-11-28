'use strict';
const crypto = require('crypto');
const { CERT_SECRET } = require('./config');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U
const TIER_CODES = { winner: 'WIN', runner_up: 'RU1', second_runner_up: 'RU2', finalist: 'FIN', participant: 'PAR', special: 'SPL' };

function randomSeg(n) { const b = crypto.randomBytes(n); return Array.from(b, (x) => ALPHABET[x % 32]).join(''); }
// Check character over char codes (event codes such as "HI26" contain letters that are not in the
// Crockford alphabet, so we cannot use indexOf() on the alphabet for those).
function checkChar(body) {
  let sum = 0; for (const ch of body.replace(/-/g, '')) sum = (sum * 31 + ch.charCodeAt(0)) % 32;
  return ALPHABET[sum];
}
function makeId(eventCode, tier) {
  const body = `${eventCode}-${TIER_CODES[tier] || 'PAR'}-${randomSeg(4)}-${randomSeg(4)}`;
  return `${body}-${checkChar(body)}`;
}
function normalizeId(raw) { return String(raw || '').trim().toUpperCase().replace(/[\s_]+/g, '-'); }
function validFormat(id) {
  const m = /^(.+)-([A-Z0-9]{3})-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9])$/.exec(id);
  if (!m) return false;
  return checkChar(id.slice(0, -2)) === m[5];
}
function signPayload(c) {
  const payload = [c.verificationId, c.name, c.tier, c.rank == null ? '' : c.rank, c.eventId, c.issuedAt].join('|');
  return crypto.createHmac('sha256', CERT_SECRET).update(payload).digest('base64url').slice(0, 22);
}
function signatureOk(c) {
  const a = Buffer.from(signPayload(c)), b = Buffer.from(c.signature || '');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
module.exports = { makeId, normalizeId, validFormat, signPayload, signatureOk, TIER_CODES, checkChar };
