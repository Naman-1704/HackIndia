(function () {
  var B = JSON.parse(document.getElementById('boot').textContent), $ = function (s) { return document.querySelector(s); };
  var stage = $('#stage'), player = null, theme = B.theme;
  function toast(msg) { var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2400); }
  function track(kind) { try { fetch('/api/public/' + encodeURIComponent(B.id) + '/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: kind }), keepalive: true }); } catch (e) { /* ignore */ } }
  function copy(text, ok) {
    var done = function () { toast(ok || 'Copied'); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Press Ctrl+C to copy'); } ta.remove(); }
  }
  fetch('/api/public/' + encodeURIComponent(B.id) + '/spec').then(function (r) { return r.json(); }).then(function (spec) {
    player = window.mountCertificate(stage, spec, {});
    var rp = $('#replay'), th = $('#theme');
    rp.addEventListener('click', function () { player.replay(); });
    th.addEventListener('click', function () { theme = theme === 'dark' ? 'light' : 'dark'; player.setTheme(theme); th.setAttribute('aria-pressed', theme === 'dark'); th.textContent = theme === 'dark' ? 'Light version' : 'Dark version'; });
    th.setAttribute('aria-pressed', theme === 'dark'); th.textContent = theme === 'dark' ? 'Light version' : 'Dark version';
  }).catch(function () { stage.innerHTML = '<p style="padding:24px">The animation could not load. The certificate details below are still valid.</p>'; });
  if (!B.valid) return;
  var cp = $('#copy'); if (cp) cp.addEventListener('click', function () { copy(B.url, 'Link copied'); track('share:copy_link'); });
  document.querySelectorAll('[data-track]').forEach(function (a) { a.addEventListener('click', function () { track(a.getAttribute('data-track')); }); });
  var dlg = $('#dlg'), cap = $('#cap'), tone = 'excited', cache = {};
  function loadCaption() {
    if (cache[tone]) { cap.value = cache[tone]; return; } cap.value = 'Writing your caption…';
    fetch('/api/public/' + encodeURIComponent(B.id) + '/caption', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tone: tone }) }).then(function (r) { return r.json(); })
      .then(function (j) { cache[tone] = j.text || ''; cap.value = cache[tone]; updateLinks(); }).catch(function () { cap.value = 'I just earned my certificate at ' + B.eventName + '! Verify it here: ' + B.url + ' #HackIndia'; updateLinks(); });
  }
  function updateLinks() { var text = encodeURIComponent(cap.value); $('#wa').href = 'https://wa.me/?text=' + text; $('#tw').href = 'https://twitter.com/intent/tweet?text=' + text; }
  var sh = $('#share'); if (sh) sh.addEventListener('click', function () { dlg.showModal(); loadCaption(); track('share:open_dialog'); });
  $('#closedlg').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  document.querySelectorAll('.tabs button').forEach(function (b) { b.addEventListener('click', function () { tone = b.getAttribute('data-tone'); document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); loadCaption(); }); });
  $('#copycap').addEventListener('click', function () { copy(cap.value, 'Caption copied'); track('share:copy_caption'); });
  $('#openli').addEventListener('click', function () { copy(cap.value, 'Caption copied. Paste it into your LinkedIn post.'); track('share:linkedin_post'); });
  $('#dlvid').addEventListener('click', function () { track('share:download_video'); });
  var ns = $('#nativeshare');
  if (ns && navigator.canShare && B.ready) {
    fetch('/m/' + encodeURIComponent(B.id) + '/cert.mp4').then(function (r) { return r.blob(); }).then(function (blob) {
      var file = new File([blob], 'certificate.mp4', { type: 'video/mp4' });
      if (navigator.canShare({ files: [file] })) { ns.hidden = false; ns.addEventListener('click', function () { navigator.share({ files: [file], text: cap.value, title: B.eventName }).then(function () { track('share:native'); }).catch(function () {}); }); }
    }).catch(function () {});
  }
  cap.addEventListener('input', updateLinks);
  // poll until the video is ready so the download button lights up without a reload
  if (!B.ready) { var n = 0, iv = setInterval(function () { n++; if (n > 60) return clearInterval(iv); fetch('/api/verify/' + encodeURIComponent(B.id)).then(function () { return fetch('/m/' + encodeURIComponent(B.id) + '/cert.mp4', { method: 'HEAD' }); }).then(function (r) { if (r.ok) { clearInterval(iv); location.reload(); } }).catch(function () {}); }, 5000); }
})();
