/* ตัวเลขกำกับกราฟครบทุกค่า: ใส่ในแท่ง/ชิ้นเมื่อพอดี ไม่พอดีวางนอกพร้อมเส้นโยง และขยับหลบไม่ให้ทับกัน
 * options.plugins.numbers.text(value, datasetIndex, index) คืนข้อความ · total(sum) = ยอดรวมปลายแท่งซ้อน · dataset.numbers === false = ไม่ใส่ */
(function () {
  'use strict';
  function rgb(c) { var m = /^#(..)(..)(..)/.exec(c || ''); return m ? m.slice(1, 4).map(function (h) { return parseInt(h, 16); }) : [71, 85, 105]; }
  function light(c) { var v = rgb(c); return v[0] * .299 + v[1] * .587 + v[2] * .114 > 165; }
  function ink(c) { return 'rgb(' + rgb(c).map(function (v) { return Math.round(v * .55); }).join(',') + ')'; }
  function colorAt(d, i, line) { var c = line && d.borderColor ? d.borderColor : d.backgroundColor; return Array.isArray(c) ? c[i % c.length] : c; }

  function layout(chart, o) {
    var ctx = chart.ctx, area = chart.chartArea, size = o.size || 10, H = size + 3, items = [], placed = [], stats = { all: 0, forced: 0 };
    var stacked = chart.data.datasets.length > 1 && chart.options.scales && ['x', 'y'].some(function (k) { return chart.options.scales[k] && chart.options.scales[k].stacked; });
    var side = chart.options.indexAxis === 'y', sums = {};
    ctx.save(); ctx.font = '700 ' + size + 'px ' + Chart.defaults.font.family;
    var wide = function (t) { return ctx.measureText(t).width; };
    chart.data.datasets.forEach(function (d, di) {
      if (!chart.isDatasetVisible(di) || d.numbers === false) return;
      var meta = chart.getDatasetMeta(di);
      meta.data.forEach(function (e, i) {
        var v = d.data[i];
        if (v == null || (typeof v === 'number' && !isFinite(v)) || e.hidden || (chart.getDataVisibility && meta.type === 'doughnut' && !chart.getDataVisibility(i))) return;
        if (meta.type === 'bar' && stacked) { var s = sums[i] || (sums[i] = { v: 0, n: 0, end: null, e: e }); s.v += v; if (v) s.n++; if (!s.end || (side ? e.x > s.end : e.y < s.end)) { s.end = side ? e.x : e.y; } }
        if (!v && (stacked || meta.type === 'doughnut')) return;
        var t = o.text(v, di, i);
        if (!t) return;
        items.push({ t: t, w: wide(t), e: e, type: meta.type, v: v, color: colorAt(d, i, meta.type === 'line' || meta.type === 'radar') });
      });
    });
    if (o.total && stacked) Object.keys(sums).forEach(function (i) { var s = sums[i]; if (s.n < 2) return; var t = o.total(s.v); items.unshift({ t: t, w: wide(t), type: 'total', e: s.e, end: s.end, v: s.v, color: '#0F172A' }); });
    ctx.restore();

    var limit = { l: 1, r: chart.width - 1, t: 1, b: area ? Math.min(chart.height, area.bottom + (chart.config.type === 'doughnut' ? 14 : 0)) : chart.height };
    if (chart.config.type === 'radar') limit.b = area.bottom;
    function box(x, y, w, h) { return { l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 }; }
    function inside(b) { return b.l >= limit.l && b.r <= limit.r && b.t >= limit.t && b.b <= limit.b; }
    function free(b) { return placed.every(function (p) { return b.r <= p.l || b.l >= p.r || b.b <= p.t || b.t >= p.b; }); }
    /* ไล่ตำแหน่งจากใกล้ไปไกล เลือกจุดแรกที่ว่าง */
    function seek(it, x, y, w, h, ways) {
      var hit = null;
      var fn = typeof ways === 'function';
      for (var k = 0; k <= (fn ? 47 : 30) && !hit; k++) for (var j = 0; j < (fn ? 1 : ways.length) && !hit; j++) {
        var m = fn ? ways(k) : [ways[j][0] * k, ways[j][1] * k], b = box(x + m[0], y + m[1], w, h);
        if (inside(b) && free(b)) hit = { x: x + m[0], y: y + m[1], far: k, b: b };
      }
      /* รอบจุดแน่นมาก: ค้นเป็นวงกว้างขึ้นและใช้เส้นโยง */
      for (var ring = 12; ring <= 260 && !hit; ring += 7) for (var g = 0; g < 28 && !hit; g++) {
        var px = x + Math.cos(g * Math.PI / 14) * ring * 1.3, py = y + Math.sin(g * Math.PI / 14) * ring, q = box(px, py, w, h);
        if (inside(q) && free(q)) hit = { x: px, y: py, far: 40, b: q };
      }
      if (!hit) { stats.forced++; x = Math.max(limit.l + w / 2, Math.min(limit.r - w / 2, x)); y = Math.max(limit.t + h / 2, Math.min(limit.b - h / 2, y)); hit = { x: x, y: y, far: 0, b: box(x, y, w, h) }; }
      it.x = hit.x; it.y = hit.y; it.far = hit.far; placed.push(hit.b); stats.all++;
    }
    function fix(it, x, y, turn, inner) { it.x = x; it.y = y; it.turn = turn; it.inner = inner; it.far = 0; placed.push(turn ? box(x, y, H, it.w) : box(x, y, it.w, H)); stats.all++; }

    var bars = items.filter(function (it) { return it.type === 'bar'; }), later = [];
    /* แท่งแคบ: หมุนตัวเลขทั้งกราฟให้เหมือนกัน */
    var turn = !side && !stacked && bars.some(function (it) { return it.w + 2 > Math.max(it.e.width * 1.12, chart.data.datasets.length === 1 ? area.width / chart.data.labels.length : 0); });
    items.forEach(function (it) {
      var e = it.e;
      if (it.type === 'bar' && stacked) {
        var w = side ? Math.abs(e.x - e.base) : e.width, h = side ? e.height : Math.abs(e.y - e.base), cx = side ? (e.x + e.base) / 2 : e.x, cy = side ? e.y : (e.y + e.base) / 2;
        it.cx = cx; it.cy = cy; it.bw = w; it.bh = h;
        if (it.w + 4 <= w && H <= h + 1) return fix(it, cx, cy, false, true);
        if (side && H <= w && it.w + 2 <= h) return fix(it, cx, cy, true, true);
      } else if (it.type === 'arc' || it.type === 'doughnut') {
        var a = (e.startAngle + e.endAngle) / 2, r = (e.innerRadius + e.outerRadius) / 2, span = (e.endAngle - e.startAngle) * r;
        it.a = a;
        if (span > Math.max(H + 4, it.w * Math.abs(Math.sin(a)) + 4) && e.outerRadius - e.innerRadius > it.w * .8) return fix(it, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, false, true);
      } else if (it.type === 'bubble' && e.options.radius * 2 > it.w + 4 && free(box(e.x, e.y, it.w, H))) return fix(it, e.x, e.y, false, false);
      later.push(it);
    });
    /* ใต้แท่งก่อน แล้วเหนือแท่ง */
    function lanes(up) { return function (k) { var d = Math.floor(k / 4) * 4, s = k % 2 ? -1 : 1; return [d * s, k % 4 > 1 ? -up : 0]; }; }
    var side1 = function (s) { return [[0, s]]; };
    later.forEach(function (it) {
      var e = it.e, neg = it.v < 0;
      if (it.type === 'total') { if (side) seek(it, it.end + 5 + it.w / 2, e.y, it.w, H, [[6, 0]]); else seek(it, e.x, it.end - 9, it.w, H, side1(-6)); it.bold = true; }
      else if (it.type === 'bar' && stacked) {
        it.from = [it.cx, it.cy];
        if (side) seek(it, it.cx, it.cy + it.bh / 2 + H / 2 + 1, it.w, H, lanes(it.bh + H + 2));
        else { it.from[0] += it.bw / 2; seek(it, it.cx + it.bw / 2 + 12 + it.w / 2, it.cy, it.w, H, [[0, -4], [0, 4], [it.w / 6, -4]]); }
        it.far = 9;
      }
      else if (it.type === 'bar') {
        if (side) seek(it, e.x + (neg ? -1 : 1) * (5 + it.w / 2), e.y, it.w, H, [[neg ? -5 : 5, 0]]);
        else { it.turn = turn; var hh = turn ? it.w : H; seek(it, e.x, e.y - 4 - hh / 2, turn ? Math.min(H, e.width) : it.w, hh, side1(-4)); }
        it.from = it.far > 30 ? [e.x, e.y] : null;
      }
      else if (it.type === 'arc' || it.type === 'doughnut') {
        var R = e.outerRadius, c = Math.cos(it.a), s = Math.sin(it.a);
        it.from = [e.x + c * (R - 2), e.y + s * (R - 2)];
        seek(it, e.x + c * (R + 12 + it.w / 2), e.y + s * (R + 14), it.w, H, [[0, -4], [0, 4], [c * 5, s * 5], [5, -2], [-5, -2]]); it.far = 9;
      }
      else { it.from = [e.x, e.y]; var up = it.type === 'bubble' ? e.options.radius + 8 : 12; seek(it, e.x, e.y - up, it.w, H, [[0, -3], [0, 3], [4, -2], [-4, -2], [4, 3], [-4, 3], [6, 0], [-6, 0]]); }
    });
    chart.$numbers = { items: items, stats: stats, size: size };
  }

  Chart.register({
    id: 'numbers',
    afterUpdate: function (chart) { chart.$numbers = null; },
    resize: function (chart) { chart.$numbers = null; },
    afterDatasetsDraw: function (chart, _, o) {
      if (!o || !o.text) return;
      if (!chart.$numbers) layout(chart, o);
      var ctx = chart.ctx, n = chart.$numbers;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      n.items.forEach(function (it) {
        if (it.from && it.far > 4) { ctx.beginPath(); ctx.moveTo(it.from[0], it.from[1]); ctx.lineTo(Math.max(it.x - it.w / 2, Math.min(it.x + it.w / 2, it.from[0])), it.y + (it.from[1] > it.y + 7 ? 6 : it.from[1] < it.y - 7 ? -6 : 0)); ctx.strokeStyle = it.color; ctx.lineWidth = 1; ctx.stroke(); }
      });
      n.items.forEach(function (it) {
        ctx.save(); ctx.translate(it.x, it.y); if (it.turn) ctx.rotate(-Math.PI / 2);
        ctx.font = (it.bold ? '800 ' : '700 ') + n.size + 'px ' + Chart.defaults.font.family;
        if (it.inner) ctx.fillStyle = light(it.color) ? '#0F172A' : '#fff';
        else { ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 3; ctx.strokeText(it.t, 0, 0); ctx.fillStyle = ink(it.color); }
        ctx.fillText(it.t, 0, 0); ctx.restore();
      });
      ctx.restore();
    }
  });
})();
