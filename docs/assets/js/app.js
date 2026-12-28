/* หน้าจอ: ล็อกอินด้วยสมาชิกกลาง ขอข้อมูลจาก gas/Code.gs แล้ววาดแท็บ */
(function () {
  'use strict';
  var C = window.Calc, cfg = window.DASHBOARD_CONFIG || {};
  var TABS = ['overview', 'trend', 'compare', 'fund', 'quality'];
  var COLORS = ['#2563EB', '#F97316', '#10B981', '#E11D74', '#8B5CF6', '#06B6D4', '#EAB308', '#DC2626', '#4F46E5', '#65A30D', '#C026D3', '#0D9488'];
  var METRICS = { calc: 'ยอดคำนวณ', paid: 'ออก Statement แล้ว', pending: 'ยังไม่ออก', rate: 'ร้อยละออก Statement' };
  var D = null, tab = 'overview', gate = null, charts = [], sheets = [];
  var F = { year: 0, unit: '', from: 1, to: 12 }, O = { metric: 'calc', log: false, q: '', fund: '', cat: '', dim: 'calc' };
  var DIMS = { calc: 'ยอดคำนวณ', paid: 'ออก Statement แล้ว', pending: 'ยังไม่ออก', times: 'จำนวนครั้ง', rate: 'ร้อยละออก Statement' };
  var $ = function (id) { return document.getElementById(id); };
  var view = $('view');

  function esc(v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v, d) { return v == null ? 'N/A' : v.toLocaleString('th-TH', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function baht(v) { return num(v, 2); }
  function short(v) {
    if (v == null) return 'N/A';
    var a = Math.abs(v);
    return a >= 1e6 ? num(v / 1e6, a >= 1e8 ? 0 : 1) + ' ล้าน' : a >= 1e3 ? num(v / 1e3, 0) + ' พัน' : num(v, 0);
  }
  function pct(v) { return v == null ? 'N/A' : num(v, 1) + '%'; }
  function change(v) { return v == null ? 'N/A' : (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + num(Math.abs(v), 1) + '%'; }
  function yearColor(y) { return COLORS[C.years(D).indexOf(y) % COLORS.length]; }
  function metricOf(t) { return !t ? null : O.metric === 'rate' ? C.rate(t) : t[O.metric]; }
  /* รหัสคู่กับชื่อ สำหรับตัวเลือกและตาราง */
  function units2() { return C.units(D).map(function (u) { return [u[0], u[0] + ' ' + u[1]]; }); }
  function unitName() { var u = C.units(D).filter(function (x) { return x[0] === F.unit; })[0]; return u ? u[1] : 'ทุกหน่วยบริการ'; }
  function scopeText() {
    return (F.year ? 'ปีงบ ' + F.year : 'ปีงบ ' + C.years(D)[0] + '–' + C.years(D).slice(-1)[0]) + ' · ' + unitName() +
      (F.from > 1 || F.to < 12 ? ' · ' + C.MONTHS[F.from - 1] + '–' + C.MONTHS[F.to - 1] : '');
  }

  function card(cls, title, sub, body) { return '<section class="card ' + cls + '"><h3>' + title + '</h3><div class="card-sub">' + sub + '</div>' + body + '</section>'; }
  function canvas(id, tall) { return '<div class="chart-box' + (tall ? ' tall' : '') + '"><canvas id="' + id + '" role="img"></canvas></div>'; }
  function analysis(items) {
    items = items.filter(Boolean);
    return items.length ? '<div class="analysis"><b><i class="fa-solid fa-magnifying-glass-chart"></i> บทวิเคราะห์</b><ul>' + items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul></div>' : '';
  }
  /** ตาราง + ปุ่มส่งออก; cols = [{h, num, f(แสดงผล)}] rows = อาร์เรย์ค่าดิบ */
  function table(name, cols, rows, foot) {
    var id = sheets.push({ name: name, head: cols.map(function (c) { return c.h; }), rows: foot ? rows.concat([foot]) : rows }) - 1;
    function tr(r, tag) {
      return '<tr>' + cols.map(function (c, i) {
        var v = r[i], text = v == null ? 'N/A' : c.f ? c.f(v) : v;
        return '<' + tag + ' class="' + (c.num ? 'num' : '') + (c.wrap ? ' wrap' : '') + '">' + (c.html ? text : esc(text)) + '</' + tag + '>';
      }).join('') + '</tr>';
    }
    return '<div class="tools"><button type="button" class="btn btn-xlsx" data-x="' + id + '"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel</button></div>' +
      '<div class="table-wrap"><table><thead><tr>' + cols.map(function (c) { return '<th class="' + (c.num ? 'num' : '') + '">' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return tr(r, 'td'); }).join('') + '</tbody>' + (foot ? '<tfoot>' + tr(foot, 'td') + '</tfoot>' : '') + '</table></div>';
  }

  function chart(id, type, labels, datasets, o) {
    o = o || {};
    var fmt = o.fmt || short, horizontal = !!o.horizontal;
    var value = { beginAtZero: !o.log, type: o.log ? 'logarithmic' : 'linear', stacked: !!o.stacked, ticks: { callback: function (v) { return fmt(v); } } };
    var cat = { stacked: !!o.stacked, ticks: { autoSkip: !horizontal } };
    var scales = horizontal ? { x: value, y: cat } : { x: cat, y: value };
    charts.push(new Chart($(id), {
      type: type, data: { labels: labels, datasets: datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, indexAxis: horizontal ? 'y' : 'x',
        layout: { padding: { top: 18, right: horizontal ? 60 : 4 } },
        scales: type === 'doughnut' ? {} : scales,
        plugins: {
          legend: { display: datasets.length > 1 || type === 'doughnut', position: o.legend || 'bottom' },
          datalabels: { display: o.labels === false ? false : 'auto', anchor: 'end', align: horizontal ? 'right' : 'top', font: { size: 10, weight: 'bold' }, formatter: function (v) { return v == null ? '' : fmt(v); } },
          tooltip: { callbacks: { label: function (c) { return (c.dataset.label || c.label) + ': ' + (o.fmt ? o.fmt(c.raw) : baht(c.raw)); } } }
        }
      }
    }));
    $(id).setAttribute('aria-label', labels.join(', '));
  }
  function bar(label, data, color) { return { label: label, data: data, backgroundColor: color, borderRadius: 8 }; }
  function line(label, data, color) { return { label: label, data: data, borderColor: color, backgroundColor: color, borderWidth: 3, tension: .3, pointRadius: 4, pointBorderColor: '#fff', pointBorderWidth: 2 }; }

  function kpi(title, value, sub, icon, ring) {
    return '<div class="kpi' + (ring == null ? '' : ' has-ring') + '"><div class="kpi-title">' + title + '</div><div class="kpi-value">' + value + '</div><div class="kpi-sub">' + sub + '</div>' +
      '<i class="fa-solid ' + icon + ' kpi-ico"></i>' + (ring == null ? '' : '<div class="ring-wrap"><div class="ring" style="--p:' + Math.min(100, ring) + '"></div>' + pct(ring) + '</div>') + '</div>';
  }

  /* ---------- ภาพรวม ---------- */
  function overview() {
    var rows = C.filterM(D, F);
    if (!rows.length) return empty();
    var t = C.sum(rows, C.addM), full = F.from === 1 && F.to === 12, ft = full ? C.sum(C.filterF(D, F), C.addF) : null;
    var ys = C.uniq(rows.map(function (r) { return r[0]; })).sort();
    var byYear = C.group(rows, function (r) { return r[0]; }, C.addM);
    var byUnit = C.group(rows, function (r) { return r[1]; }, C.addM);
    var names = new Map(C.units(D));
    var unitRows = Array.from(byUnit).sort(function (a, b) { return b[1].calc - a[1].calc; });
    var cmp = F.year ? C.yoy(D, F, F.year) : null;
    view.innerHTML = '<div class="kpi-grid">' +
      kpi('ยอดคำนวณ', short(t.calc), baht(t.calc) + ' บาท', 'fa-calculator') +
      kpi('ออก Statement แล้ว', short(t.paid), baht(t.paid) + ' บาท', 'fa-circle-check', C.rate(t)) +
      kpi('ยังไม่ออก Statement', short(t.pending), baht(t.pending) + ' บาท', 'fa-hourglass-half') +
      kpi('จำนวนครั้งบริการ', ft ? num(ft.times) : 'N/A', full ? 'จากข้อมูลกองทุนย่อย' : 'ข้อมูลครั้งไม่แยกรายเดือน', 'fa-users') +
      '</div><div class="main-grid">' +
      card('col-6 c-blue', 'ยอดชดเชยรายปีงบประมาณ', scopeText(), canvas('c1') + analysis([
        'ออก Statement แล้ว ' + pct(C.rate(t)) + ' ของยอดคำนวณ ' + short(t.calc) + ' บาท',
        ys.length > 1 && 'ยอดคำนวณสูงสุดปีงบ ' + ys.slice().sort(function (a, b) { return byYear.get(b).calc - byYear.get(a).calc; })[0],
        cmp && cmp.pct != null && 'เทียบปีงบ ' + (F.year - 1) + ' ช่วงเดือนเดียวกัน (' + cmp.months + ' เดือน): ' + change(cmp.pct)
      ]) + table('รายปี', [{ h: 'ปีงบประมาณ' }, { h: 'ยอดคำนวณ', num: 1, f: baht }, { h: 'ออกแล้ว', num: 1, f: baht }, { h: 'ยังไม่ออก', num: 1, f: baht }, { h: 'ร้อยละออก', num: 1, f: pct }],
        ys.map(function (y) { var v = byYear.get(y); return [y, v.calc, v.paid, v.pending, C.rate(v)]; }), ['รวม', t.calc, t.paid, t.pending, C.rate(t)])) +
      card('col-6 c-green', 'ยอดตามหน่วยบริการ', scopeText(), canvas('c2') + analysis([
        unitRows.length > 1 && esc(names.get(unitRows[0][0])) + ' มียอดคำนวณสูงสุด คิดเป็น ' + pct(t.calc ? unitRows[0][1].calc / t.calc * 100 : null) + ' ของยอดรวม',
        unitRows.length > 1 && 'ยอดยังไม่ออกมากที่สุด: ' + esc(names.get(unitRows.slice().sort(function (a, b) { return b[1].pending - a[1].pending; })[0][0]))
      ]) + table('หน่วยบริการ', [{ h: 'รหัส' }, { h: 'หน่วยบริการ' }, { h: 'ยอดคำนวณ', num: 1, f: baht }, { h: 'ออกแล้ว', num: 1, f: baht }, { h: 'ยังไม่ออก', num: 1, f: baht }, { h: 'ร้อยละออก', num: 1, f: pct }],
        unitRows.map(function (u) { return [u[0], names.get(u[0]), u[1].calc, u[1].paid, u[1].pending, C.rate(u[1])]; }))) +
      '</div>';
    chart('c1', 'bar', ys.map(String), [bar('ออกแล้ว', ys.map(function (y) { return byYear.get(y).paid; }), '#2563EB'), bar('ยังไม่ออก', ys.map(function (y) { return byYear.get(y).pending; }), '#F97316')]);
    chart('c2', 'bar', unitRows.map(function (u) { return names.get(u[0]); }), [bar('ออกแล้ว', unitRows.map(function (u) { return u[1].paid; }), '#2563EB'), bar('ยังไม่ออก', unitRows.map(function (u) { return u[1].pending; }), '#F97316')], { stacked: true, horizontal: true, labels: false });
  }

  /* ---------- แนวโน้ม ---------- */
  function trend() {
    var rows = C.filterM(D, F);
    if (!rows.length) return empty();
    var ys = C.uniq(rows.map(function (r) { return r[0]; })).sort();
    var g = C.group(rows, function (r) { return r[0] + '|' + r[3]; }, C.addM);
    var months = C.MONTHS.slice(F.from - 1, F.to);
    var val = function (y, m) { return metricOf(g.get(y + '|' + m)); };
    var timeline = [];
    ys.forEach(function (y) { months.forEach(function (name, i) { var m = F.from + i; if (g.has(y + '|' + m)) timeline.push([y, m, name + ' ' + String(m <= 3 ? y - 1 : y).slice(-2), g.get(y + '|' + m)]); }); });
    var isRate = O.metric === 'rate', fmt = isRate ? pct : undefined;
    var sorted = timeline.filter(function (x) { return metricOf(x[3]) != null; }).sort(function (a, b) { return metricOf(b[3]) - metricOf(a[3]); });
    var show = function (x) { return x[2] + ' (' + (isRate ? pct(metricOf(x[3])) : short(metricOf(x[3])) + ' บาท') + ')'; };
    var opts = '<div class="filterbar"><label>ตัวชี้วัด <select id="oMetric">' + Object.keys(METRICS).map(function (k) { return '<option value="' + k + '"' + (k === O.metric ? ' selected' : '') + '>' + METRICS[k] + '</option>'; }).join('') +
      '</select></label><label><input type="checkbox" id="oLog"' + (O.log ? ' checked' : '') + (isRate ? ' disabled' : '') + '> แกนลอการิทึม (เมื่อยอดต่างกันมาก)</label></div>';
    view.innerHTML = opts + '<div class="main-grid">' +
      card('col-12 c-purple', 'แนวโน้มต่อเนื่องรายเดือน: ' + METRICS[O.metric], scopeText(), canvas('c1', true) + analysis([
        sorted.length && 'สูงสุด: ' + show(sorted[0]), sorted.length > 1 && 'ต่ำสุด: ' + show(sorted[sorted.length - 1])
      ])) +
      card('col-12 c-blue', 'เทียบเดือนเดียวกันข้ามปีงบประมาณ: ' + METRICS[O.metric], scopeText(), canvas('c2', true) +
        analysis(ys.filter(function (y) { return C.years(D).indexOf(y - 1) >= 0; }).map(function (y) {
          var c = C.yoy(D, F, y);
          return c.pct == null ? null : 'ปีงบ ' + y + ' เทียบ ' + (y - 1) + ' (' + c.months + ' เดือนเดียวกัน) ยอดคำนวณ ' + change(c.pct);
        })) +
        table('แนวโน้มรายเดือน', [{ h: 'ปีงบประมาณ' }, { h: 'เดือน' }, { h: 'ยอดคำนวณ', num: 1, f: baht }, { h: 'ออกแล้ว', num: 1, f: baht }, { h: 'ยังไม่ออก', num: 1, f: baht }, { h: 'ร้อยละออก', num: 1, f: pct }],
          timeline.map(function (x) { return [x[0], x[2], x[3].calc, x[3].paid, x[3].pending, C.rate(x[3])]; }))) +
      '</div>';
    var one = line(METRICS[O.metric], timeline.map(function (x) { return metricOf(x[3]); }), '#8B5CF6');
    one.fill = true; one.backgroundColor = '#8B5CF633';
    chart('c1', 'line', timeline.map(function (x) { return x[2]; }), [one], { log: O.log && !isRate, fmt: fmt, labels: false });
    chart('c2', 'line', months, ys.map(function (y) { return line('ปีงบ ' + y, months.map(function (_, i) { return val(y, F.from + i); }), yearColor(y)); }), { log: O.log && !isRate, fmt: fmt, labels: false });
    $('oMetric').onchange = function () { O.metric = this.value; render(); };
    $('oLog').onchange = function () { O.log = this.checked; render(); };
  }

  /* ---------- เปรียบเทียบหน่วยบริการ ---------- */
  function compare() {
    var f = Object.assign({}, F, { unit: '' }), rows = C.filterM(D, f);
    if (!rows.length) return empty();
    var ys = C.uniq(rows.map(function (r) { return r[0]; })).sort();
    var list = units2();
    var g = C.group(rows, function (r) { return r[1] + '|' + r[0]; }, C.addM);
    var total = C.group(rows, function (r) { return r[1]; }, C.addM);
    var ranked = list.filter(function (u) { return total.has(u[0]); }).sort(function (a, b) { return (C.rate(total.get(b[0])) || -1) - (C.rate(total.get(a[0])) || -1); });
    var sub = scopeText().replace(unitName(), 'ทุกหน่วยบริการ');
    view.innerHTML = '<div class="main-grid">' +
      card('col-12 c-orange', 'อันดับร้อยละการออก Statement', sub, '<ol class="rank">' + ranked.map(function (u, i) {
        var t = total.get(u[0]), r = C.rate(t);
        return '<li><span class="no">' + (i + 1) + '</span><span class="who"><b>' + esc(u[1]) + '</b><small>ยังไม่ออก ' + short(t.pending) + ' บาท</small></span><span class="track"><span class="fill" style="width:' + Math.min(100, r || 0) + '%"></span></span><span class="pc">' + pct(r) + '</span></li>';
      }).join('') + '</ol>' + analysis([
        ranked.length > 1 && esc(ranked[0][1]) + ' ออก Statement ได้ร้อยละสูงสุด ' + pct(C.rate(total.get(ranked[0][0]))),
        ranked.length > 1 && esc(ranked[ranked.length - 1][1]) + ' ต่ำสุด ' + pct(C.rate(total.get(ranked[ranked.length - 1][0])))
      ])) +
      card('col-12 c-blue', 'ยอดคำนวณรายหน่วยบริการ แยกปีงบประมาณ', sub, canvas('c1', true) +
        table('เปรียบเทียบหน่วยบริการ', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: baht }; }), [{ h: 'รวม', num: 1, f: baht }, { h: 'ร้อยละออก', num: 1, f: pct }]),
          ranked.map(function (u) { return [u[1]].concat(ys.map(function (y) { var v = g.get(u[0] + '|' + y); return v ? v.calc : null; }), [total.get(u[0]).calc, C.rate(total.get(u[0]))]); }))) +
      card('col-12 c-green', 'ร้อยละออก Statement รายปี', sub, canvas('c2', true)) + '</div>';
    var names = ranked.map(function (u) { return u[1]; });
    var sets = function (get) { return ys.map(function (y) { return bar('ปีงบ ' + y, ranked.map(function (u) { var v = g.get(u[0] + '|' + y); return v ? get(v) : null; }), yearColor(y)); }); };
    chart('c1', 'bar', names, sets(function (v) { return v.calc; }), { labels: false });
    chart('c2', 'bar', names, sets(C.rate), { fmt: pct, labels: false });
  }

  /* ---------- กองทุนย่อย: หลายมิติ กองทุน × ปี × โรงพยาบาล ---------- */
  function catOf(code) { return (D.categories || {})[code] || 'ไม่ระบุหมวด'; }
  function fund() {
    var inCat = function (r) { return !O.cat || catOf(r[4]) === O.cat; };
    var cats = C.uniq(D.funds.map(function (r) { return catOf(r[4]); })).sort();
    var all = C.filterF(D, F).filter(inCat);
    if (!all.length) { O.cat = ''; all = C.filterF(D, F); }
    if (!all.length) return empty();
    var m = O.dim, isRate = m === 'rate';
    var get = function (t) { return !t ? null : isRate ? C.rate(t) : t[m]; };
    var fmt = isRate ? pct : m === 'times' ? num : baht, tick = isRate ? pct : undefined;
    var everyYear = C.filterF(D, { year: 0, unit: F.unit }).filter(inCat);
    var ys = C.years(D), units = units2();
    var names = C.uniq(all.map(function (r) { return r[3]; }));
    var total = C.group(all, function (r) { return r[3]; }, C.addF);
    names.sort(function (a, b) { return total.get(b).calc - total.get(a).calc; });
    if (O.fund && names.indexOf(O.fund) < 0) O.fund = '';
    var picked = O.fund || names[0];
    var byFundYear = C.group(everyYear, function (r) { return r[3] + '|' + r[0]; }, C.addF);
    var byFundUnit = C.group(all, function (r) { return r[3] + '|' + r[1]; }, C.addF);
    var pickedRows = D.funds.filter(function (r) { return r[3] === picked; });
    var byUnitYear = C.group(pickedRows, function (r) { return r[1] + '|' + r[0]; }, C.addF);
    var q = O.q.trim().toLowerCase();
    var shown = names.filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0 || all.some(function (r) { return r[3] === n && r[4].toLowerCase().indexOf(q) >= 0; }); });
    var yc = F.year && ys.indexOf(F.year - 1) >= 0 ? F.year : ys[ys.length - 2] || ys[0];
    // เทียบสองปีที่ครบ 12 เดือนล่าสุด ถ้าไม่ได้เลือกปี
    if (!F.year) ys.forEach(function (y) { if (C.uniq(D.monthly.filter(function (r) { return r[0] === y; }).map(function (r) { return r[3]; })).length === 12 && ys.indexOf(y - 1) >= 0) yc = y; });
    var change2 = function (a, b) { return isRate ? (a == null || b == null ? null : a - b) : (a == null || !b ? null : (a - b) / b * 100); };
    var yearScope = 'ทุกปีงบประมาณ · ' + unitName();
    var sub = (F.year ? 'ปีงบ ' + F.year : 'ทุกปีงบประมาณ') + ' · ' + unitName() + ' · ข้อมูลกองทุนย่อยเป็นยอดทั้งปี ไม่แยกเดือน';
    var top = names.slice().sort(function (a, b) { return (get(total.get(b)) || 0) - (get(total.get(a)) || 0); }).slice(0, 10);
    var catTotals = C.group(everyYear, function (r) { return catOf(r[4]) + '|' + r[0]; }, C.addF);
    var controls = '<div class="filterbar"><label>ค่าที่แสดง <select id="oDim">' + Object.keys(DIMS).map(function (k) { return '<option value="' + k + '"' + (k === m ? ' selected' : '') + '>' + DIMS[k] + '</option>'; }).join('') +
      '</select></label><label>หมวดกองทุน <select id="oCat"><option value="">ทุกหมวด</option>' + cats.map(function (c) { return '<option' + (c === O.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></label><label>เจาะลึกกองทุน <select id="oFund">' + names.map(function (n) { return '<option' + (n === picked ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
      '</select></label><label>ค้นหาในตาราง <input type="search" id="oQ" placeholder="ชื่อหรือรหัส" value="' + esc(O.q) + '"></label></div>';
    var cols = [{ h: 'กองทุนย่อย', wrap: 1 }];
    var detail = Array.from(C.group(all, function (r) { return JSON.stringify([r[3], r[4]]); }, C.addF))
      .map(function (e) { var k = JSON.parse(e[0]), t = e[1]; return [k[0], k[1], catOf(k[1]), t.times, t.calc, t.paid, t.pending, C.rate(t)]; })
      .filter(function (r) { return shown.indexOf(r[0]) >= 0; }).sort(function (a, b) { return b[4] - a[4]; });
    view.innerHTML = controls + '<div class="main-grid">' +
      card('col-6 c-pink', '10 กองทุนแรก: ' + DIMS[m], sub, canvas('c1', true) + analysis([
        esc(top[0]) + ' สูงสุด ' + (isRate ? pct(get(total.get(top[0]))) : short(get(total.get(top[0]))))
      ])) +
      card('col-6 c-purple', 'หมวดกองทุน เปรียบเทียบรายปี: ' + DIMS[m], yearScope, canvas('c2', true)) +
      card('col-12 c-blue', 'โรงพยาบาล × ปี: ' + esc(picked), DIMS[m], canvas('c3', true) +
        table('โรงพยาบาลรายปี', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmt }; })),
          units.map(function (u) { return [u[1]].concat(ys.map(function (y) { return get(byUnitYear.get(u[0] + '|' + y)); })); }))) +
      card('col-12 c-green', 'กองทุน × ปี: ' + DIMS[m], yearScope + ' · คอลัมน์ท้าย = ปี ' + yc + ' เทียบปี ' + (yc - 1),
        table('กองทุนรายปี', cols.concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmt }; }), [{ h: isRate ? 'ต่าง (จุด)' : 'เปลี่ยนแปลง', num: 1, f: isRate ? function (v) { return (v > 0 ? '+' : '') + num(v, 1); } : change }]),
          shown.map(function (n) { var v = ys.map(function (y) { return get(byFundYear.get(n + '|' + y)); }); return [n].concat(v, [change2(v[ys.indexOf(yc)], v[ys.indexOf(yc - 1)])]); }))) +
      card('col-12 c-orange', 'กองทุน × โรงพยาบาล: ' + DIMS[m], sub.replace(unitName(), 'ตามตัวกรอง'),
        table('กองทุนรายโรงพยาบาล', cols.concat(units.map(function (u) { return { h: u[1], num: 1, f: fmt }; }), F.unit || isRate ? [] : [{ h: 'รวม', num: 1, f: fmt }]),
          shown.map(function (n) { return [n].concat(units.map(function (u) { return get(byFundUnit.get(n + '|' + u[0])); }), F.unit || isRate ? [] : [get(total.get(n))]); }))) +
      card('col-12 c-blue', 'รายละเอียดกองทุนย่อย', sub,
        table('กองทุนย่อย', [{ h: 'กองทุนย่อย', wrap: 1 }, { h: 'รหัส' }, { h: 'หมวด' }, { h: 'ครั้ง', num: 1, f: num }, { h: 'ยอดคำนวณ', num: 1, f: baht }, { h: 'ออกแล้ว', num: 1, f: baht }, { h: 'ยังไม่ออก', num: 1, f: baht }, { h: 'ร้อยละออก', num: 1, f: pct }], detail)) +
      '</div>';
    var cut = function (n) { return n.length > 34 ? n.slice(0, 33) + '…' : n; };
    chart('c1', 'bar', top.map(cut), [bar(DIMS[m], top.map(function (n) { return get(total.get(n)); }), top.map(function (_, i) { return COLORS[i]; }))], { horizontal: true, fmt: tick });
    var shownCats = O.cat ? [O.cat] : cats;
    chart('c2', 'bar', shownCats, ys.map(function (y) { return bar('ปี ' + y, shownCats.map(function (c) { return get(catTotals.get(c + '|' + y)); }), yearColor(y)); }), { labels: false, fmt: tick });
    chart('c3', 'bar', units.map(function (u) { return u[1]; }), ys.map(function (y) { return bar('ปี ' + y, units.map(function (u) { return get(byUnitYear.get(u[0] + '|' + y)); }), yearColor(y)); }), { labels: false, fmt: tick });
    $('oDim').onchange = function () { O.dim = this.value; render(); };
    $('oCat').onchange = function () { O.cat = this.value; O.fund = ''; render(); };
    $('oFund').onchange = function () { O.fund = this.value; render(); };
    $('oQ').onchange = function () { O.q = this.value; render(); };
  }

  /* ---------- ตรวจสอบและส่งออก ---------- */
  function quality() {
    var rec = C.reconcile(D).filter(function (r) { return (!F.year || r.year === F.year) && (!F.unit || r.code === F.unit); });
    var months = C.group(D.monthly, function (r) { return r[0]; }, C.addM), ys = C.years(D);
    var have = function (y) { return C.uniq(D.monthly.filter(function (r) { return r[0] === y; }).map(function (r) { return r[3]; })).length; };
    var jumps = ys.slice(1).map(function (y) {
      if (have(y) < 12 || have(y - 1) < 12) return null;
      var p = (months.get(y).calc - months.get(y - 1).calc) / months.get(y - 1).calc * 100;
      return Math.abs(p) >= 50 ? 'ยอดคำนวณรวมปีงบ ' + y + ' ต่างจากปี ' + (y - 1) + ' ' + change(p) + ' ควรตรวจสอบกับรายงานต้นทาง' : null;
    });
    var bad = rec.filter(function (r) { return !r.ok; }).length;
    view.innerHTML = '<div class="main-grid">' +
      card('col-12 c-orange', 'ข้อสังเกตคุณภาพข้อมูล', 'คำนวณจากข้อมูลทั้งหมดในชีต', analysis(jumps.concat(
        ys.filter(function (y) { return have(y) < 12; }).map(function (y) { return 'ปีงบ ' + y + ' มีข้อมูล ' + have(y) + ' เดือน ห้ามเทียบยอดทั้งปีกับปีอื่นโดยตรง'; }),
        [bad ? 'ยอดรายเดือนกับกองทุนย่อยไม่ตรงกัน ' + bad + ' รายการ' : 'ยอดรายเดือนกับกองทุนย่อยตรงกันทุกรายการ (' + rec.length + ' รายการ)']))) +
      card('col-12 c-green', 'ตรวจสอบยอดรายเดือนกับกองทุนย่อย', 'ส่วนต่างไม่เกิน 1 บาทถือว่าตรงกัน',
        table('ตรวจสอบยอด', [{ h: 'ปีงบประมาณ' }, { h: 'หน่วยบริการ' }, { h: 'ผลรวมรายเดือน', num: 1, f: baht }, { h: 'ผลรวมกองทุนย่อย', num: 1, f: baht }, { h: 'ส่วนต่าง', num: 1, f: baht }, { h: 'ผล', html: 1, f: function (v) { return v === 'ตรงกัน' ? '<span class="tag ok">ตรงกัน</span>' : '<span class="tag bad">ไม่ตรง</span>'; } }],
          rec.map(function (r) { return [r.year, r.code + ' ' + r.name, r.monthly, r.fund, r.diff, r.ok ? 'ตรงกัน' : 'ไม่ตรง']; }))) +
      '</div>';
  }

  function empty() { view.innerHTML = '<div class="state-box">N/A ไม่มีข้อมูลตามตัวกรองนี้</div>'; }

  /* ---------- ส่งออก ---------- */
  function addSheet(wb, name, head, rows) {
    var ws = XLSX.utils.aoa_to_sheet([head].concat(rows));
    ws['!cols'] = head.map(function (h, i) { return { wch: Math.min(48, Math.max(12, String(h).length + 2, rows.slice(0, 50).reduce(function (m, r) { return Math.max(m, String(r[i] == null ? '' : r[i]).length + 2); }, 0))) }; });
    Object.keys(ws).forEach(function (k) { var c = ws[k]; if (c && c.t === 'n' && Math.abs(c.v) !== Math.round(Math.abs(c.v))) c.z = '#,##0.00'; });
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  function save(wb, name) { XLSX.writeFile(wb, 'statement-uc_' + name + '_' + new Date().toISOString().slice(0, 10) + '.xlsx'); }
  function exportAll() {
    if (!D) return;
    var wb = XLSX.utils.book_new(), names = new Map(C.units(D));
    addSheet(wb, 'รายเดือน', ['ปีงบประมาณ', 'รหัส', 'หน่วยบริการ', 'เดือน', 'ยอดคำนวณ', 'ออกแล้ว', 'ยังไม่ออก'],
      C.filterM(D, F).map(function (r) { return [r[0], r[1], names.get(r[1]), C.MONTHS[r[3] - 1], r[4], r[5], r[6]]; }));
    addSheet(wb, 'กองทุนย่อย (ทั้งปี)', ['ปีงบประมาณ', 'รหัส', 'หน่วยบริการ', 'กองทุนย่อย', 'รหัสกองทุน', 'ครั้ง', 'ยอดคำนวณ', 'ออกแล้ว', 'ยังไม่ออก'], C.filterF(D, F));
    save(wb, 'all');
  }

  /* ---------- โครงหน้า ---------- */
  var RENDER = { overview: overview, trend: trend, compare: compare, fund: fund, quality: quality };
  function hidden(id) { return !!(gate && gate.has(id)); }
  function render() {
    if (!D) return;
    charts.forEach(function (c) { c.destroy(); }); charts = []; sheets = [];
    document.querySelectorAll('#tabs button').forEach(function (b) { b.hidden = hidden(b.dataset.tab); b.classList.toggle('active', b.dataset.tab === tab); });
    if (TABS.every(hidden)) { view.innerHTML = '<div class="state-box">ผู้ดูแลปิดทุกแท็บอยู่</div>'; return; }
    if (hidden(tab)) { tab = TABS.filter(function (t) { return !hidden(t); })[0]; return render(); }
    RENDER[tab]();
  }
  function fill(id, options, value) {
    $(id).innerHTML = options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    $(id).value = String(value);
  }
  function filters() {
    fill('fYear', [[0, 'ทุกปี']].concat(C.years(D).map(function (y) { return [y, y]; })), F.year);
    fill('fUnit', [['', 'ทุกหน่วยบริการ']].concat(units2()), F.unit);
    var m = C.MONTHS.map(function (n, i) { return [i + 1, n]; });
    fill('fFrom', m, F.from); fill('fTo', m, F.to);
    $('filters').hidden = false;
  }
  function onFilter(e) {
    F.year = Number($('fYear').value); F.unit = $('fUnit').value; F.from = Number($('fFrom').value); F.to = Number($('fTo').value);
    if (F.from > F.to) { if (e.target.id === 'fFrom') F.to = F.from; else F.from = F.to; filters(); }
    render();
  }
  function fail(text) { view.innerHTML = '<div class="state-box">' + esc(text) + '</div>'; }

  async function load() {
    if (!cfg.apiUrl) return fail('ยังไม่ได้ตั้งค่า apiUrl ใน config.js (ดู docs-th/01-ติดตั้ง.md)');
    try {
      await MSAuth.ensure();
      fail('กำลังโหลดข้อมูล…');
      var res = await fetch(cfg.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'data', session: localStorage.getItem('ms-v2-session') || '' }) });
      var r = await res.json();
      if (r.auth === false) { localStorage.removeItem('ms-v2-session'); location.reload(); return; }
      if (!r.ok) return fail(r.message || 'โหลดข้อมูลไม่สำเร็จ');
      gate = window.MSTabs ? await window.MSTabs : null;
      D = r.data;
      if (r.admin && cfg.dataAdminUrl) { $('btnAdmin').href = cfg.dataAdminUrl; $('btnAdmin').hidden = false; }
      $('asOf').textContent = D.asOf || 'N/A';
      $('unitCount').textContent = C.units(D).length + ' แห่ง';
      var last = C.years(D).slice(-1)[0];
      var n = C.uniq(D.monthly.filter(function (x) { return x[0] === last; }).map(function (x) { return x[3]; })).length;
      $('note').hidden = n >= 12;
      $('note').textContent = 'ปีงบประมาณ ' + last + ' มีข้อมูล ' + n + ' เดือน และเดือนล่าสุดอาจยังออก Statement ไม่ครบ';
      filters(); render();
    } catch (e) { console.error(e); fail('โหลดข้อมูลไม่สำเร็จ กรุณากดโหลดใหม่'); }
  }

  $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } };
  ['fYear', 'fUnit', 'fFrom', 'fTo'].forEach(function (id) { $(id).onchange = onFilter; });
  $('fReset').onclick = function () { F = { year: 0, unit: '', from: 1, to: 12 }; filters(); render(); };
  view.onclick = function (e) {
    var b = e.target.closest('[data-x]'); if (!b) return;
    var s = sheets[b.dataset.x], wb = XLSX.utils.book_new(); addSheet(wb, s.name, s.head, s.rows); save(wb, tab);
  };
  $('btnAll').onclick = exportAll;
  $('btnPrint').onclick = function () { print(); };
  $('btnReload').onclick = function () { location.reload(); };
  if (cfg.credit) $('foot').textContent += ' · ' + cfg.credit;
  Chart.register(ChartDataLabels);
  Chart.defaults.font.family = '"Noto Sans Thai",sans-serif';
  Chart.defaults.color = '#475569';
  load();
})();
