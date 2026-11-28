'use strict';
// Two-lane render queue backed by child processes: stills (fast, high priority) and video (slow).
// Parallelism = RENDER_WORKERS. Jobs are idempotent, so a restart simply re-queues whatever was unfinished.
const { fork } = require('child_process');
const path = require('path');
const cfg = require('./config');

const lanes = { stills: [], video: [] }, queued = new Set(), running = new Map(); let handlers = {};
function key(type, id) { return type + ':' + id; }
function enqueue(type, id, payload) {
  const k = key(type, id); if (queued.has(k) || running.has(k)) return false;
  queued.add(k); lanes[type === 'stills' ? 'stills' : 'video'].push({ type, id, payload, k }); setImmediate(pump); return true;
}
function bump(id) { const i = lanes.video.findIndex((j) => j.id === id); if (i > 0) { lanes.video.unshift(lanes.video.splice(i, 1)[0]); } }
function pump() {
  while (running.size < cfg.RENDER_WORKERS) {
    const job = lanes.stills.shift() || lanes.video.shift(); if (!job) return;
    // stills are cheap, so one child process handles up to 40 of them back to back (no per-job startup cost)
    const batch = job.type === 'stills' ? [job].concat(lanes.stills.splice(0, 39)) : [job];
    batch.forEach((j) => { queued.delete(j.k); running.set(j.k, j); });
    const child = fork(path.join(__dirname, 'worker.js'), [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], execArgv: [] });
    const left = new Set(batch.map((j) => j.k)); let settled = false;
    const fin = () => { left.forEach((k) => running.delete(k)); left.clear(); setImmediate(pump); };
    child.on('message', (m) => {
      if (m.type === 'progress') handlers.progress && handlers.progress(job, m.p);
      else if (m.type === 'item') { const j = batch.find((x) => x.id === m.id); if (!j) return; left.delete(j.k); running.delete(j.k); if (m.error) handlers.error && handlers.error(j, new Error(m.error)); else handlers.done && handlers.done(j, { sizes: m.sizes }); }
      else if (m.type === 'done') { settled = true; if (job.type !== 'stills') handlers.done && handlers.done(job, m); fin(); }
      else if (m.type === 'error') { settled = true; batch.forEach((j) => handlers.error && handlers.error(j, new Error(m.message))); fin(); }
    });
    child.on('exit', () => { if (!settled) { settled = true; batch.filter((j) => left.has(j.k)).forEach((j) => handlers.error && handlers.error(j, new Error('render process exited unexpectedly'))); fin(); } });
    child.send(job.type === 'stills' ? { type: 'stills-batch', jobs: batch.map((j) => ({ id: j.id, spec: j.payload.spec, dir: j.payload.dir })) } : job.payload);
  }
}
const stats = () => ({ queuedStills: lanes.stills.length, queuedVideo: lanes.video.length, running: running.size, workers: cfg.RENDER_WORKERS });
module.exports = { enqueue, bump, stats, on: (h) => { handlers = h; } };
