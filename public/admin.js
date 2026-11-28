(function () {
  'use strict';
  var $app = document.getElementById('app');
  var S = { me: null, events: [], evId: null, data: null, tab: 'import', analysis: null, file: null, rules: { winner: 1, runner_up: 2, second_runner_up: 3, finalistTop: 10 }, chat: [], filter: { q: '', tier: '', status: '' }, shown: 60, busy: false };
  var TIER = { winner: 'Winner', runner_up: 'First runner-up', second_runner_up: 'Second runner-up', finalist: 'Finalist', participant: 'Participant', special: 'Special award' };
  var MB = function (n) { return (n / 1048576).toFixed(2) + ' MB'; }, LIMIT = 3 * 1048576;

  function h(tag, attrs) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') el.className = v; else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else if (k === 'html') el.innerHTML = v; else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]); return el;
  }
  function add(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(el, x); }); else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); }
  function $id(id) { return (S.mainEl && S.mainEl.querySelector('#' + id)) || document.getElementById(id); }
  function toast(msg, err) { var t = h('div', { class: 'toast' + (err ? ' err' : ''), role: 'status' }, msg); document.body.appendChild(t); setTimeout(function () { t.remove(); }, err ? 5000 : 2600); }
  function api(path, opts) {
    opts = opts || {}; var o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.json) { o.method = opts.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.json); }
    if (opts.form) { o.method = 'POST'; o.body = opts.form; }
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && path !== '/api/login') { S.me.signedIn = false; render(); } if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')')); return j; }); });
  }
  function fail(e) { toast(e.message || String(e), true); S.busy = false; }

  // ---------- boot ----------
  function boot() { api('/api/me').then(function (me) { S.me = me; if (me.signedIn) return loadEvents().then(function () { var hash = location.hash.slice(1); if (hash && S.events.some(function (e) { return e.id === hash; })) selectEvent(hash); else if (S.events[0]) selectEvent(S.events[0].id); else render(); }); render(); }).catch(fail); }
  function loadEvents() { return api('/api/events').then(function (e) { S.events = e; }); }
  function selectEvent(id) { S.evId = id; location.hash = id; S.analysis = null; S.file = null; S.shown = 60; S.chat = []; return refresh(true).then(function () { S.tab = S.data.certs.length ? 'certs' : 'import'; render(); }).catch(fail); }
  var lastSig = '';
  function refresh(force) {
    if (!S.evId) return Promise.resolve();
    return api('/api/events/' + S.evId).then(function (d) {
      var sig = JSON.stringify([d.stats, d.certs.map(function (c) { return [c.id, c.status, c.media.stills, c.media.video, c.media.progress, c.emailedAt, c.theme]; })]);
      S.data = d; if (force || sig !== lastSig) { lastSig = sig; if (!S.busy) updateLive(); }
    });
  }
  setInterval(function () { if (S.me && S.me.signedIn && S.evId && !document.hidden) { var d = S.data; var working = d && (d.stats.queue.queuedVideo + d.stats.queue.queuedStills + d.stats.queue.running > 0); if (working || S.tab === 'insights') refresh(false).catch(function () {}); } }, 2500);

  // ---------- render root ----------
  function render() {
    $app.textContent = '';
    if (!S.me) return;
    if (!S.me.signedIn) return $app.appendChild(loginView());
    $app.appendChild(shellView());
  }
  function loginView() {
    var pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', placeholder: 'Admin password', 'aria-label': 'Admin password' });
    var go = function (e) { e.preventDefault(); api('/api/login', { json: { password: pw.value } }).then(function () { return api('/api/me'); }).then(function (me) { S.me = me; return loadEvents(); }).then(function () { if (S.events[0]) return selectEvent(S.events[0].id); render(); }).catch(fail); };
    return h('form', { class: 'login', onsubmit: go }, h('div', { class: 'brand' }, 'Certificate Agent'), h('h1', {}, 'Organiser sign in'), h('p', {}, 'Turn your results sheet into animated, verifiable certificates.'), pw, h('button', { class: 'btn green', type: 'submit', style: 'width:100%' }, 'Sign in'));
  }

  function shellView() {
    var list = S.events.map(function (e) { return h('button', { class: 'evbtn', 'aria-current': e.id === S.evId, onclick: function () { selectEvent(e.id); } }, e.name, h('span', {}, e.count + ' certificates')); });
    var side = h('aside', {}, h('div', { class: 'brand' }, 'Certificate Agent', h('small', {}, 'by ' + (S.events[0] ? S.events[0].orgName : 'HackIndia'))),
      h('button', { class: 'btn green sm', onclick: newEventDialog }, '+ New event'), h('h3', {}, 'Events'), h('div', { class: 'evlist' }, list.length ? list : h('span', { class: 'small', style: 'color:#AAB5CB;padding:0 8px' }, 'No events yet')),
      h('div', { class: 'foot' }, S.me.ai ? 'AI on: ' + S.me.model : 'AI off: rule-based mode', h('br'), h('button', { onclick: function () { api('/api/logout', { method: 'POST' }).then(function () { S.me.signedIn = false; render(); }); } }, 'Sign out')));
    var main = h('main', { id: 'main' });
    var wrap = h('div', { class: 'shell' }, side, main); S.mainEl = main; paintMain(); return wrap;
  }
  function paintMain() {
    var main = S.mainEl; if (!main) return; main.textContent = '';
    if (S.me.usingDefaultPassword) main.appendChild(h('div', { class: 'warnbox' }, 'You are using the default password. Set ADMIN_PASSWORD in your .env file before sharing this server.'));
    if (!S.data) { main.appendChild(h('div', { class: 'empty' }, h('h2', {}, 'Create your first event'), h('p', {}, 'An event holds the certificates for one hackathon.'), h('button', { class: 'btn green', onclick: newEventDialog }, 'New event'))); return; }
    var ev = S.data.event, st = S.data.stats;
    main.appendChild(h('div', { class: 'head' }, h('div', {}, h('h1', {}, ev.name), h('p', {}, [ev.edition, ev.date, ev.location].filter(Boolean).join(' · ') + ' · ID prefix ' + ev.code)),
      h('div', { class: 'row' }, h('label', { class: 'btn ghost sm', style: 'margin:0;color:var(--ink)' }, ev.hasLogo ? 'Replace logo' : 'Upload logo', h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: uploadLogo })),
        h('a', { class: 'btn ghost sm', href: '/api/events/' + ev.id + '/export.zip' }, 'Download ZIP'), h('a', { class: 'btn ghost sm', href: '/api/events/' + ev.id + '/links.csv' }, 'Links CSV'),
        h('button', { class: 'btn ghost sm', onclick: rerenderAll }, 'Re-render all'), h('button', { class: 'btn orange sm', onclick: emailAll }, 'Email everyone'), h('button', { class: 'btn ghost sm', style: 'color:var(--red);border-color:#E7B4AE', onclick: deleteEvent }, 'Delete event'))));
    main.appendChild(h('div', { class: 'strip', id: 'strip' }));
    var tabs = [['import', 'Import results'], ['certs', 'Certificates (' + st.total + ')'], ['agent', 'Ask the agent'], ['insights', 'Insights']];
    main.appendChild(h('div', { class: 'tabs', role: 'tablist' }, tabs.map(function (t) { return h('button', { role: 'tab', 'aria-selected': S.tab === t[0], onclick: function () { S.tab = t[0]; paintMain(); } }, t[1]); })));
    main.appendChild(h('div', { id: 'pane' })); paintStrip(); paintPane();
  }
  function paintStrip() {
    var el = $id('strip'); if (!el || !S.data) return; var st = S.data.stats; el.textContent = '';
    var big = st.largestFileBytes, ok = big < LIMIT;
    [['Certificates', st.total], ['Previews ready', st.stills + '/' + st.total], ['Animations ready', st.ready + '/' + st.total], ['Largest file', st.total ? MB(big) : 'none yet', st.total ? (ok ? 'ok' : 'bad') : ''], ['Views', st.views], ['Downloads', st.downloads], ['Shares', st.shares]].forEach(function (s) { el.appendChild(h('div', { class: 'stat ' + (s[2] || '') }, h('b', {}, s[1]), h('span', {}, s[0] + (s[0] === 'Largest file' && st.total ? (ok ? ' (limit 3 MB)' : ' OVER 3 MB') : '')))); });
  }
  function updateLive() { paintStrip(); if (S.tab === 'certs') paintGrid(); if (S.tab === 'insights') paintPane(); var tb = document.querySelector('.tabs button:nth-child(2)'); if (tb && S.data) tb.textContent = 'Certificates (' + S.data.stats.total + ')'; }
  function paintPane() { var p = $id('pane'); if (!p) return; p.textContent = ''; ({ import: importPane, certs: certsPane, agent: agentPane, insights: insightsPane })[S.tab](p); }

  // ---------- dialogs ----------
  function newEventDialog() {
    var f = {}, today = new Date().toISOString().slice(0, 10);
    var dlg = h('dialog', {}, h('form', { class: 'card', style: 'border:0;display:grid;gap:12px', onsubmit: function (e) {
      e.preventDefault(); api('/api/events', { json: { name: f.name.value, edition: f.edition.value, date: f.date.value, location: f.location.value, orgName: f.org.value } }).then(function (ev) { dlg.close(); dlg.remove(); return loadEvents().then(function () { return selectEvent(ev.id); }); }).catch(fail);
    } }, h('h2', { style: 'margin:0' }, 'New event'),
      h('div', {}, h('label', { for: 'ne1' }, 'Event name'), (f.name = h('input', { id: 'ne1', required: true, placeholder: 'HackIndia 2026 Grand Finale', style: 'width:100%' }))),
      h('div', {}, h('label', { for: 'ne2' }, 'Edition (shown under the logo)'), (f.edition = h('input', { id: 'ne2', placeholder: 'National Hackathon · Season 5', style: 'width:100%' }))),
      h('div', { class: 'two' }, h('div', {}, h('label', { for: 'ne3' }, 'Date'), (f.date = h('input', { id: 'ne3', type: 'date', value: today, style: 'width:100%' }))), h('div', {}, h('label', { for: 'ne4' }, 'Location'), (f.location = h('input', { id: 'ne4', placeholder: 'Mumbai · Hybrid', style: 'width:100%' })))),
      h('div', {}, h('label', { for: 'ne5' }, 'Organiser name'), (f.org = h('input', { id: 'ne5', value: 'HackIndia', style: 'width:100%' }))),
      h('div', { class: 'row', style: 'justify-content:flex-end' }, h('button', { type: 'button', class: 'btn ghost', onclick: function () { dlg.close(); dlg.remove(); } }, 'Cancel'), h('button', { class: 'btn green', type: 'submit' }, 'Create event'))));
    document.body.appendChild(dlg); dlg.showModal(); f.name.focus();
  }
  function uploadLogo(e) { var file = e.target.files[0]; if (!file) return; var fd = new FormData(); fd.append('logo', file); api('/api/events/' + S.evId + '/logo', { form: fd }).then(function (r) { toast(r.note); return refresh(true).then(paintMain); }).catch(fail); }
  function rerenderAll() { if (!confirm('Re-render every certificate in this event? This takes a while for large events.')) return; api('/api/events/' + S.evId + '/regenerate-all', { method: 'POST' }).then(function (r) { toast('Re-rendering ' + r.queued + ' certificates'); S.tab = 'certs'; return refresh(true).then(paintMain); }).catch(fail); }
  function deleteEvent() {
    var ev = S.data.event, n = S.data.stats.total;
    if (!confirm('Delete "' + ev.name + '" and its ' + n + ' certificates?\n\nThis removes the certificates, their files and their public verification pages. Anyone scanning an existing QR code will see "not found". This cannot be undone.')) return;
    if (n > 0) { var typed = prompt('To confirm, type the event name exactly:\n' + ev.name, ''); if (typed === null) return; if (typed.trim() !== ev.name) return toast('The name did not match, so nothing was deleted.', true); }
    api('/api/events/' + ev.id, { method: 'DELETE' }).then(function () { toast('Event deleted'); S.data = null; S.evId = null; S.analysis = null; location.hash = ''; return loadEvents().then(function () { if (S.events[0]) return selectEvent(S.events[0].id); render(); }); }).catch(fail);
  }
  function emailAll() {
    var n = S.data.certs.filter(function (c) { return c.hasEmail && !c.emailedAt && c.status === 'valid'; }).length;
    if (!n) return toast('Nobody to email: everyone with an address has already been emailed.', true);
    if (!confirm('Email ' + n + ' participants their personal certificate link?' + (S.me.smtp ? '' : '\n\nNo SMTP is configured, so emails are saved to data/outbox instead of being sent.'))) return;
    api('/api/events/' + S.evId + '/email', { method: 'POST' }).then(function (r) { toast(r.sent + ' sent, ' + r.skipped + ' skipped, ' + r.failed + ' failed' + (r.mode === 'outbox' ? ' (saved to data/outbox)' : '')); return refresh(true); }).catch(fail);
  }

  // ---------- import tab ----------
  function importPane(p) {
    var a = S.analysis;
    if (!a) {
      var input = h('input', { type: 'file', accept: '.csv,.xlsx,.xls', hidden: true, onchange: function (e) { if (e.target.files[0]) analyse(e.target.files[0]); } });
      var drop = h('div', { class: 'drop', tabindex: 0, role: 'button', 'aria-label': 'Choose a results file', onclick: function () { input.click(); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
        ondragover: function (e) { e.preventDefault(); drop.classList.add('over'); }, ondragleave: function () { drop.classList.remove('over'); }, ondrop: function (e) { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) analyse(e.dataTransfer.files[0]); } },
        h('b', {}, 'Drop your results sheet here'), h('p', {}, 'CSV or Excel. One row per participant. Messy headers and typos are fine, the agent cleans them.'), h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn', type: 'button' }, 'Choose file'), h('button', { class: 'btn ghost', type: 'button', onclick: function (e) { e.stopPropagation(); sample(); } }, 'Try the sample (39 messy rows)')), input);
      p.appendChild(drop);
      p.appendChild(h('p', { class: 'small', style: 'margin-top:12px' }, 'Needed: a name column. Helpful: email, team, rank, track, project, special award. You get to review everything before any certificate is made. '), h('a', { href: '/api/sample.csv' }, 'Download the sample CSV'));
      return;
    }
    var map = a.mapping, fields = ['name', 'email', 'team', 'rank', 'track', 'project', 'award'];
    p.appendChild(h('div', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('div', {}, h('b', {}, 'Step 1: the agent read your file'), h('div', { class: 'small' }, a.total + ' rows found, ' + a.usable + ' usable')), h('div', { class: 'chips' }, a.usedAI ? h('span', { class: 'chip b' }, 'Columns matched with AI') : h('span', { class: 'chip' }, 'Columns matched by rules'))),
      h('div', { class: 'chips', style: 'margin-top:10px' }, fields.map(function (f) { return map[f] ? h('span', { class: 'chip g' }, f + ' ← ' + map[f]) : h('span', { class: 'chip' }, f + ': not found'); })),
      h('div', { class: 'chips', style: 'margin-top:10px' }, Object.keys(a.counts).map(function (t) { return h('span', { class: 'chip o' }, a.counts[t] + ' ' + TIER[t]); })))); 
    var rules = h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Step 2: how ranks become tiers'), h('div', { class: 'small' }, 'A tier or award column in your file wins over these rules.'),
      h('div', { class: 'rules' }, [['winner', 'Winner: rank'], ['runner_up', 'First runner-up: rank'], ['second_runner_up', 'Second runner-up: rank'], ['finalistTop', 'Finalists: top N']].map(function (r) { return h('div', {}, h('label', {}, r[1]), h('input', { type: 'number', min: 1, value: S.rules[r[0]], style: 'width:100%', onchange: function (e) { S.rules[r[0]] = Number(e.target.value) || 1; } })); })),
      h('button', { class: 'btn ghost sm', onclick: function () { reanalyse(); } }, 'Apply rules'));
    p.appendChild(rules);
    var iss = a.issues.filter(function (i) { return i.kind !== 'info'; }), info = a.issues.length - iss.length;
    p.appendChild(h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Step 3: ' + (iss.length ? iss.length + ' things the agent fixed or flagged' : 'no problems found')),
      h('ul', { class: 'issues' }, iss.map(function (i) { return h('li', {}, h('span', { class: 'sev ' + i.kind }, i.kind === 'fix' ? 'Fixed' : i.kind === 'error' ? 'Skipped' : 'Check'), h('span', {}, 'Line ' + i.line + ': ' + i.msg)); })), info ? h('div', { class: 'small', style: 'margin-top:6px' }, info + ' more notes, mostly missing emails.') : null));
    var tb = h('table', {}, h('thead', {}, h('tr', {}, ['Skip', 'Line', 'Name', 'Team', 'Rank', 'Tier', 'Email'].map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, a.rows.map(function (r) {
        var tr = h('tr', { class: r.skip ? 'skip' : '' });
        var sel = h('select', { 'aria-label': 'Tier for ' + r.name, onchange: function (e) { r.tier = e.target.value; recount(); } }, Object.keys(TIER).map(function (t) { return h('option', { value: t, selected: t === r.tier }, TIER[t]); }));
        tr.appendChild(h('td', {}, h('input', { type: 'checkbox', checked: r.skip, 'aria-label': 'Skip line ' + r.line, onchange: function (e) { r.skip = e.target.checked; tr.className = r.skip ? 'skip' : ''; recount(); } })));
        tr.appendChild(h('td', {}, r.line)); tr.appendChild(h('td', {}, h('input', { class: 'nm', value: r.name, 'aria-label': 'Name on line ' + r.line, oninput: function (e) { r.name = e.target.value; } })));
        tr.appendChild(h('td', {}, r.team || '')); tr.appendChild(h('td', {}, h('input', { class: 'rk', type: 'number', min: 1, value: r.rank == null ? '' : r.rank, 'aria-label': 'Rank on line ' + r.line, onchange: function (e) { r.rank = e.target.value ? Number(e.target.value) : null; } })));
        tr.appendChild(h('td', {}, sel)); tr.appendChild(h('td', {}, r.email || '—')); return tr;
      })));
    p.appendChild(h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Step 4: review and edit'), h('div', { class: 'small' }, 'Change a name, rank or tier, or skip a row. Nothing is created until you click Generate.'), h('div', { class: 'tblwrap' }, tb)));
    var gen = h('button', { class: 'btn green', id: 'gen', onclick: commit }, ''); function recount() { var n = a.rows.filter(function (r) { return !r.skip && r.name; }).length; gen.textContent = 'Generate ' + n + ' certificates'; gen.disabled = !n; } recount();
    p.appendChild(h('div', { class: 'row', style: 'margin-top:16px' }, gen, h('button', { class: 'btn ghost', onclick: function () { S.analysis = null; S.file = null; paintPane(); } }, 'Start over'), h('span', { class: 'small' }, 'Re-uploading the same people later never creates duplicates.')));
  }
  function analyse(file) { S.file = file; var fd = new FormData(); fd.append('file', file); fd.append('rules', JSON.stringify(S.rules)); toast('Reading ' + file.name + '…'); api('/api/events/' + S.evId + '/import', { form: fd }).then(function (a) { S.analysis = a; paintPane(); }).catch(fail); }
  function reanalyse() { if (S.file) analyse(S.file); else sample(); }
  function sample() { api('/api/events/' + S.evId + '/import-sample', { method: 'POST' }).then(function (a) { S.analysis = a; S.file = null; paintPane(); }).catch(fail); }
  function commit() { S.busy = true; $id('gen').disabled = true; toast('Creating certificates…'); api('/api/events/' + S.evId + '/commit', { json: { rows: S.analysis.rows, tierRules: S.rules } }).then(function (r) { S.busy = false; S.analysis = null; toast(r.created + ' certificates created' + (r.skipped ? ', ' + r.skipped + ' duplicates skipped' : '') + (r.usedAI ? ' · citations written with AI' : '')); S.tab = 'certs'; return loadEvents().then(function () { return refresh(true); }).then(paintMain); }).catch(fail); }

  // ---------- certificates tab ----------
  var cards = {};
  function certsPane(p) {
    var d = S.data; cards = {};
    if (!d.certs.length) return p.appendChild(h('div', { class: 'empty' }, h('h2', {}, 'No certificates yet'), h('p', {}, 'Import a results sheet to create them.'), h('button', { class: 'btn green', onclick: function () { S.tab = 'import'; paintMain(); } }, 'Import results')));
    var q = h('input', { type: 'search', placeholder: 'Search name, team or ID', 'aria-label': 'Search', value: S.filter.q, oninput: function (e) { S.filter.q = e.target.value; S.shown = 60; paintGrid(); } });
    var tier = h('select', { 'aria-label': 'Filter by tier', onchange: function (e) { S.filter.tier = e.target.value; S.shown = 60; paintGrid(); } }, h('option', { value: '' }, 'All tiers'), Object.keys(TIER).map(function (t) { return h('option', { value: t, selected: S.filter.tier === t }, TIER[t]); }));
    var stt = h('select', { 'aria-label': 'Filter by status', onchange: function (e) { S.filter.status = e.target.value; S.shown = 60; paintGrid(); } }, h('option', { value: '' }, 'Any status'), h('option', { value: 'valid', selected: S.filter.status === 'valid' }, 'Valid'), h('option', { value: 'revoked', selected: S.filter.status === 'revoked' }, 'Revoked'));
    p.appendChild(h('div', { class: 'toolbar' }, h('div', {}, h('label', {}, 'Search'), q), h('div', {}, h('label', {}, 'Tier'), tier), h('div', {}, h('label', {}, 'Status'), stt), h('div', { id: 'prog', style: 'flex:1;min-width:200px' })));
    p.appendChild(h('div', { class: 'grid', id: 'grid' })); p.appendChild(h('div', { id: 'more', class: 'row', style: 'justify-content:center;margin-top:16px' })); paintGrid();
  }
  function paintGrid() {
    var grid = $id('grid'); if (!grid || !S.data) return; var f = S.filter, q = f.q.toLowerCase();
    var list = S.data.certs.filter(function (c) { return (!f.tier || c.tier === f.tier) && (!f.status || c.status === f.status) && (!q || (c.name + ' ' + c.team + ' ' + c.id).toLowerCase().indexOf(q) >= 0); });
    var st = S.data.stats, pr = $id('prog');
    if (pr) { pr.textContent = ''; var done = st.ready, tot = st.total; if (done < tot) { pr.appendChild(h('div', { class: 'small' }, 'Rendering animations: ' + done + ' of ' + tot + ' done' + (st.queue.running ? ' · ' + st.queue.running + ' worker' + (st.queue.running > 1 ? 's' : '') + ' busy' : ''))); pr.appendChild(h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.round(done / tot * 100) + '%' }))); } else pr.appendChild(h('div', { class: 'small' }, 'All ' + tot + ' animations are ready.')); }
    var vis = list.slice(0, S.shown), keep = {};
    vis.forEach(function (c, i) { keep[c.id] = 1; var sig = JSON.stringify(c); var e = cards[c.id]; if (!e || e.sig !== sig) { var el = card(c); if (e) grid.replaceChild(el, e.el); cards[c.id] = { el: el, sig: sig }; e = cards[c.id]; } if (grid.children[i] !== e.el) grid.insertBefore(e.el, grid.children[i] || null); });
    Object.keys(cards).forEach(function (id) { if (!keep[id]) { if (cards[id].el.parentNode === grid) grid.removeChild(cards[id].el); delete cards[id]; } });
    var more = $id('more'); if (more) { more.textContent = ''; if (list.length > S.shown) more.appendChild(h('button', { class: 'btn ghost', onclick: function () { S.shown += 60; paintGrid(); } }, 'Show more (' + (list.length - S.shown) + ' left)')); if (!list.length) more.appendChild(h('span', { class: 'small' }, 'No certificates match these filters.')); }
  }
  function sizeTag(label, n) { return h('span', { class: 'chip ' + (n >= LIMIT ? 'r' : 'g') }, label + ' ' + MB(n)); }
  function card(c) {
    var m = c.media, tl = c.tier === 'special' && c.award ? c.award : TIER[c.tier];
    var th = m.stills ? h('img', { src: '/m/' + c.id + '/thumb.png', alt: 'Certificate preview for ' + c.name, loading: 'lazy' }) : h('span', { class: 'small', style: 'display:grid;place-items:center;height:100%' }, 'Preparing preview…');
    var status = m.video === 'ready' ? (m.sizes.mp4 ? sizeTag('MP4', m.sizes.mp4) : null) : m.video === 'error' ? h('span', { class: 'chip r' }, 'Render failed') : h('div', { class: 'bar', title: 'Rendering animation' }, h('i', { style: 'width:' + (m.progress || 3) + '%' }));
    return h('article', { class: 'cc' + (c.status === 'revoked' ? ' revoked' : '') },
      h('button', { class: 'th', onclick: function () { openModal(c.id); }, 'aria-label': 'Open ' + c.name + ' animated certificate' }, th, h('span', { class: 'play' }, '▶ Play')),
      h('div', { class: 'bd' }, h('h4', {}, c.name), h('div', { class: 'chips' }, h('span', { class: 'chip o' }, tl + (c.rank ? ' · #' + c.rank : '')), c.status === 'revoked' ? h('span', { class: 'chip r' }, 'Revoked') : null, c.emailedAt ? h('span', { class: 'chip' }, 'Emailed') : null), h('div', { class: 'id' }, c.id), status,
        h('div', { class: 'acts' }, h('a', { class: 'btn ghost sm', href: '/verify/' + c.id, target: '_blank', rel: 'noopener' }, 'Open page'), h('button', { class: 'btn ghost sm', onclick: function () { copyText(location.origin + '/verify/' + c.id); } }, 'Copy link'))));
  }
  function copyText(t) { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast('Link copied'); }); else { var ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Link copied'); } catch (e) { toast('Copy failed', true); } ta.remove(); } }

  function openModal(id) {
    var c = S.data.certs.filter(function (x) { return x.id === id; })[0], stage = h('div', { class: 'stage' }), player;
    var sizes = c.media.sizes || {}, dl = ['mp4', 'png', 'pdf', 'webp', 'gif'].map(function (f) { return h('a', { class: 'btn ghost sm', href: '/m/' + id + '/cert.' + f + '?dl=1' }, f.toUpperCase() + (sizes[f] ? ' · ' + MB(sizes[f]) : '')); });
    var dlg = h('dialog', {}, h('div', { class: 'mod' }, stage, h('div', {}, h('h2', {}, c.name), h('div', { class: 'chips' }, h('span', { class: 'chip o' }, c.tier === 'special' && c.award ? c.award : TIER[c.tier]), c.status === 'revoked' ? h('span', { class: 'chip r' }, 'Revoked') : h('span', { class: 'chip g' }, 'Valid')),
      h('dl', { class: 'kv' }, h('dt', {}, 'ID'), h('dd', {}, c.id), h('dt', {}, 'Team'), h('dd', {}, c.team || '—'), h('dt', {}, 'Email'), h('dd', {}, c.email || 'none'), h('dt', {}, 'Views'), h('dd', {}, c.stats.views + ' views · ' + c.stats.verifies + ' verifications'),
        h('dt', {}, 'Files'), h('dd', {}, ['mp4', 'webp', 'gif', 'png', 'pdf'].filter(function (f) { return sizes[f]; }).map(function (f) { return h('span', { class: 'size ' + (sizes[f] < LIMIT ? 'ok' : 'bad'), style: 'margin-right:10px' }, f.toUpperCase() + ' ' + MB(sizes[f])); })), c.media.ms ? [h('dt', {}, 'Render time'), h('dd', {}, (c.media.ms / 1000).toFixed(1) + ' s')] : null),
      h('div', { class: 'row' }, dl), h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'btn ghost sm', onclick: function () { player.replay(); } }, 'Replay'),
        h('button', { class: 'btn ghost sm', onclick: function () { api('/api/certs/' + id + '/theme', { json: { theme: c.theme === 'dark' ? 'light' : 'dark' } }).then(function () { toast('Switching to ' + (c.theme === 'dark' ? 'light' : 'dark') + ' and re-rendering'); dlg.close(); dlg.remove(); return refresh(true); }).catch(fail); } }, c.theme === 'dark' ? 'Make light' : 'Make dark'),
        h('button', { class: 'btn ghost sm', onclick: function () { api('/api/certs/' + id + '/regenerate', { method: 'POST' }).then(function () { toast('Re-rendering'); return refresh(true); }).catch(fail); } }, 'Re-render'),
        c.hasEmail ? h('button', { class: 'btn ghost sm', onclick: function () { api('/api/certs/' + id + '/email', { method: 'POST' }).then(function (r) { toast(r.ok ? 'Email ' + (r.mode === 'outbox' ? 'saved to outbox' : 'sent') : 'Not sent: ' + r.reason); return refresh(true); }).catch(fail); } }, c.emailedAt ? 'Email again' : 'Email') : null,
        c.status === 'revoked' ? h('button', { class: 'btn green sm', onclick: function () { api('/api/certs/' + id + '/restore', { method: 'POST' }).then(function () { toast('Restored'); dlg.close(); dlg.remove(); return refresh(true); }).catch(fail); } }, 'Restore')
          : h('button', { class: 'btn red sm', onclick: function () { var r = prompt('Reason for revoking ' + c.name + '? (shown on the verification page)', ''); if (r === null) return; api('/api/certs/' + id + '/revoke', { json: { reason: r } }).then(function () { toast('Revoked. The verification page now says so.'); dlg.close(); dlg.remove(); return refresh(true); }).catch(fail); } }, 'Revoke')),
      h('div', { class: 'row', style: 'margin-top:14px;justify-content:flex-end' }, h('button', { class: 'btn', onclick: function () { dlg.close(); } }, 'Close')))));
    dlg.addEventListener('close', function () { if (player) player.destroy(); dlg.remove(); }); document.body.appendChild(dlg); dlg.showModal();
    fetch('/api/public/' + id + '/spec').then(function (r) { return r.json(); }).then(function (spec) { player = window.mountCertificate(stage, spec, {}); });
  }

  // ---------- agent tab ----------
  function agentPane(p) {
    var msgs = h('div', { class: 'msgs', 'aria-live': 'polite' }), input = h('input', { placeholder: 'Ask in plain English, e.g. make finalists green-forward', 'aria-label': 'Message to the agent' });
    function bubble(role, text, pending) {
      var b = h('div', { class: 'm ' + (role === 'user' ? 'u' : 'a') }, text);
      if (pending) b.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn red sm', onclick: function (e) { e.target.disabled = true; api('/api/agent/confirm', { json: { eventId: S.evId, action: pending.action, args: pending.args } }).then(function (r) { bubble('assistant', r.reply); return refresh(true); }).catch(fail); } }, 'Confirm'), h('button', { class: 'btn ghost sm', onclick: function (e) { e.target.closest('.row').remove(); bubble('assistant', 'Cancelled. Nothing changed.'); } }, 'Cancel')));
      msgs.appendChild(b); msgs.scrollTop = msgs.scrollHeight; return b;
    }
    S.chat.forEach(function (m) { bubble(m.role, m.content); }); if (!S.chat.length) bubble('assistant', 'Hi! I manage this event\'s certificates. I can restyle tiers, find people, revoke or restore by ID, write LinkedIn captions and email everyone. Revoking and emailing always ask you to confirm. Type "help" for ideas.');
    function send(text) {
      text = (text || input.value).trim(); if (!text) return; input.value = ''; S.chat.push({ role: 'user', content: text }); bubble('user', text); var wait = bubble('assistant', 'Working…');
      api('/api/agent', { json: { eventId: S.evId, message: text, history: S.chat.slice(-7, -1) } }).then(function (r) { wait.remove(); S.chat.push({ role: 'assistant', content: r.reply }); bubble('assistant', r.reply, r.pending); if (r.changed) toast('Re-rendering updated certificates…'); return refresh(true); }).catch(function (e) { wait.remove(); bubble('assistant', e.message); });
    }
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
    var ideas = ['make finalists green-forward', 'make winners dark with a laurel badge', 'show all finalists', 'how many are rendered?', 'make participants light with hex pattern', 'help'];
    p.appendChild(h('div', { class: 'card' }, h('div', { class: 'small', style: 'margin-bottom:6px' }, S.me.ai ? 'Powered by ' + S.me.model + ' with tool calling.' : 'Running in built-in rules mode. Add OPENAI_API_KEY to .env for free-form understanding.'),
      h('div', { class: 'chat' }, msgs, h('div', { class: 'sug' }, ideas.map(function (i) { return h('button', { onclick: function () { send(i); } }, i); })), h('div', { class: 'chatin' }, input, h('button', { class: 'btn green', onclick: function () { send(); } }, 'Send')))));
  }

  // ---------- insights ----------
  function insightsPane(p) {
    var st = S.data.stats, rows = S.data.certs.filter(function (c) { return c.media.sizes && c.media.sizes.mp4; });
    var max = rows.reduce(function (a, c) { return Math.max(a, c.media.sizes.mp4); }, 0), avg = st.avgMp4Bytes;
    p.appendChild(h('div', { class: 'two' },
      h('div', { class: 'card' }, h('b', {}, 'File-size guarantee'), h('p', { class: 'small' }, 'Every animated file must stay under 3 MB. Videos are re-encoded automatically until they fit.'),
        h('div', { class: 'chips' }, h('span', { class: 'chip ' + (st.overLimit ? 'r' : 'g') }, st.overLimit ? st.overLimit + ' files over 3 MB' : 'No file over 3 MB'), h('span', { class: 'chip' }, 'Average MP4 ' + (avg ? MB(avg) : 'n/a')), h('span', { class: 'chip' }, 'Largest MP4 ' + (max ? MB(max) : 'n/a')))),
      h('div', { class: 'card' }, h('b', {}, 'AI usage'), h('p', { class: 'small' }, st.ai.enabled ? 'Model ' + st.ai.model : 'AI is off. Everything works with built-in rules; add OPENAI_API_KEY for smarter matching, citations and captions.'),
        h('div', { class: 'chips' }, h('span', { class: 'chip b' }, st.ai.calls + ' calls'), h('span', { class: 'chip' }, (st.ai.tokensIn + st.ai.tokensOut).toLocaleString() + ' tokens')))));
    var tiers = Object.keys(st.byTier); p.appendChild(h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Engagement'), h('div', { class: 'chips', style: 'margin-top:8px' }, h('span', { class: 'chip g' }, st.views + ' page views'), h('span', { class: 'chip g' }, st.verifies + ' verifications'), h('span', { class: 'chip o' }, st.downloads + ' downloads'), h('span', { class: 'chip o' }, st.shares + ' share actions'), h('span', { class: 'chip r' }, st.revoked + ' revoked')), h('div', { class: 'chips', style: 'margin-top:8px' }, tiers.map(function (t) { return h('span', { class: 'chip' }, st.byTier[t] + ' ' + TIER[t]); }))));
    var log = h('ul', { class: 'issues' }); p.appendChild(h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Activity log'), log));
    api('/api/audit').then(function (a) { a.slice(0, 25).forEach(function (r) { log.appendChild(h('li', {}, h('span', { class: 'sev info', style: 'width:130px' }, new Date(r.at).toLocaleString()), h('span', {}, r.actor + ' · ' + r.action + (r.detail ? ' · ' + r.detail : '')))); }); }).catch(function () {});
  }
  boot();
})();
