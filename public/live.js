/* Live certificate player. Calls the SAME renderer the MP4 is made with, once per animation frame. */
(function () {
  function mount(el, spec, opts) {
    opts = opts || {};
    var R = window.CertRenderer, reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var start = performance.now(), raf = 0, visible = true, last = 0, stopped = false;
    function draw(t) { el.innerHTML = R.renderFrame(spec, t, { mode: 'live' }); }
    function tick(now) {
      raf = 0; if (stopped) return;
      if (visible && !document.hidden && now - last >= 33) { last = now; draw((now - start) / 1000); }
      raf = requestAnimationFrame(tick);
    }
    function play() { if (reduce) { draw(R.FINAL_T); return; } if (!raf) raf = requestAnimationFrame(tick); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(el);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (reduce) draw(R.FINAL_T); });
    play();
    return {
      replay: function () { start = performance.now(); if (reduce) draw(R.FINAL_T); },
      setTheme: function (th) { spec.theme = th; if (reduce) draw(R.FINAL_T); },
      destroy: function () { stopped = true; if (raf) cancelAnimationFrame(raf); },
      still: function () { draw(R.FINAL_T); },
    };
  }
  window.mountCertificate = mount;
})();
