'use strict';
// Child process: renders media for certificates. The parent owns the DB; this only returns results.
const enc = require('./encode');
process.on('message', async (job) => {
  try {
    if (job.type === 'stills-batch') {
      for (const j of job.jobs) {
        try { const sizes = await enc.renderStills(j.spec, j.dir); process.send({ type: 'item', id: j.id, sizes }); }
        catch (e) { process.send({ type: 'item', id: j.id, error: e.message }); }
      }
      process.send({ type: 'done' });
    } else { const r = await enc.renderAll(job.spec, job.dir, (p) => process.send({ type: 'progress', p })); process.send({ type: 'done', result: r }); }
  } catch (e) { process.send({ type: 'error', message: e.message }); }
  process.exit(0);
});
