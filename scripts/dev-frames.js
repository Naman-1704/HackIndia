// Dev helper: render a few key frames to PNG so you can eyeball the design.
const fs = require('fs'), path = require('path');
const { buildSpec } = require('../src/spec'); const { makeId } = require('../src/ids'); const raster = require('../src/raster');
const out = process.argv[2] || '/tmp/frames'; fs.mkdirSync(out, { recursive: true });
const ev = { name: 'HackIndia 2026 — Grand Finale', edition: 'National Hackathon · Season 5', date: '2026-11-02', location: 'Mumbai · Hybrid', orgName: 'HackIndia' };
const people = [
  { name: 'Rohan Sharma', tier: 'winner', rank: 1, track: 'AI & Machine Learning', team: 'Team Quantum', project: 'FloodSense', citation: 'For building FloodSense, a flood-alert system that led the AI track at HackIndia 2026.' },
  { name: 'प्रिया शर्मा', tier: 'finalist', rank: 7, track: 'Web3', team: 'Byte Bandits', project: 'ChainTrust', citation: 'For reaching the finals with ChainTrust in the Web3 track.' },
  { name: 'Venkata Subramanian Ramakrishnan Iyer', tier: 'participant', rank: null, track: 'Open Innovation', team: 'Nova', project: 'Nova Health', citation: 'For taking part and shipping Nova Health at HackIndia 2026.', theme: 'dark' },
];
people.forEach((p, i) => {
  const c = { ...p, verificationId: makeId('HI26', p.tier), genome: {} };
  const spec = buildSpec(c, ev);
  for (const t of (process.argv[3] ? process.argv[3].split(',').map(Number) : [1.0, 2.2, 3.6, 4.6, 5.9])) {
    fs.writeFileSync(path.join(out, `p${i}_t${t}.png`), raster.framePng(spec, t, 540));
  }
  fs.writeFileSync(path.join(out, `p${i}_og.png`), raster.ogPng(spec));
});
console.log('done', out);
