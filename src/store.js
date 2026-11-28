'use strict';
// Zero-dependency JSON store: whole DB in memory, atomic write-behind to data/db.json.
// Plenty for thousands of certificates; swap for Postgres later without touching callers (see README).
const fs = require('fs');
const path = require('path');
const { DATA } = require('./config');

const FILE = path.join(DATA, 'db.json');
let db = { events: {}, certs: {}, audit: [], ai: { calls: 0, tokensIn: 0, tokensOut: 0 } };
try { if (fs.existsSync(FILE)) db = Object.assign(db, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) { console.error('db.json unreadable, starting empty:', e.message); }

let timer = null;
function flushNow() { clearTimeout(timer); timer = null; const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, FILE); }
function save() { if (!timer) timer = setTimeout(flushNow, 300); }
process.on('exit', () => { if (timer) { try { flushNow(); } catch (e) { /* ignore */ } } });
['SIGINT', 'SIGTERM'].forEach((sig) => process.on(sig, () => { try { flushNow(); } catch (e) { /* ignore */ } process.exit(0); }));

function audit(actor, action, detail) {
  db.audit.push({ at: new Date().toISOString(), actor, action, detail: detail || '' });
  if (db.audit.length > 2000) db.audit.splice(0, db.audit.length - 2000); save();
}
module.exports = { db, save, flushNow, audit };
