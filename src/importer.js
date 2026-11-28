'use strict';
// CSV / XLSX -> validated, cleaned rows with a list of issues the organiser can accept in one click.
const Papa = require('papaparse');
const XLSX = require('xlsx');
const ai = require('./ai');

function parseFile(buf, filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') {
    const wb = XLSX.read(buf, { type: 'buffer' }); const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false }); return { headers: rows.length ? Object.keys(rows[0]) : [], rows };
  }
  let text = buf.toString('utf8').replace(/^﻿/, '');
  const r = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  return { headers: r.meta.fields || [], rows: r.data };
}

const SMALL = new Set(['of', 'and', 'the', 'de', 'van', 'von', 'bin', 'bint', 'al', 'el', 'da', 'di', 'la', 'le']);
function titleCase(name) {
  if (/[ऀ-ॿ]/.test(name)) return name;                                   // Devanagari has no case
  return name.split(' ').map((w, i) => {
    if (!w) return w;
    if (/^[A-Z]\.?$/.test(w)) return w;                                             // initials
    if (w.includes('-')) return w.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('-');
    const lw = w.toLowerCase(); if (i > 0 && SMALL.has(lw)) return lw;
    if (/^mc[a-z]/i.test(lw)) return 'Mc' + lw.charAt(2).toUpperCase() + lw.slice(3);
    return lw.charAt(0).toUpperCase() + lw.slice(1);
  }).join(' ');
}
const needsCase = (n) => !/[ऀ-ॿ]/.test(n) && (n === n.toUpperCase() || n === n.toLowerCase() || /^[a-z]/.test(n) || /[a-z][A-Z]/.test(n));
const stripTags = (s) => String(s).replace(/<[^>]*>?/g, ' ').replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim();
const INJECTION = /ignore (all |any )?(the )?(previous|prior|above)|system prompt|disregard (the )?(previous|above)|you are now|give everyone/i;
const stripCtl = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F​-‏‪-‮﻿]/g, ' ').replace(/\s+/g, ' ').trim();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const TIER_WORDS = [[/^(1st|first|winner|champion|gold)\b/i, 'winner'], [/runner.?up.*(2|second)|^(2nd|second)\b|silver/i, 'runner_up'], [/runner.?up.*(3|third)|^(3rd|third)\b|bronze/i, 'second_runner_up'],
  [/^(1st|first)\s*runner/i, 'runner_up'], [/^(2nd|second)\s*runner/i, 'second_runner_up'], [/finalist/i, 'finalist'], [/participa/i, 'participant'], [/special|best|award|prize/i, 'special']];
function tierFromWord(s) { s = stripCtl(s); if (!s) return null; for (const [re, t] of TIER_WORDS) if (re.test(s)) return t; return null; }

const DEFAULT_RULES = { winner: 1, runner_up: 2, second_runner_up: 3, finalistTop: 10 };
function tierFromRank(rank, rules) {
  rules = Object.assign({}, DEFAULT_RULES, rules || {});
  if (rank == null) return 'participant';
  if (rank <= rules.winner) return 'winner'; if (rank === rules.runner_up) return 'runner_up'; if (rank === rules.second_runner_up) return 'second_runner_up';
  if (rank <= rules.finalistTop) return 'finalist'; return 'participant';
}

async function analyse(buf, filename, rules) {
  const { headers, rows: raw } = parseFile(buf, filename);
  if (!headers.length || !raw.length) throw new Error('The file has no data rows. Use a header row plus one row per participant.');
  if (raw.length > 5000) throw new Error('This file has ' + raw.length + ' rows. Split it into files of 5,000 rows or fewer.');
  const { map, usedAI } = await ai.mapColumns(headers, raw);
  if (!map.name) throw new Error('No column looks like a participant name. Rename one column to "name" and upload again.');
  const issues = [], rows = [], seen = new Map();
  raw.forEach((r, idx) => {
    const line = idx + 2, g = (f) => (map[f] ? stripCtl(r[map[f]]) : '');
    let name = g('name'), email = g('email').toLowerCase(), rankRaw = g('rank'), rank = null;
    const row = { line, name, email, team: g('team'), track: g('track'), project: g('project'), award: g('award'), tierWord: g('tier') };
    const warn = (kind, msg, extra) => issues.push(Object.assign({ line, kind, msg, name: name || '(empty)' }, extra || {}));
    if (!name) { warn('error', 'Name is empty, so this row will be skipped.'); row.skip = true; }
    else {
      if (needsCase(name)) { const fixed = titleCase(name); if (fixed !== name) { warn('fix', `Name casing: "${name}" becomes "${fixed}".`, { auto: true }); name = fixed; } }
      if (name.length > 70) warn('warn', 'Name is very long (' + name.length + ' characters) and will be shrunk or wrapped on the certificate.');
      if (/[<>{}]|https?:|javascript:/i.test(name)) { warn('error', 'Name contains markup or a link and was cleaned.'); name = name.replace(/[<>{}]/g, '').replace(/https?:\S+/gi, '').trim(); }
    }
    ['team', 'track', 'project', 'award'].forEach((f) => {
      const v = row[f]; if (!v) return;
      if (/<[a-z\/!]|javascript:/i.test(v) || INJECTION.test(v)) { const cleaned = INJECTION.test(v) ? '' : stripTags(v); warn('warn', `The ${f} field contained markup or instruction-like text and was ${cleaned ? 'cleaned' : 'removed'}: "${v.slice(0, 60)}${v.length > 60 ? '…' : ''}"`); row[f] = cleaned; }
    });
    if (rankRaw) { const m = rankRaw.match(/\d+/); if (m && Number(m[0]) > 0 && Number(m[0]) < 100000) rank = Number(m[0]); else warn('warn', `Rank "${rankRaw}" is not a number, treated as no rank.`); }
    if (email && !EMAIL.test(email)) { warn('warn', `Email "${email}" looks invalid and will not receive a message.`); row.emailBad = true; }
    if (!email && !row.skip) warn('info', 'No email, so this person will not receive an email. The certificate itself is still created.');
    const dedupe = (email || '') + '|' + name.toLowerCase() + '|' + (row.team || '').toLowerCase();
    if (!row.skip) {
      if (seen.has(dedupe)) { warn('error', `Duplicate of line ${seen.get(dedupe)} (same person and team), so it will be skipped.`); row.skip = true; } else seen.set(dedupe, line);
    }
    row.name = name; row.rank = rank; row.dedupe = dedupe;
    let tier = tierFromWord(row.tierWord), award = row.award;
    if (award && !tier) tier = 'special';
    if (!tier) tier = tierFromRank(rank, rules);
    if ((tier === 'winner' || tier === 'runner_up' || tier === 'second_runner_up' || tier === 'finalist') && rank == null) { warn('warn', 'Tier is ' + tier.replace(/_/g, ' ') + ' but no rank is given, so no rank number is shown.'); }
    row.tier = tier; if (tier === 'special' && !award) { row.award = row.tierWord || 'Special Award'; }
    rows.push(row);
  });
  const counts = {}; rows.filter((r) => !r.skip).forEach((r) => { counts[r.tier] = (counts[r.tier] || 0) + 1; });
  return { headers, mapping: map, usedAI, rows, issues, counts, total: raw.length, usable: rows.filter((r) => !r.skip).length };
}
module.exports = { analyse, titleCase, tierFromRank, tierFromWord, DEFAULT_RULES, parseFile };
