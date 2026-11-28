// Creates a ready-made demo event from sample/results.csv and waits until every animation is rendered.
// STOP the server first (two processes must not write data/db.json at the same time). Then: npm run seed
const fs = require('fs'), path = require('path');
const svc = require('../src/service'), importer = require('../src/importer'), { db, flushNow } = require('../src/store');
(async () => {
  let ev = Object.values(db.events).find((e) => e.name === 'HackIndia 2026 Grand Finale');
  if (!ev) ev = svc.createEvent({ name: 'HackIndia 2026 Grand Finale', edition: 'National Hackathon · Season 5', date: '2026-11-02', location: 'Mumbai · Hybrid', orgName: 'HackIndia' });
  const a = await importer.analyse(fs.readFileSync(path.join(__dirname, '..', 'sample', 'results.csv')), 'results.csv', {});
  const r = await svc.generate(ev, a.rows);
  console.log(`Event "${ev.name}": ${r.created} certificates created, ${r.skipped} already existed.`);
  const total = svc.certsOf(ev.id).length, t0 = Date.now();
  await new Promise((resolve) => { const iv = setInterval(() => { const done = svc.certsOf(ev.id).filter((c) => c.media.video === 'ready').length; process.stdout.write(`\rRendering animations: ${done}/${total}   (${Math.round((Date.now() - t0) / 1000)} s)`); if (done >= total) { clearInterval(iv); resolve(); } }, 1500); });
  flushNow(); console.log('\nDone. Start the server with: npm start');
  process.exit(0);
})();
