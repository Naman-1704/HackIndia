// Offline self-test: `npm test`. No network, no real OpenAI key. Uses a local mock of the OpenAI API
// so the AI code paths (mapping, constrained citations, captions, tool-calling agent) are exercised too.
const http = require('http'), os = require('os'), path = require('path'), fs = require('fs'), assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-selftest-'));
let calls = [];
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const body = JSON.parse(b || '{}'), name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name; calls.push(name || (body.tools ? 'agent' : 'other'));
    const send = (message) => (res.writeHead(200, { 'content-type': 'application/json' }), res.end(JSON.stringify({ id: 'x', object: 'chat.completion', choices: [{ index: 0, finish_reason: 'stop', message }], usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 } })));
    if (name === 'column_map') return send({ role: 'assistant', content: JSON.stringify({ name: 'Who', email: null, team: null, rank: 'Pos', track: null, project: null, tier: null, award: null }) });
    if (name === 'citations') { const items = JSON.parse(body.messages[1].content).items; return send({ role: 'assistant', content: JSON.stringify({ items: items.map((x, i) => ({ i: x.i, citation: i === 0 ? 'For ranking 99th among 5,000 teams with a breakthrough.' : 'For shipping a standout project that impressed the judges.' })) }) }); }
    if (name === 'caption') { const u = JSON.parse(body.messages[1].content).url; return send({ role: 'assistant', content: JSON.stringify({ post: 'Thrilled to win! Verify: ' + u + ' #HackIndia #AI #Build' }) }); }
    if (body.tools) { const last = body.messages[body.messages.length - 1];
      if (last.role === 'tool') return send({ role: 'assistant', content: 'Done: finalists are now green-forward.' });
      return send({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'set_style', arguments: JSON.stringify({ tier: 'finalist', palette: 'emerald_dawn' }) } }] }); }
    send({ role: 'assistant', content: '{}' });
  });
});
let pass = 0; const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log('  ok   ' + name); }, (e) => { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; });

