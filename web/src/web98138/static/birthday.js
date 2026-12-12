/* 98138.world birthday page (feature 019): fireworks the first time the page is opened in this
   browser (remembered in localStorage only; nothing is sent anywhere), and on "Fireworks again".
   The sparks are the kit's nine ocean tile colors, and round 1 x 1 tiles rain down.
   Hand-written, first-party only. Not affiliated with or endorsed by The LEGO Group. */
(function (root) {
  'use strict';
  var doc = root.document;
  var show = doc.getElementById('bday-show');
  if (!show) return;
  var again = doc.querySelector('.bday-again');
  var go = show.querySelector('.bday-go');
  var cv = show.querySelector('.bday-sky');
  var ctx = cv.getContext && cv.getContext('2d');
  var key = show.getAttribute('data-key');
  // the kit's ocean tile colors (Earth Blue lightened to show on the night sky), White, gold
  var COLORS = ['#3d6fb0', '#008f9b', '#36aebf', '#4b9f4a', '#bbe90b', '#e4cd9e', '#f8bb3d',
                '#fe8a18', '#ff698f', '#ffffff', '#ffcc00'];
  var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var rockets = [], sparks = [], studs = [], raf = null, t0 = 0, w = 0, h = 0, lastLaunch = 0, running = false;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function resize() {
    var dpr = root.devicePixelRatio || 1;
    w = root.innerWidth; h = root.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launch() {
    rockets.push({ x: rand(w * 0.15, w * 0.85), y: h + 10, vx: rand(-1, 1), vy: -rand(h / 70, h / 52),
                   color: pick(COLORS), fuse: rand(0.55, 0.85) });
  }

  function burst(x, y, color) {
    var n = Math.round(rand(46, 80)), shape = Math.random() < 0.3 ? 'ring' : 'ball', alt = pick(COLORS);
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2, s = shape === 'ring' ? 4.2 : rand(1, 5.2);
      sparks.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: rand(0.010, 0.018),
                    color: i % 3 ? color : alt, r: rand(1.6, 3) });
    }
  }

  function rain(n) {
    for (var i = 0; i < n; i++) {
      studs.push({ x: rand(0, w), y: rand(-h, -10), vy: rand(1.5, 3.5), vx: rand(-0.6, 0.6), r: rand(7, 12),
                   color: pick(COLORS), spin: rand(0, Math.PI * 2), vs: rand(-0.08, 0.08) });
    }
  }

  function drawStud(s) {           // a round 1 x 1 tile seen from above, tilted as it falls
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.spin); ctx.scale(1, Math.abs(Math.cos(s.spin)) * 0.6 + 0.4);
    ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(-s.r * 0.3, -s.r * 0.3, s.r * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function frame(t) {
    if (!t0) t0 = t;
    var age = (t - t0) / 1000;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(8, 14, 30, 0.28)';
    ctx.fillRect(0, 0, w, h);
    if (age < 9 && t - lastLaunch > (age < 1.5 ? 260 : 520)) { launch(); if (Math.random() < 0.4) launch(); lastLaunch = t; }
    ctx.globalCompositeOperation = 'lighter';
    rockets = rockets.filter(function (r) {
      r.x += r.vx; r.y += r.vy; r.vy += h / 4200;
      ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2); ctx.fill();
      if (r.vy > -h / 260 || r.y < h * (1 - r.fuse)) { burst(r.x, r.y, r.color); return false; }
      return true;
    });
    sparks = sparks.filter(function (p) {
      p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.05; p.life -= p.decay;
      if (p.life <= 0) return false;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life + 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      return true;
    });
    ctx.globalCompositeOperation = 'source-over';
    studs = studs.filter(function (s) {
      s.y += s.vy; s.x += s.vx; s.spin += s.vs; drawStud(s);
      return s.y < h + 20;
    });
    if (age > 2 && age < 7 && studs.length < 60) rain(2);
    if (age < 12 || sparks.length || rockets.length) raf = root.requestAnimationFrame(frame);
    else raf = null;
  }

  function stillScene() {          // reduced motion: one quiet picture, no movement
    ctx.fillStyle = 'rgb(8, 14, 30)'; ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 90; i++) drawStud({ x: rand(0, w), y: rand(0, h), r: rand(6, 11), color: pick(COLORS), spin: 0 });
  }

  function open() {
    if (!ctx) return;
    show.hidden = false;
    doc.body.classList.add('bday-on');
    resize();
    rockets = []; sparks = []; studs = []; t0 = 0; lastLaunch = 0; running = true;
    if (still) stillScene();
    else { rain(18); raf = root.requestAnimationFrame(frame); }
    go.focus();
    try { root.localStorage.setItem(key, String(Date.now())); } catch (e) { /* private mode */ }
  }

  function close() {
    if (!running) return;
    running = false;
    if (raf) root.cancelAnimationFrame(raf);
    raf = null;
    show.classList.add('bday-leaving');
    root.setTimeout(function () {
      show.hidden = true; show.classList.remove('bday-leaving');
      doc.body.classList.remove('bday-on');
      if (again) again.focus();
    }, 450);
  }

  go.addEventListener('click', close);
  cv.addEventListener('click', close);
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  root.addEventListener('resize', function () { if (running) { resize(); if (still) stillScene(); } });
  if (again) { again.hidden = false; again.addEventListener('click', open); }

  var seen = null;
  try { seen = root.localStorage.getItem(key); } catch (e) { seen = null; }
  if (!seen) open();
})(this);
