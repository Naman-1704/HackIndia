const path = require('path'); const { buildSpec } = require('../src/spec'); const { makeId } = require('../src/ids'); const enc = require('../src/encode');
const ev = { name: 'HackIndia 2026 — Grand Finale', edition: 'National Hackathon · Season 5', date: '2026-11-02', location: 'Mumbai · Hybrid' };
const c = { name: 'Rohan Sharma', tier: process.argv[2] || 'winner', rank: 1, track: 'AI & Machine Learning', team: 'Team Quantum', project: 'FloodSense', citation: 'For building FloodSense, a flood-alert system that led the AI track at HackIndia 2026.', verificationId: makeId('HI26', 'winner'), theme: process.argv[3] || 'light' };
const dir = '/tmp/render-one'; console.log('ffmpeg:', enc.FFMPEG);
enc.renderAll(buildSpec(c, ev), dir, (p) => process.stdout.write('\r' + Math.round(p * 100) + '%')).then((r) => { console.log('\n', JSON.stringify(r, null, 1)); }).catch((e) => { console.error(e); process.exit(1); });