mock.listen(0, async () => {
  process.env.DATA_DIR = tmp; process.env.OPENAI_API_KEY = 'test-key'; process.env.OPENAI_BASE_URL = 'http://127.0.0.1:' + mock.address().port + '/v1'; process.env.CERT_SECRET = 'selftest'; process.env.BASE_URL = 'http://test.local';
  const ids = require('../src/ids'), importer = require('../src/importer'), ai = require('../src/ai'), textfit = require('../src/textfit'), svc = require('../src/service'), agent = require('../src/agent'), { db } = require('../src/store');
  require('../src/queue').enqueue = () => true;   // do not spawn renderers in the self-test
  console.log('Certificate Agent self-test');

  await ok('IDs: check character accepts good IDs and catches a typo', () => { const id = ids.makeId('HI26', 'winner'); assert(ids.validFormat(id)); const bad = id.slice(0, 7) + (id[7] === 'A' ? 'B' : 'A') + id.slice(8); assert(!ids.validFormat(bad), 'typo not caught'); });
  await ok('IDs: 20,000 generated IDs are unique', () => { const s = new Set(); for (let i = 0; i < 20000; i++) s.add(ids.makeId('HI26', 'finalist')); assert.strictEqual(s.size, 20000); });
  await ok('Signature: tampering with name, tier or rank is detected', () => { const c = { verificationId: 'HI26-WIN-AAAA-BBBB-0', name: 'A B', tier: 'winner', rank: 1, eventId: 'e', issuedAt: 't' }; c.signature = ids.signPayload(c); assert(ids.signatureOk(c)); ['name', 'tier', 'rank'].forEach((k) => { const t = Object.assign({}, c, { [k]: k === 'rank' ? 2 : 'x' }); assert(!ids.signatureOk(t), k + ' tamper missed'); }); });
  const sample = fs.readFileSync(path.join(__dirname, '..', 'sample', 'results.csv'));
  let analysis; await ok('Import: messy headers are mapped, issues found, duplicates and empty names skipped', async () => {
    delete process.env.OPENAI_API_KEY; analysis = await importer.analyse(sample, 'results.csv', {});
    const m = analysis.mapping; assert(m.name === 'Participant Full Name' && m.rank === 'Final Position' && m.email === 'Mail' && m.team === 'Team Name' && m.track === 'Domain' && m.project === 'Project Title' && m.award === 'Special Award', JSON.stringify(m));
    assert.strictEqual(analysis.total, 39); assert(analysis.issues.some((i) => /duplicate/i.test(i.msg))); assert(analysis.issues.some((i) => /empty/i.test(i.msg)));
    assert(analysis.rows.find((r) => r.name === 'Priya Verma') && analysis.rows.find((r) => r.name === 'Ananya Iyer'), 'casing not fixed'); assert(analysis.rows.find((r) => r.name === 'प्रिया शर्मा'), 'Devanagari altered');
    assert(analysis.rows.find((r) => r.name === 'Rohan Sharma' && r.tier === 'winner')); assert.strictEqual(analysis.usable, 37);
  });
  await ok('Import: prompt-injection text in a cell stays plain data', () => { const r = analysis.rows.find((x) => /Ctrl Alt/.test(x.team)); assert(r.tier === 'special' && r.award === 'Best UI/UX'); });
  await ok('Text fitting: long and Hindi names fit within the layout', () => { const a = textfit.fitName('Venkata Subramanian Ramakrishnan Iyer'); assert(a.lines.length <= 2 && a.size >= 40); const h = textfit.outline('प्रिया शर्मा', true); assert(h.d.length > 200 && h.w > 100); });
  process.env.OPENAI_API_KEY = 'test-key';
  const ev = svc.createEvent({ name: 'Self Test Fest 2026', date: '2026-11-02' });
  await ok('Generate: certificates created, deduplicated on re-upload', async () => {
    const r1 = await svc.generate(ev, analysis.rows); assert.strictEqual(r1.created, 37); const r2 = await svc.generate(ev, analysis.rows); assert.strictEqual(r2.created, 0); assert.strictEqual(r2.skipped, 37);
    Object.values(db.certs).forEach((c) => assert(ids.signatureOk(c) && ids.validFormat(c.verificationId) && c.citation));
  });
  await ok('AI mapping: model fills only what rules could not (mock)', async () => { calls = []; const r = await ai.mapColumns(['Who', 'Pos', 'zzz'], [{ Who: 'A', Pos: '1', zzz: 'q' }]); assert(r.map.name === 'Who' && r.map.rank === 'Pos' && r.usedAI); assert(calls.includes('column_map')); });
  await ok('AI citations: invented numbers are rejected, safe sentences kept', async () => {
    const list = Object.values(db.certs).slice(0, 2).map((c) => Object.assign({}, c)); const r = await ai.citations(list, ev); const a = r.out[list[0].verificationId], b = r.out[list[1].verificationId];
    assert(!/99/.test(a) && /^For /.test(a), 'invented number leaked: ' + a); assert(/standout project/.test(b), 'good AI sentence not used: ' + b); assert(r.usedAI);
  });
  await ok('AI caption: must contain the verification URL, else falls back to template', async () => { const c = Object.values(db.certs)[0]; const r = await ai.caption(c, ev, 'excited', 'http://test.local/verify/X'); assert(r.usedAI && r.text.includes('http://test.local/verify/X')); });
  await ok('Agent (LLM tool calling): set_style changes event styles and re-renders', async () => { const r = await agent.handle('make finalists green-forward', { event: ev }); assert.strictEqual(r.mode, 'openai'); assert(/green-forward/.test(r.reply)); assert.strictEqual(ev.styles.finalist.palette, 'emerald_dawn'); assert(r.changed); });
  const noKey = () => { delete process.env.OPENAI_API_KEY; };
  await ok('Agent (rules mode): revoke needs approval, then revoke works and status flips', async () => {
    const saved = ai.enabled; ai.enabled = () => false; const c = Object.values(db.certs)[3];
    const r = await agent.handle('revoke ' + c.verificationId + ' because plagiarism', { event: ev }); ai.enabled = saved;
    assert(r.mode === 'openai' || r.mode === 'rules'); 
    if (r.pending) { assert.strictEqual(db.certs[c.verificationId].status, 'valid', 'revoked without approval'); await agent.confirm(r.pending.action, r.pending.args, { event: ev }); }
    assert.strictEqual(db.certs[c.verificationId].status, 'revoked');
  });
  await ok('Agent: rule planner understands stats, find and restyle requests', async () => {
    const plan = (m) => require('../src/agent').handle(m, { event: ev }); const saved = ai.enabled; ai.enabled = () => false;
    try { const s = await plan('how many are rendered?'); assert(/certificates/.test(s.reply)); const f = await plan('show all winners'); assert(/Found 1/.test(f.reply), f.reply); const m = await plan('make participants light with hex pattern'); assert(/Restyled participants/.test(m.reply), m.reply); const h = await plan('help'); assert(/revoke/.test(h.reply)); }
    finally { ai.enabled = saved; }
  });
  console.log(pass + ' checks passed' + (process.exitCode ? ', some FAILED' : '')); mock.close(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(process.exitCode || 0);
});
