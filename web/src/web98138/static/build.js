/* 98138.world online build instructions (feature 019). Hand-written, no build step, first-party
   only: it fetches this map's prebuilt cells.json (feature 015) and draws the board one 16 x 16
   square at a time, for a phone, a tablet or a laptop. On kit variants it can also fetch the
   official design's cells.json, to show the land plates and Earth Blue shadow tiles a used kit
   still carries, so a builder can tell the squares apart and see which pieces are already on.
   Progress ("I've built this square") is kept in this browser's localStorage only; nothing is
   sent anywhere. The build sheets (PDF) stay the printable instructions.
   Not affiliated with or endorsed by The LEGO Group. */
(function (root) {
  'use strict';
  var SIZE = 16;                               // studs per square side
  var COLS = 'ABCDEFGH';
  var PART = { L: '6141', O: '98138', S: '98138', M: '3070b' };
  var KIT_LAND = 'lego_white';
  var KIT_SHADOW = 'lego_earth_blue';

  // ---- pure functions (also run by the web tests under Node) --------------------------------

  function marginKey(data, i) {
    var ring = data.margin && data.margin.ring;
    if (ring) {
      if (!data._ring) {
        data._ring = new Uint8Array(data.width * data.height);
        ring.cells.forEach(function (j) { data._ring[j] = 1; });
      }
      if (data._ring[i]) return ring.color;
    }
    return data.margin ? data.margin.color : 'lego_black';
  }

  function cellKeys(data) {                    // default color key per cell, row-major as hung
    var n = data.width * data.height, out = new Array(n);
    for (var i = 0; i < n; i++) {
      var k = data.cells.charAt(i);
      if (k === 'S') out[i] = data.shadow.color;
      else if (k === 'M') out[i] = marginKey(data, i);
      else if (k === 'P') out[i] = data.plaque ? data.plaque.color : 'lego_black';
      else {
        var L = data.layers[k === 'L' ? 'land' : 'ocean'];
        out[i] = L.colors[L.classes[i]];
      }
    }
    return out;
  }

  function cellPart(data, i) {
    var k = data.cells.charAt(i);
    return k === 'P' ? (data.plaque ? data.plaque.part_id : '10202') : PART[k];
  }

  function squares(data) {                     // the squares in build-sheet order: A1..A5, B1..
    var out = [], nx = data.width / SIZE, ny = data.height / SIZE;
    for (var x = 0; x < nx; x++) for (var y = 0; y < ny; y++) out.push({ x: x, y: y, label: COLS.charAt(x) + (y + 1) });
    return out;
  }

  function squareCells(data, sq) {             // board indices, row by row within the square
    var out = [];
    for (var r = 0; r < SIZE; r++) for (var c = 0; c < SIZE; c++) out.push((sq.y * SIZE + r) * data.width + sq.x * SIZE + c);
    return out;
  }

  function kitLabel(strips, sq) {              // the kit's own section label of the square as hung
    return strips && strips.length === COLS.length ? strips.charAt(sq.x) + (sq.y + 1) : COLS.charAt(sq.x) + (sq.y + 1);
  }

  function kitStart(kit) {
    // What a used kit still carries with its ocean tiles taken off: White land plates and the
    // official design's Earth Blue (shadow) tiles. kit = the official-31203 cells.json, as hung.
    var n = kit.width * kit.height, out = new Array(n), oc = kit.layers.ocean;
    for (var i = 0; i < n; i++) {
      var k = kit.cells.charAt(i);
      if (k === 'L') out[i] = { part: '6141', key: KIT_LAND };
      else if (k === 'S' || oc.colors[oc.classes[i]] === KIT_SHADOW) out[i] = { part: '98138', key: KIT_SHADOW };
      else out[i] = null;
    }
    return out;
  }

  function studStatus(part, key, start) {      // 'place' | 'have' (already on) | 'swap'
    if (!start) return 'place';
    return start.part === part && start.key === key ? 'have' : 'swap';
  }

  function squareSummary(data, keys, sq, start) {
    // per color in the square: studs in all, to place, already on; plus swaps and land studs
    var rows = {}, order = [], swaps = 0, land = 0, shadow = 0;
    squareCells(data, sq).forEach(function (i) {
      var part = cellPart(data, i), key = keys[i], id = part + ':' + key;
      var st = studStatus(part, key, start ? start[i] : null);
      if (!rows[id]) { rows[id] = { part: part, key: key, total: 0, place: 0, have: 0 }; order.push(id); }
      rows[id].total++;
      if (st === 'have') rows[id].have++; else rows[id].place++;
      if (st === 'swap') swaps++;
      if (start && start[i]) { if (start[i].part === '6141') land++; else shadow++; }
    });
    var list = order.map(function (id) { return rows[id]; });
    list.sort(function (a, b) { return b.total - a.total || (a.key < b.key ? -1 : 1); });
    return { colors: list, swaps: swaps, land: land, shadow: shadow };
  }

  function parseDone(text) {
    try { var v = JSON.parse(text || '[]'); return Array.isArray(v) ? v.filter(function (s) { return typeof s === 'string'; }) : []; }
    catch (e) { return []; }
  }

  var core = { cellKeys: cellKeys, cellPart: cellPart, squares: squares, squareCells: squareCells,
               kitLabel: kitLabel, kitStart: kitStart, studStatus: studStatus,
               squareSummary: squareSummary, parseDone: parseDone };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }

  // ---- the page ----------------------------------------------------------------------------

  var doc = root.document;
  var box = doc.getElementById('builder');
  if (!box || !root.fetch || !doc.createElement('canvas').getContext) return;
  var $ = function (sel) { return box.querySelector(sel); };
  var data, keys, info = {}, list, kit = null, start = null, current = 0, highlight = null;
  var mode = 'build', useStart = box.getAttribute('data-start') === 'used';
  var storeKey = '98138-build:' + (box.getAttribute('data-store') || '');
  var strips = box.getAttribute('data-strips') || '';
  var done = loadDone();

  function el(tag, attrs, kids) {
    var e = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }

  function loadDone() {
    try { return parseDone(root.localStorage.getItem(storeKey)); } catch (e) { return []; }
  }
  function saveDone() {
    try { root.localStorage.setItem(storeKey, JSON.stringify(done)); } catch (e) { /* private mode */ }
  }

  function rgb(part, key) {
    var r = info[part] && info[part][key];
    return r ? 'rgb(' + r.rgb.join(',') + ')' : '#888';
  }
  function name(part, key) {
    var r = info[part] && info[part][key];
    return r ? r.lego.name : key.replace(/^lego_/, '').replace(/_/g, ' ');
  }
  var PART_NAME = { '6141': 'round plate', '98138': 'round tile', '3070b': 'square tile', '10202': 'tile' };

  function sizeCanvas(cv, w, h) {
    var dpr = root.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function stud(ctx, part, cx, cy, r, fill) {
    ctx.fillStyle = fill;
    if (part === '3070b' || part === '10202') { ctx.fillRect(cx - r * 1.1, cy - r * 1.1, r * 2.2, r * 2.2); return; }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fill();
  }

  // the whole board, with the square grid, done squares and the current square
  function drawOverview() {
    var cv = $('.bd-overview canvas'), w = cv.parentNode.clientWidth || 600;
    var px = w / data.width, h = px * data.height, ctx = sizeCanvas(cv, w, h);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < keys.length; i++) {
      var x = i % data.width, y = (i - x) / data.width;
      var key = keys[i], part = cellPart(data, i);
      if (mode === 'find') {
        if (!start || !start[i]) continue;
        key = start[i].key; part = start[i].part;
      }
      stud(ctx, part, (x + 0.5) * px, (y + 0.5) * px, px * 0.45, rgb(part, key));
    }
    var s = SIZE * px;
    list.forEach(function (sq, n) {
      var x0 = sq.x * s, y0 = sq.y * s;
      if (done.indexOf(sq.label) >= 0) {
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x0, y0, s, s);
        ctx.strokeStyle = '#7ddc7d'; ctx.lineWidth = Math.max(2, s / 12);
        ctx.beginPath(); ctx.moveTo(x0 + s * .28, y0 + s * .52); ctx.lineTo(x0 + s * .43, y0 + s * .68); ctx.lineTo(x0 + s * .72, y0 + s * .34); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
      ctx.strokeRect(x0 + .5, y0 + .5, s - 1, s - 1);
      if (s >= 40) {
        ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = Math.round(s / 8) + 'px system-ui, sans-serif';
        ctx.fillText(sq.label, x0 + 3, y0 + Math.round(s / 8) + 2);
      }
    });
    var cur = list[current];
    ctx.strokeStyle = '#ffcc00'; ctx.lineWidth = 3;
    ctx.strokeRect(cur.x * s + 1.5, cur.y * s + 1.5, s - 3, s - 3);
  }

  // one square, large: studs with row and column numbers, a guide every four studs
  function drawSquare() {
    var cv = $('.bd-square canvas'), avail = Math.min(cv.parentNode.clientWidth || 360, 620);
    var pad = Math.max(16, Math.round(avail / 26)), px = (avail - pad) / SIZE, w = pad + px * SIZE;
    var ctx = sizeCanvas(cv, w, w), sq = list[current], cells = squareCells(data, sq);
    cv.style.width = w + 'px'; cv.style.height = w + 'px';
    var dark = root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = dark ? '#a3adb9' : '#5a6573';
    ctx.font = Math.round(pad * 0.55) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var n = 0; n < SIZE; n++) {
      ctx.fillText(String(n + 1), pad + (n + 0.5) * px, pad / 2);
      ctx.fillText(String(n + 1), pad / 2, pad + (n + 0.5) * px);
    }
    ctx.fillStyle = '#2b2f33'; ctx.fillRect(pad, pad, px * SIZE, px * SIZE);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1;
    for (var g = 4; g < SIZE; g += 4) {
      ctx.beginPath(); ctx.moveTo(pad + g * px, pad); ctx.lineTo(pad + g * px, pad + SIZE * px); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, pad + g * px); ctx.lineTo(pad + SIZE * px, pad + g * px); ctx.stroke();
    }
    cells.forEach(function (i, j) {
      var c = j % SIZE, r = (j - c) / SIZE, part = cellPart(data, i), key = keys[i];
      var cx = pad + (c + 0.5) * px, cy = pad + (r + 0.5) * px;
      var st = studStatus(part, key, useStart && start ? start[i] : null);
      var faded = (highlight && highlight !== part + ':' + key) || (!highlight && st === 'have');
      ctx.globalAlpha = faded ? (highlight ? 0.12 : 0.3) : 1;
      stud(ctx, part, cx, cy, px * 0.42, rgb(part, key));
      ctx.globalAlpha = 1;
      if (st === 'swap' && (!highlight || highlight === part + ':' + key)) {
        ctx.strokeStyle = '#e8384f'; ctx.lineWidth = Math.max(2, px / 9);
        ctx.beginPath(); ctx.arc(cx, cy, px * 0.47, 0, 2 * Math.PI); ctx.stroke();
      }
      if (highlight === part + ':' + key) {
        ctx.strokeStyle = dark ? '#fff' : '#ffcc00'; ctx.lineWidth = Math.max(1.5, px / 14);
        ctx.beginPath(); ctx.arc(cx, cy, px * 0.46, 0, 2 * Math.PI); ctx.stroke();
      }
    });
  }

  function legendRow(row) {
    var id = row.part + ':' + row.key, on = highlight === id;
    var count = useStart && start ? row.place : row.total;
    var b = el('button', { type: 'button', class: 'bd-color' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false' }, [
      el('span', { class: 'bd-dot' + (row.part === '3070b' ? ' sq' : '') }),
      el('span', { class: 'bd-cname', text: name(row.part, row.key) }),
      el('span', { class: 'bd-ccount', text: count ? '× ' + count : 'all on' }),
      useStart && start && row.have ? el('span', { class: 'bd-chave', text: row.have + ' already on' }) : null,
      el('span', { class: 'bd-cpart', text: PART_NAME[row.part] || row.part })
    ]);
    b.querySelector('.bd-dot').style.background = rgb(row.part, row.key);
    b.addEventListener('click', function () { highlight = on ? null : id; renderSquare(); });
    return el('li', {}, [b]);
  }

  function renderSquare() {
    var sq = list[current], sum = squareSummary(data, keys, sq, useStart ? start : null);
    var kl = kitLabel(strips, sq);
    $('.bd-label').textContent = 'Square ' + sq.label;
    var where = 'Column ' + COLS.charAt(sq.x) + ' (' + (sq.x + 1) + ' of ' + data.width / SIZE + ' from the left), row ' +
                (sq.y + 1) + ' of ' + data.height / SIZE + ' from the top.';
    if (box.getAttribute('data-kit') === '1' && kl !== sq.label) where += ' In the kit’s own instructions this is section ' + kl + '.';
    $('.bd-where').textContent = where;
    var notes = [];
    if (useStart && start) {
      if (sum.land || sum.shadow) notes.push('Already on this square from the kit: ' + sum.land + ' White land plates and ' + sum.shadow + ' Earth Blue shadow tiles (shown faded).');
      else notes.push('This is a plain square: no land and no shadow tiles. All plain squares look alike, so any of them can be built as this one.');
      if (sum.swaps) notes.push(sum.swaps === 1 ? 'One stud circled in red has a kit piece that this map colors differently: take it off and put on the color shown.'
                                               : sum.swaps + ' studs circled in red have kit pieces that this map colors differently: take them off and put on the colors shown.');
    }
    $('.bd-notes').textContent = notes.join(' ');
    var ul = $('.bd-legend'); ul.textContent = '';
    sum.colors.forEach(function (r) { ul.appendChild(legendRow(r)); });
    $('.bd-hint').textContent = highlight ? 'Showing only ' + name(highlight.split(':')[0], highlight.split(':')[1]) + '. Tap it again to see every color.'
                                          : 'Tap a color to see only its studs.';
    var cb = $('.bd-done'); cb.checked = done.indexOf(sq.label) >= 0;
    $('.bd-progress').textContent = done.length + ' of ' + list.length + ' squares built';
    $('.bd-prev').disabled = current === 0; $('.bd-next').disabled = current === list.length - 1;
    drawSquare(); drawOverview();
  }

  function select(n, fromHash) {
    current = Math.max(0, Math.min(list.length - 1, n));
    highlight = null;
    if (!fromHash) { try { root.history.replaceState(null, '', root.location.pathname + root.location.search + '#' + list[current].label); } catch (e) { /* ignore */ } }
    renderSquare();
  }

  function setMode(m) {
    mode = m;
    box.querySelectorAll('.bd-mode button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
    $('.bd-find').hidden = m !== 'find';
    $('.bd-build').hidden = m !== 'build';
    if (m === 'find') renderFind(); else renderSquare();
  }

  function thumb(sq) {
    var cv = el('canvas', { width: 64, height: 64, 'aria-hidden': 'true' }), ctx = cv.getContext('2d');
    ctx.fillStyle = '#3a3f45'; ctx.fillRect(0, 0, 64, 64);
    squareCells(data, sq).forEach(function (i, j) {
      var c = j % SIZE, r = (j - c) / SIZE, s = start[i];
      if (!s) { ctx.fillStyle = '#4b5158'; ctx.fillRect(c * 4 + 1.5, r * 4 + 1.5, 1, 1); return; }
      ctx.fillStyle = rgb(s.part, s.key);
      ctx.beginPath(); ctx.arc(c * 4 + 2, r * 4 + 2, 1.9, 0, 2 * Math.PI); ctx.fill();
    });
    return cv;
  }

  function renderFind() {
    var grid = $('.bd-cards'), plain = [];
    grid.textContent = '';
    if (!start) { $('.bd-find-note').textContent = 'The kit pattern could not be loaded.'; return; }
    // reading order (row by row), so the cards sit like the board
    var byRow = list.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    byRow.forEach(function (sq) {
      var has = squareCells(data, sq).some(function (i) { return start[i]; });
      if (!has) plain.push(sq.label);
      var b = el('button', { type: 'button', class: 'bd-card' + (has ? '' : ' plain') + (done.indexOf(sq.label) >= 0 ? ' done' : ''),
                             'aria-label': 'Square ' + sq.label + (has ? '' : ', plain') + (done.indexOf(sq.label) >= 0 ? ', built' : '') },
                 [thumb(sq), el('span', { text: sq.label })]);
      b.addEventListener('click', function () { setMode('build'); select(list.indexOf(sq)); box.querySelector('.bd-build').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      grid.appendChild(b);
    });
    $('.bd-find-note').textContent = plain.length
      ? plain.length + ' squares have no land (' + plain.join(', ') + '). They all look alike, so any plain square can be built as any of them.'
      : '';
  }

  function init(d, k) {
    data = d; keys = cellKeys(data); list = squares(data);
    Object.keys(data.palette).forEach(function (p) { info[p] = {}; data.palette[p].forEach(function (r) { info[p][r.key] = r; }); });
    if (k) { kit = k; start = kitStart(kit); }
    var hash = (root.location.hash || '').replace('#', '').toUpperCase();
    var n = list.map(function (s) { return s.label; }).indexOf(hash);
    current = n >= 0 ? n : 0;

    $('.bd-start').hidden = !start;
    box.querySelectorAll('input[name="bd-start"]').forEach(function (r) {
      r.checked = (r.value === 'used') === useStart;
      r.addEventListener('change', function (e) { if (e.target.checked) { useStart = e.target.value === 'used'; renderSquare(); } });
    });
    $('.bd-mode').hidden = !start;
    box.querySelectorAll('.bd-mode button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    $('.bd-prev').addEventListener('click', function () { select(current - 1); });
    $('.bd-next').addEventListener('click', function () { select(current + 1); });
    $('.bd-done').addEventListener('change', function (e) {
      var lab = list[current].label, at = done.indexOf(lab);
      if (e.target.checked && at < 0) done.push(lab);
      if (!e.target.checked && at >= 0) done.splice(at, 1);
      saveDone(); renderSquare();
    });
    $('.bd-reset').addEventListener('click', function () {
      if (!root.confirm || root.confirm('Clear the ticks on every square?')) { done = []; saveDone(); renderSquare(); }
    });
    var ov = $('.bd-overview canvas');
    ov.addEventListener('click', function (e) {
      var rect = ov.getBoundingClientRect(), s = rect.width / (data.width / SIZE);
      var x = Math.floor((e.clientX - rect.left) / s), y = Math.floor((e.clientY - rect.top) / s);
      var m = list.findIndex(function (q) { return q.x === x && q.y === y; });
      if (m >= 0) { if (mode === 'find') setMode('build'); select(m); }
    });
    var sc = $('.bd-square canvas'), tx = null, ty = null;
    sc.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
    sc.addEventListener('touchend', function (e) {
      if (tx === null) return;
      var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) select(current + (dx < 0 ? 1 : -1));
      tx = null;
    });
    box.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') { select(current + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { select(current - 1); e.preventDefault(); }
    });
    root.addEventListener('hashchange', function () {
      var m = list.map(function (s) { return s.label; }).indexOf((root.location.hash || '').replace('#', '').toUpperCase());
      if (m >= 0 && m !== current) select(m, true);
    });
    var t = null;
    root.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (mode === 'find') renderFind(); else renderSquare(); }, 120); });
    box.hidden = false;
    $('.bd-status').textContent = '';
    setMode(box.getAttribute('data-mode') === 'find' && start && n < 0 ? 'find' : 'build');
  }

  var getJSON = function (url) { return root.fetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
  var kitUrl = box.getAttribute('data-kit-cells');
  Promise.all([getJSON(box.getAttribute('data-cells')), kitUrl ? getJSON(kitUrl).catch(function () { return null; }) : null])
    .then(function (r) { init(r[0], r[1]); })
    .catch(function () {
      var s = doc.getElementById('builder-fallback');
      if (s) s.textContent = 'The online instructions could not be loaded. The build sheets (PDF) below have every square.';
    });
})(this);
