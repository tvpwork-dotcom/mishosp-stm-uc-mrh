/* หน้าจอ: ล็อกอินด้วยสมาชิกกลาง ขอข้อมูลจาก gas/Code.gs แล้ววาดแท็บ */
(function () {
  'use strict';
  var C = window.Calc, cfg = window.DASHBOARD_CONFIG || {};
  var TABS = ['overview', 'trend', 'compare', 'fund', 'multi', 'quality'], FUND_TABS = ['fund', 'multi'];
  var COLORS = ['#2563EB', '#F97316', '#10B981', '#E11D74', '#8B5CF6', '#06B6D4', '#EAB308', '#DC2626', '#4F46E5', '#65A30D', '#C026D3', '#0D9488'];
  var METRICS = { calc: 'ยอดคำนวณ', paid: 'ออก Statement แล้ว', pending: 'ไม่ออก Statement', rate: 'ร้อยละออก Statement', times: 'จำนวนครั้ง' };
  var SHORT = { paid: 'ออกแล้ว', pending: 'ไม่ออก', calc: 'ยอดคำนวณ', rate: 'ร้อยละออก', times: 'จำนวนครั้ง' };
  /* สองแท็บหลัก: claim = วิเคราะห์จากยอดคำนวณทั้งหมด · statement = แยกส่วนที่ออกและไม่ออก Statement */
  var GROUPS = {
    claim: { title: 'สรุปชดเชยจากยอดคำนวณ', em: 'รายได้จากการ Claim', metrics: ['calc'] },
    statement: { title: 'สรุปการชดเชยค่าบริการ', em: 'Statement', metrics: ['paid', 'pending', 'rate', 'calc', 'times'] }
  };
  var OTHER_PAY = 'จ่ายผ่านช่องทางอื่น';
  var DIMS = { fund: 'กองทุนย่อย', cat: 'หมวดกองทุน', unit: 'โรงพยาบาล', year: 'ปีงบประมาณ' };
  var STYLES = { group: 'แท่งเทียบกัน', stack: 'แท่งซ้อน', share: 'แท่งซ้อน 100%', line: 'เส้น', radar: 'เรดาร์' };
  var DEFAULT_YEARS = 5, OTHER = 'อื่นๆ';
  var D = null, tab = 'overview', group = 'claim', picked = {}, gate = null, charts = [], makers = {}, sheets = [];
  var F = {}, O = { log: false, q: '', x: 'fund', s: 'year', style: 'group', top: 10, y1: 0, y2: 0 };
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
  /* สีผูกกับโรงพยาบาล ไม่เปลี่ยนตามอันดับหรือตัวกรอง */
  function unitIndex(u) { return C.units(D).findIndex(function (x) { return x[0] === u; }); }
  function unitColor(u) { return COLORS[unitIndex(u) % COLORS.length]; }
  function catIndex(c) { return C.uniq(D.funds.map(function (r) { return C.catOf(D, r[4]); })).sort().indexOf(c) + 5; }
  function catColor(c) { return COLORS[catIndex(c) % COLORS.length]; }
  function yearIndex(y) { return C.years(D).indexOf(y); }
  function thaiDate(v) {
    var x = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d:\d\d))?/.exec(v || '');
    return x ? Number(x[3]) + ' ' + C.MONTHS[(Number(x[2]) + 2) % 12] + ' ' + (Number(x[1]) + 543) + (x[4] ? ' เวลา ' + x[4] + ' น.' : '') : v || 'N/A';
  }
  /* แยกตัวเลขกับหน่วย เพื่อให้ตัวเลขใหญ่กว่าหน่วย */
  function parts(v, m) {
    if (v == null) return ['N/A', ''];
    if (m === 'rate') return [num(v, 1), '%'];
    if (m === 'times') return [num(v), 'ครั้ง'];
    var x = short(v).split(' '); return [x[0], (x[1] || '') + 'บาท'];
  }
  function fact(label, v, m, note, icon, color, ring) { var x = parts(v, m); return { label: label, value: x[0], unit: x[1], note: note, icon: icon, color: color, ring: ring }; }
  function headOf(title, em) { return { net: 'เครือข่ายบริการสุขภาพจังหวัดแม่ฮ่องสอน', title: title, em: em, lead: scopeText(), date: 'ข้อมูล ณ ' + $('asOf').textContent }; }
  function hero(title, em, boxes) { return Info.hero(Object.assign(headOf(title, em), { boxes: boxes })); }
  function isFund() { return FUND_TABS.indexOf(tab) >= 0; }
  /* จำนวนครั้งมีเฉพาะข้อมูลกองทุนย่อย แท็บรายเดือนจึงกลับไปใช้ตัวแรกของแท็บหลัก */
  function claim() { return group === 'claim'; }
  function metrics() { return GROUPS[group].metrics.filter(function (k) { return k !== 'times' || isFund(); }); }
  function metric() { var list = metrics(); return list.indexOf(picked[group]) >= 0 ? picked[group] : list[0]; }
  function isLog() { return O.log && metric() !== 'rate'; }
  function val(t) { return C.value(t, metric()); }
  function fmtFull(v) { var m = metric(); return m === 'rate' ? pct(v) : m === 'times' ? num(v) : baht(v); }
  function fmtShort(v) { return metric() === 'rate' ? pct(v) : short(v); }
  function money1(v) { return short(v) + (Math.abs(v) >= 1e3 ? 'บาท' : ' บาท'); }
  function say(v) { return v == null ? 'N/A' : metric() === 'rate' ? pct(v) : metric() === 'times' ? num(v) + ' ครั้ง' : money1(v); }
  function fmtDelta(v) { return v == null ? 'N/A' : metric() === 'rate' ? (v > 0 ? '+' : '') + num(v, 1) + ' จุด' : change(v); }
  /* รหัสคู่กับชื่อ สำหรับตัวเลือกและตาราง */
  function units2() { return C.units(D).map(function (u) { return [u[0], u[0] + ' ' + u[1]]; }); }
  function inUnits() { return units2().filter(function (u) { return !F.units.length || F.units.indexOf(u[0]) >= 0; }); }
  function inYears() { return C.years(D).filter(function (y) { return !F.years.length || F.years.indexOf(y) >= 0; }); }
  function lastYears(n) { return C.years(D).slice(-n); }
  function defaults() { return { years: lastYears(DEFAULT_YEARS), units: [], from: 1, to: 12, cats: [], funds: [] }; }
  function yearText() {
    var y = inYears();
    return 'ปีงบ ' + (y.length > 1 && y[y.length - 1] - y[0] === y.length - 1 ? y[0] + '–' + y[y.length - 1] : y.join(', '));
  }
  function unitText() {
    var u = inUnits(), names = new Map(units2());
    return !F.units.length ? 'ทุกหน่วยบริการ' : u.length <= 3 ? u.map(function (x) { return names.get(x[0]); }).join(', ') : u.length + ' หน่วยบริการ';
  }
  function monthText() { return F.from > 1 || F.to < 12 ? ' · ' + C.MONTHS[F.from - 1] + '–' + C.MONTHS[F.to - 1] : ''; }
  function fundText() {
    return (F.cats.length ? ' · หมวด ' + F.cats.join(', ') : '') + (F.funds.length ? ' · ' + (F.funds.length <= 2 ? F.funds.join(', ') : F.funds.length + ' กองทุน') : '');
  }
  function scopeText() { return yearText() + ' · ' + unitText() + (isFund() ? fundText() + ' · ยอดทั้งปี ไม่แยกเดือน' : monthText()); }

  function expButtons(mode, title) {
    return ['png', 'pdf'].map(function (k) { return '<button type="button" class="btn btn-exp" data-exp="' + k + '" data-mode="' + mode + '" title="ส่งออก' + title + 'เป็น ' + k.toUpperCase() + '"><i class="fa-solid ' + (k === 'png' ? 'fa-image' : 'fa-file-pdf') + '"></i> ' + k.toUpperCase() + '</button>'; }).join('');
  }
  function card(cls, title, sub, body) {
    var graph = /<canvas|class="rank"|class="analysis"/.test(body);
    return '<section class="card ' + cls + '" data-title="' + esc(title) + '"><h3>' + esc(title) + '</h3><div class="card-sub">' + esc(sub) + '</div>' + (graph ? '<div class="card-exp">' + expButtons('chart', 'กราฟ') + '</div>' : '') + body + '</section>';
  }
  function canvas(id, size) { return '<div class="chart-box' + (size === true ? ' tall' : '') + '"' + (size > 1 ? ' style="height:' + size + 'px"' : '') + '><canvas id="' + id + '" role="img"></canvas></div>'; }
  function analysis(items) {
    items = items.filter(Boolean);
    return items.length ? '<div class="analysis"><b><i class="fa-solid fa-magnifying-glass-chart"></i> บทวิเคราะห์</b><ul>' + items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul></div>' : '';
  }
  /** ตาราง + ปุ่มส่งออก; cols = [{h, num, f(แสดงผล), heat}] rows = อาร์เรย์ค่าดิบ · heat = ระบายสีตามค่า (เทียบกันทุกช่องที่ตั้ง heat) */
  function table(name, cols, rows, foot) {
    var id = sheets.push({ name: name, head: cols.map(function (c) { return c.h; }), rows: foot ? rows.concat([foot]) : rows }) - 1;
    var max = 0;
    rows.forEach(function (r) { cols.forEach(function (c, i) { if (c.heat && r[i] > max) max = r[i]; }); });
    function tr(r, body) {
      return '<tr>' + cols.map(function (c, i) {
        var v = r[i], text = v == null ? 'N/A' : c.f ? c.f(v) : v;
        /* รากที่สองช่วยให้เห็นความต่างของค่าน้อยเมื่อมีค่าหนึ่งสูงมาก */
        var heat = body && c.heat && max && v > 0 ? ' style="background:rgba(37,99,235,' + (Math.sqrt(v / max) * .42).toFixed(3) + ')"' : '';
        return '<td class="' + (c.num ? 'num' : '') + (c.wrap ? ' wrap' : '') + '"' + heat + '>' + (c.html ? text : esc(text)) + '</td>';
      }).join('') + '</tr>';
    }
    return '<div class="tools"><span>ตาราง</span><button type="button" class="btn btn-xlsx" data-x="' + id + '"><i class="fa-solid fa-file-excel"></i> Excel</button>' + expButtons('table', 'ตาราง') + '</div>' +
      '<div class="table-wrap"><table><thead><tr>' + cols.map(function (c) { return '<th class="' + (c.num ? 'num' : '') + '">' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return tr(r, true); }).join('') + '</tbody>' + (foot ? '<tfoot>' + tr(foot, false) + '</tfoot>' : '') + '</table></div>';
  }
  /* คอลัมน์ยอดมาตรฐาน: claim = ยอดคำนวณและสัดส่วนของยอดรวม · statement = แยกออก/ไม่ออก */
  function moneyCols() {
    var c = function (h, f) { return { h: h, num: 1, f: f }; };
    return claim() ? [c('ยอดคำนวณ', baht), c('สัดส่วน', pct)] : [c('ออกแล้ว', baht), c('ไม่ออก', baht), c('ยอดคำนวณ', baht), c('ร้อยละออก', pct)];
  }
  function money(t, all) { return claim() ? [t.calc, all && all.calc ? t.calc / all.calc * 100 : null] : [t.paid, t.pending, t.calc, C.rate(t)]; }
  function perTime(t) { return t && t.times ? t.calc / t.times : null; }
  function perTimeBox(t, note) { var v = perTime(t); return { label: 'ยอดคำนวณเฉลี่ยต่อครั้ง', value: num(v), unit: v == null ? '' : 'บาท/ครั้ง', note: note, icon: 'fa-receipt', color: 4 }; }

  /** วาดกราฟ และเก็บวิธีสร้างไว้วาดซ้ำแบบความละเอียดสูงตอนส่งออก */
  function chart(id, type, labels, datasets, o) {
    o = o || {};
    var fmt = o.fmt || fmtShort, full = o.full || fmtFull, horizontal = !!o.horizontal, round = type === 'doughnut' || type === 'radar';
    var cut = function (n) { n = String(n); var m = o.cut || 34; return n.length > m ? n.slice(0, m - 1) + '…' : n; };
    makers[id] = function (target, ratio) {
      var value = { beginAtZero: !o.log, type: o.log ? 'logarithmic' : 'linear', stacked: !!o.stacked, max: o.max, ticks: { callback: function (v) { return fmt(v); } } };
      var cat = { stacked: !!o.stacked, ticks: { autoSkip: !horizontal } };
      var scales = type === 'doughnut' ? {} : type === 'radar' ? { r: { beginAtZero: true, ticks: { callback: function (v) { return fmt(v); }, backdropColor: 'transparent' } } } : horizontal ? { x: value, y: cat } : { x: cat, y: value };
      var config = {
        type: type, data: { labels: labels.map(cut), datasets: datasets.map(function (d) { return Object.assign({}, d, { label: d.label == null ? d.label : cut(d.label) }); }) },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false, indexAxis: horizontal ? 'y' : 'x',
          layout: { padding: { top: 18, right: horizontal ? 70 : 8 } }, scales: scales,
          plugins: {
            legend: { display: datasets.length > 1 || type === 'doughnut', position: o.legend || 'bottom' },
            datalabels: { display: o.labels === false ? false : 'auto', anchor: 'end', align: round ? 'start' : horizontal ? 'right' : 'top', color: type === 'doughnut' ? '#fff' : '#475569', font: { size: 10, weight: 'bold' }, formatter: o.labelText || function (v) { return v == null ? '' : fmt(v); } },
            tooltip: { callbacks: { title: function (c) { return c.length ? String(labels[c[0].dataIndex]) : ''; }, label: o.tip || function (c) { return (datasets[c.datasetIndex].label || labels[c.dataIndex]) + ': ' + full(c.raw); } } }
          }
        }
      };
      if (ratio) config.options.devicePixelRatio = ratio;
      if (o.tweak) o.tweak(config);
      return new Chart(target, config);
    };
    charts.push(makers[id]($(id)));
    $(id).setAttribute('aria-label', labels.join(', '));
  }
  function bar(label, data, color) { return { label: label, data: data, backgroundColor: color, borderRadius: 8 }; }
  function line(label, data, color) { return { label: label, data: data, borderColor: color, backgroundColor: color, borderWidth: 3, cubicInterpolationMode: 'monotone', pointRadius: 4, pointBorderColor: '#fff', pointBorderWidth: 2 }; }

  var CAT_ICON = { 'ผู้ป่วยใน': 'fa-bed-pulse', 'ผู้ป่วยนอก': 'fa-stethoscope', 'บริการเฉพาะและอื่นๆ': 'fa-hand-holding-medical', 'ข้าราชการ/ท้องถิ่น': 'fa-id-card' };

  /* ---------- ภาพรวม ---------- */
  function overview() {
    var rows = C.filterM(D, F);
    if (!rows.length) return empty();
    var m = metric(), t = C.sum(rows, C.addM), full = F.from === 1 && F.to === 12, ft = full ? C.sum(C.filterF(D, { years: F.years, units: F.units }), C.addF) : null;
    var byYear = C.group(rows, function (r) { return r[0]; }, C.addM), ys = Array.from(byYear.keys()).sort();
    var byUnit = C.group(rows, function (r) { return r[1]; }, C.addM), names = new Map(units2());
    var ranked = C.rank(byUnit, m), last = ys[ys.length - 1], cmp = C.yoy(D, F, last, m), topYear = C.rank(byYear, m)[0];
    var part = function (x, whole) { return m === 'rate' || !val(whole) ? null : val(x) / val(whole) * 100; };
    var note = function (x) { return claim() ? 'สัดส่วน ' + pct(part(x, t)) : m === 'rate' ? 'ออกแล้ว ' + short(x.paid) + ' จาก ' + short(x.calc) + ' บาท' : 'ร้อยละออก ' + pct(C.rate(x)); };
    var items = function (map, keys, f) {
      var max = m === 'rate' ? 100 : Math.max.apply(null, keys.map(function (k) { return val(map.get(k)) || 0; }).concat([0]));
      var best = C.rank(map, m)[0];
      return keys.map(function (k) { var x = map.get(k), v = parts(val(x), m); return Object.assign({ value: v[0], unit: v[1], note: note(x), bar: max ? (val(x) || 0) / max * 100 : 0, top: keys.length > 1 && k === best && val(x) > 0 }, f(k, x)); });
    };
    var cat = full ? C.group(C.filterF(D, { years: F.years, units: F.units }), function (r) { return C.catOf(D, r[4]); }, C.addF) : null, cats = cat ? C.rank(cat, m) : [];
    var byRate = C.rank(byUnit, 'rate'), low = byRate[byRate.length - 1], n = cmp.months;
    var pair = parts(cmp.pct == null ? null : Math.abs(cmp.pct), 'rate');
    var monthCount = C.uniq(rows.map(function (r) { return r[0] + '|' + r[3]; })).length;
    var timesBox = fact('จำนวนครั้งบริการ', ft ? ft.times : null, 'times', full ? 'จากข้อมูลกองทุนย่อย' : 'ข้อมูลครั้งไม่แยกรายเดือน', 'fa-hospital-user', 2);
    var yoyBox = { label: 'ปีงบ ' + last + ' เทียบ ' + (last - 1), value: cmp.pct == null ? 'N/A' : (cmp.pct > 0 ? '▲ ' : cmp.pct < 0 ? '▼ ' : '') + pair[0], unit: cmp.pct == null ? '' : m === 'rate' ? 'จุดร้อยละ' : '%', icon: 'fa-scale-balanced', color: 3,
          note: cmp.pct == null ? 'ไม่มีข้อมูลปีก่อนให้เทียบ' : SHORT[m] + ' ' + n + ' เดือนเดียวกัน: ' + fmtShort(val(cmp.cur)) + ' จาก ' + fmtShort(val(cmp.prev)) };
    var lead = cats.length ? cats[0] : null, leadPct = lead ? part(cat.get(lead), ft) : null;
    view.innerHTML = Info.poster(Object.assign(headOf(GROUPS[group].title, GROUPS[group].em), {
      boxes: claim() ? [
        fact('ยอดคำนวณ', t.calc, 'calc', baht(t.calc) + ' บาท', 'fa-sack-dollar', 0),
        fact('เฉลี่ยต่อเดือน', t.calc / monthCount, 'calc', monthCount + ' เดือนที่มีข้อมูล', 'fa-calendar-days', 5),
        perTimeBox(ft, ft ? 'ยอดคำนวณ ÷ จำนวนครั้ง' : 'ข้อมูลครั้งไม่แยกรายเดือน'),
        timesBox, yoyBox
      ] : [
        fact('ออก Statement แล้ว', t.paid, 'paid', baht(t.paid) + ' บาท', 'fa-circle-check', 0, [C.rate(t), pct(C.rate(t))]),
        fact('ไม่ออก Statement', t.pending, 'pending', baht(t.pending) + ' บาท · ' + OTHER_PAY, 'fa-right-left', 1),
        fact('ยอดคำนวณ', t.calc, 'calc', baht(t.calc) + ' บาท', 'fa-calculator', 4),
        timesBox, yoyBox
      ],
      coins: claim() ? (leadPct == null ? null : { pct: leadPct, before: 'จากยอดคำนวณทุก 100 บาท', text: 'มาจาก' + lead + ' ' + num(leadPct, 1) + ' บาท' })
        : C.rate(t) == null ? null : { pct: C.rate(t), before: 'จากยอดคำนวณทุก 100 บาท', text: 'ออก Statement แล้ว ' + num(C.rate(t), 1) + ' บาท' },
      years: { title: 'รายปีงบประมาณ: ' + METRICS[m], items: items(byYear, ys, function (y, x) { var have = C.monthsOf(D, y); return { label: 'ปีงบ ' + y, icon: 'fa-calendar-check', color: yearIndex(y), note: note(x) + (have < 12 ? ' · มีข้อมูล ' + have + ' เดือน' : '') }; }) },
      units: { title: 'รายโรงพยาบาล: ' + METRICS[m], items: items(byUnit, ranked, function (u) { return { label: names.get(u), icon: 'fa-hospital', color: unitIndex(u) }; }) },
      cats: !cats.length ? null : { title: 'หมวดกองทุน: ' + METRICS[m], items: cats.map(function (c) {
        var x = cat.get(c), v = parts(val(x), m), s = m === 'rate' ? val(x) : part(x, ft);
        return { label: c, icon: CAT_ICON[c] || 'fa-layer-group', color: catIndex(c), value: v[0], unit: v[1], ring: s, ringText: pct(s), note: claim() ? num(x.times) + ' ครั้ง · เฉลี่ย ' + num(perTime(x)) + ' บาท/ครั้ง' : m === 'rate' ? note(x) : 'สัดส่วนของทั้งหมด · ' + note(x) };
      }) },
      points: [
        claim() ? 'ยอดคำนวณรวม ' + money1(t.calc) + ' เฉลี่ยเดือนละ ' + money1(t.calc / monthCount) : 'ออก Statement แล้ว ' + money1(t.paid) + ' (' + pct(C.rate(t)) + ') ไม่ออก Statement ' + money1(t.pending) + ' ' + OTHER_PAY,
        ys.length > 1 && topYear && 'ปีงบ ' + topYear + ' ' + SHORT[m] + 'สูงสุด ' + say(val(byYear.get(topYear))),
        ranked.length > 1 && names.get(ranked[0]) + ' ' + SHORT[m] + 'สูงสุด ' + say(val(byUnit.get(ranked[0]))) + (part(byUnit.get(ranked[0]), t) == null ? '' : ' คิดเป็น ' + pct(part(byUnit.get(ranked[0]), t))),
        claim() ? lead && 'หมวด' + lead + 'สูงสุด ' + money1(cat.get(lead).calc) + ' คิดเป็น ' + pct(leadPct) : byRate.length > 1 && 'ร้อยละออกสูงสุด ' + names.get(byRate[0]) + ' ' + pct(C.rate(byUnit.get(byRate[0]))) + ' ต่ำสุด ' + names.get(low) + ' ' + pct(C.rate(byUnit.get(low)))
      ].filter(Boolean),
      foot: $('foot').textContent
    })) + '<div class="main-grid">' +
      card('col-6 c-blue', 'รายปีงบประมาณ: ' + METRICS[m], scopeText(), canvas('c1') + analysis([
        'รวม ' + say(val(t)) + (claim() ? '' : m === 'calc' ? ' ออก Statement แล้ว ' + pct(C.rate(t)) : m === 'paid' ? ' คิดเป็น ' + pct(C.rate(t)) + ' ของยอดคำนวณ' : m === 'pending' && t.calc ? ' คิดเป็น ' + pct(t.pending / t.calc * 100) + ' ของยอดคำนวณ' : ''),
        ys.length > 1 && 'สูงสุดปีงบ ' + topYear + ' (' + say(val(byYear.get(topYear))) + ')',
        cmp.pct != null && 'ปีงบ ' + last + ' เทียบ ' + (last - 1) + ' ช่วงเดือนเดียวกัน (' + cmp.months + ' เดือน): ' + fmtDelta(cmp.pct)
      ]) + table('รายปี', [{ h: 'ปีงบประมาณ' }].concat(moneyCols()), ys.map(function (y) { return [y].concat(money(byYear.get(y), t)); }), ['รวม'].concat(money(t, t)))) +
      card('col-6 c-green', 'รายโรงพยาบาล: ' + METRICS[m], scopeText(), canvas('c2') + analysis([
        ranked.length > 1 && esc(names.get(ranked[0])) + ' สูงสุด ' + say(val(byUnit.get(ranked[0]))) + (m === 'rate' ? '' : ' คิดเป็น ' + pct(val(t) ? val(byUnit.get(ranked[0])) / val(t) * 100 : null) + ' ของยอดรวม'),
        ranked.length > 1 && esc(names.get(ranked[ranked.length - 1])) + ' ต่ำสุด ' + say(val(byUnit.get(ranked[ranked.length - 1])))
      ]) + table('หน่วยบริการ', [{ h: 'หน่วยบริการ' }].concat(moneyCols()), ranked.map(function (u) { return [names.get(u)].concat(money(byUnit.get(u), t)); }))) +
      '</div>';
    /* แท็บ Statement เลือกยอดคำนวณ = เห็นทั้งส่วนที่ออกและไม่ออกซ้อนกัน */
    var stacked = m === 'calc' && !claim();
    var sets = function (map, keys, colors) {
      return stacked ? [bar('ออกแล้ว', keys.map(function (k) { return map.get(k).paid; }), '#2563EB'), bar('ไม่ออก', keys.map(function (k) { return map.get(k).pending; }), '#F97316')]
        : [bar(SHORT[m], keys.map(function (k) { return val(map.get(k)); }), colors)];
    };
    var totals = stacked ? function (v, c) { return short(c.chart.data.datasets[0].data[c.dataIndex] + v); } : null;
    var onlyTop = function (cfg) { if (totals) cfg.options.plugins.datalabels.display = function (c) { return c.datasetIndex === 1; }; };
    chart('c1', 'bar', ys.map(String), sets(byYear, ys, ys.map(yearColor)), { stacked: stacked, labelText: totals, tweak: onlyTop });
    chart('c2', 'bar', ranked.map(function (u) { return names.get(u); }), sets(byUnit, ranked, ranked.map(unitColor)), { stacked: stacked, horizontal: true, labelText: totals, tweak: onlyTop });
  }

  /* ---------- แนวโน้ม ---------- */
  function trend() {
    var rows = C.filterM(D, F);
    if (!rows.length) return empty();
    var m = metric(), ys = C.uniq(rows.map(function (r) { return r[0]; })).sort();
    var g = C.group(rows, function (r) { return r[0] + '|' + r[3]; }, C.addM), months = C.MONTHS.slice(F.from - 1, F.to);
    var timeline = [];
    ys.forEach(function (y) { months.forEach(function (name, i) { var k = F.from + i; if (g.has(y + '|' + k)) timeline.push([y, k, name + ' ' + String(k <= 3 ? y - 1 : y).slice(-2), g.get(y + '|' + k)]); }); });
    var sorted = timeline.filter(function (x) { return val(x[3]) != null; }).sort(function (a, b) { return val(b[3]) - val(a[3]); });
    var show = function (x) { return x[2] + ' (' + say(val(x[3])) + ')'; };
    var p = C.pivot(rows, function (r) { return r[1]; }, function (r) { return r[0]; }, C.addM), units = inUnits();
    var total = C.sum(rows, C.addM), lastYear = ys[ys.length - 1], yo = C.yoy(D, F, lastYear, m), end = sorted.length - 1;
    view.innerHTML = hero('แนวโน้มการชดเชย', METRICS[m], [
      fact('เดือนที่สูงสุด', sorted.length ? val(sorted[0][3]) : null, m, sorted.length ? sorted[0][2] : 'N/A', 'fa-arrow-trend-up', 2),
      fact('เดือนที่ต่ำสุด', sorted.length ? val(sorted[end][3]) : null, m, sorted.length ? sorted[end][2] : 'N/A', 'fa-arrow-trend-down', 1),
      m === 'rate' ? fact('ร้อยละออกรวม', val(total), m, timeline.length + ' เดือนที่มีข้อมูล', 'fa-percent', 0) : fact('เฉลี่ยต่อเดือน', val(total) / timeline.length, m, timeline.length + ' เดือนที่มีข้อมูล', 'fa-calendar-days', 0),
      { label: 'ปีงบ ' + lastYear + ' เทียบ ' + (lastYear - 1), value: yo.pct == null ? 'N/A' : fmtDelta(yo.pct), unit: '', note: yo.pct == null ? 'ไม่มีข้อมูลปีก่อนให้เทียบ' : yo.months + ' เดือนเดียวกัน', icon: 'fa-scale-balanced', color: 3 }
    ]) + '<div class="main-grid">' +
      card('col-12 c-purple', 'แนวโน้มต่อเนื่องรายเดือน: ' + METRICS[m], scopeText(), canvas('c1', true) + analysis([
        sorted.length && 'สูงสุด: ' + show(sorted[0]), sorted.length > 1 && 'ต่ำสุด: ' + show(sorted[sorted.length - 1])
      ])) +
      card('col-12 c-blue', 'เทียบเดือนเดียวกันข้ามปีงบประมาณ: ' + METRICS[m], scopeText(), canvas('c2', true) +
        analysis(ys.filter(function (y) { return C.years(D).indexOf(y - 1) >= 0; }).map(function (y) {
          var c = C.yoy(D, F, y, m);
          return c.pct == null ? null : 'ปีงบ ' + y + ' เทียบ ' + (y - 1) + ' (' + c.months + ' เดือนเดียวกัน): ' + fmtDelta(c.pct);
        })) + table('แนวโน้มรายเดือน', [{ h: 'ปีงบประมาณ' }, { h: 'เดือน' }].concat(moneyCols()), timeline.map(function (x) { return [x[0], x[2]].concat(money(x[3], total)); }))) +
      card('col-12 c-green', 'แนวโน้มรายปีแยกโรงพยาบาล: ' + METRICS[m], scopeText(), canvas('c3', true) +
        table('รายปีแยกโรงพยาบาล', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; })),
          units.map(function (u) { return [u[1]].concat(ys.map(function (y) { return val(p.cell(u[0], y)); })); }))) +
      '</div>';
    var one = line(METRICS[m], timeline.map(function (x) { return val(x[3]); }), '#8B5CF6'), log = isLog();
    one.fill = true; one.backgroundColor = '#8B5CF633';
    chart('c1', 'line', timeline.map(function (x) { return x[2]; }), [one], { log: log, labels: false });
    chart('c2', 'line', months, ys.map(function (y) { return line('ปีงบ ' + y, months.map(function (_, i) { return val(g.get(y + '|' + (F.from + i))); }), yearColor(y)); }), { log: log, labels: false });
    chart('c3', 'line', ys.map(String), units.map(function (u) { return line(u[1], ys.map(function (y) { return val(p.cell(u[0], y)); }), unitColor(u[0])); }), { log: log, labels: false });
  }

  /* ---------- เปรียบเทียบหน่วยบริการ ---------- */
  function compare() {
    var rows = C.filterM(D, F);
    if (!rows.length) return empty();
    var m = metric(), ys = C.uniq(rows.map(function (r) { return r[0]; })).sort(), names = new Map(units2());
    var p = C.pivot(rows, function (r) { return r[1]; }, function (r) { return r[0]; }, C.addM);
    var byRate = C.rank(p.a, 'rate'), ranked = C.rank(p.a, m);
    var all = C.sum(rows, C.addM), pair = fullYears(ys).slice(-2), byYear = C.group(rows, function (r) { return r[0]; }, C.addM);
    var grow = pair.length < 2 ? [] : ranked.map(function (u) { return [u, C.delta(val(p.cell(u, pair[1])), val(p.cell(u, pair[0])), m)]; }).filter(function (g) { return g[1] != null; }).sort(function (a, b) { return b[1] - a[1]; });
    /* claim จัดอันดับด้วยส่วนแบ่งยอดคำนวณ · statement ใช้ร้อยละออก */
    var share = function (t, whole) { return t && whole && whole.calc ? t.calc / whole.calc * 100 : null; };
    var score = function (t) { return claim() ? share(t, all) : C.rate(t); };
    var box = function (label, list, i, k, icon, color) { var u = list[i]; return fact(label, u ? C.value(p.a.get(u), k) : null, k, u ? names.get(u) : 'N/A', icon, color); };
    view.innerHTML = hero('เปรียบเทียบโรงพยาบาล', METRICS[m], [
      box(SHORT[m] + ' สูงสุด', ranked, 0, m, 'fa-trophy', 0), box(SHORT[m] + ' ต่ำสุด', ranked, ranked.length - 1, m, 'fa-arrow-down-wide-short', 4)
    ].concat(claim() ? [
      fact('เฉลี่ยต่อโรงพยาบาล', val(all) / ranked.length, m, ranked.length + ' โรงพยาบาล', 'fa-hospital', 2),
      { label: grow.length && grow[0][1] < 0 ? 'ลดน้อยที่สุด' : 'เพิ่มมากที่สุด', value: grow.length ? change(grow[0][1]) : 'N/A', unit: '', note: grow.length ? names.get(grow[0][0]) + ' · ปี ' + pair[1] + ' เทียบ ' + pair[0] : 'ต้องมีข้อมูลครบ 12 เดือน 2 ปี', icon: grow.length && grow[0][1] < 0 ? 'fa-arrow-trend-down' : 'fa-arrow-trend-up', color: 1 }
    ] : [
      box('ร้อยละออกสูงสุด', byRate, 0, 'rate', 'fa-circle-check', 2), box('ร้อยละออกต่ำสุด', byRate, byRate.length - 1, 'rate', 'fa-hourglass-half', 1)
    ])) + '<div class="main-grid">' +
      card('col-12 c-blue', 'รายโรงพยาบาล แยกปีงบประมาณ: ' + METRICS[m], scopeText(), canvas('c1', true) + analysis([
        ranked.length > 1 && esc(names.get(ranked[0])) + ' สูงสุด ' + say(val(p.a.get(ranked[0]))) + ' · ' + esc(names.get(ranked[ranked.length - 1])) + ' ต่ำสุด ' + say(val(p.a.get(ranked[ranked.length - 1])))
      ]) + table('เปรียบเทียบหน่วยบริการ', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; }), [{ h: 'รวม', num: 1, f: fmtFull }]),
        ranked.map(function (u) { return [names.get(u)].concat(ys.map(function (y) { return val(p.cell(u, y)); }), [val(p.a.get(u))]); }))) +
      card('col-12 c-orange', claim() ? 'อันดับส่วนแบ่งยอดคำนวณ' : 'อันดับร้อยละการออก Statement', scopeText(), '<ol class="rank">' + (claim() ? ranked : byRate).map(function (u, i) {
        var t = p.a.get(u), r = score(t);
        return '<li><span class="no">' + (i + 1) + '</span><span class="who"><b>' + esc(names.get(u)) + '</b><small>' + (claim() ? 'ยอดคำนวณ ' + money1(t.calc) : 'ออกแล้ว ' + short(t.paid) + ' · ไม่ออก ' + short(t.pending) + ' บาท') + '</small></span><span class="track"><span class="fill" style="width:' + Math.min(100, r || 0) + '%;background:' + unitColor(u) + '"></span></span><span class="pc">' + pct(r) + '</span></li>';
      }).join('') + '</ol>') +
      card('col-12 c-green', claim() ? 'ส่วนแบ่งยอดคำนวณรายปี (รวมทุกโรงพยาบาลที่เลือก = 100%)' : 'ร้อยละออก Statement รายปี', scopeText(), canvas('c2', true)) + '</div>';
    var sets = function (get) { return ys.map(function (y) { return bar('ปีงบ ' + y, ranked.map(function (u) { return get(p.cell(u, y)); }), yearColor(y)); }); };
    var labels = ranked.map(function (u) { return names.get(u); });
    chart('c1', 'bar', labels, sets(val), { labels: false, log: isLog() });
    if (claim()) chart('c2', 'bar', ys.map(String), ranked.map(function (u) { return Object.assign(bar(names.get(u), ys.map(function (y) { return share(p.cell(u, y), byYear.get(y)); }), unitColor(u)), { borderRadius: 0 }); }),
      { stacked: true, max: 100, fmt: pct, full: pct, tweak: function (cfg) { Object.assign(cfg.options.plugins.datalabels, { anchor: 'center', align: 'center', color: '#fff', display: function (c) { return c.dataset.data[c.dataIndex] >= 7; } }); } });
    else chart('c2', 'bar', labels, sets(C.rate), { fmt: pct, full: pct, labels: false });
  }

  /* ---------- กองทุนย่อย ---------- */
  function fundRows() { return C.filterF(D, isFund() ? F : { years: F.years, units: F.units }); }
  /* ปีที่ข้อมูลครบ 12 เดือนเท่านั้นที่เทียบยอดทั้งปีได้ */
  function fullYears(ys) { return ys.filter(function (y) { return C.monthsOf(D, y) === 12; }); }
  function doughnut(id, map, keys, color) {
    var sum = 0; map.forEach(function (t) { sum += val(t) || 0; });
    var data = keys.map(function (k) { return val(map.get(k)); }), rest = sum - data.reduce(function (a, b) { return a + b; }, 0);
    if (keys.length < map.size && rest > 0) { keys = keys.concat([OTHER]); data.push(rest); }
    var share = function (v) { return sum ? v / sum * 100 : null; };
    chart(id, 'doughnut', keys, [{ data: data, backgroundColor: keys.map(function (k, i) { return k === OTHER ? '#94A3B8' : color ? color(i) : COLORS[i % COLORS.length]; }), borderColor: '#fff', borderWidth: 2 }], {
      cut: 44, labelText: function (v) { return share(v) >= 4 ? pct(share(v)) : ''; }, tip: function (c) { return fmtFull(c.raw) + ' (' + pct(share(c.raw)) + ')'; }
    });
  }
  function fund() {
    var rows = fundRows();
    if (!rows.length) return empty();
    var m = metric(), ys = C.uniq(rows.map(function (r) { return r[0]; })).sort(), units = inUnits(), sub = scopeText();
    var nameOf = function (r) { return r[3]; }, cat = function (r) { return C.catOf(D, r[4]); }, year = function (r) { return r[0]; }, unit = function (r) { return r[1]; };
    var fy = C.pivot(rows, nameOf, year, C.addF), fu = C.pivot(rows, nameOf, unit, C.addF), cy = C.pivot(rows, cat, year, C.addF), uy = C.pivot(rows, unit, year, C.addF);
    var names = C.rank(fy.a, m), top = names.slice(0, 10), cats = C.rank(cy.a, m), lines = names.slice(0, 8);
    var total = C.sum(rows, C.addF), pair = fullYears(ys).slice(-2);
    var q = O.q.trim().toLowerCase(), codes = fundNames();
    var shown = Array.from(fy.a.keys()).sort(function (a, b) { return (val(fy.a.get(b)) || 0) - (val(fy.a.get(a)) || 0); })
      .filter(function (n) { return !q || (n + ' ' + Array.from(codes.get(n) || []).join(' ')).toLowerCase().indexOf(q) >= 0; });
    var share = function (n) { return m === 'rate' || !val(total) ? '' : ' คิดเป็น ' + pct(val(fy.a.get(n)) / val(total) * 100) + ' ของทั้งหมด'; };
    var detail = Array.from(C.group(rows, function (r) { return JSON.stringify([r[3], r[4]]); }, C.addF))
      .map(function (e) { var k = JSON.parse(e[0]); return [k[0], k[1], C.catOf(D, k[1]), e[1].times].concat(money(e[1], total)); })
      .filter(function (r) { return shown.indexOf(r[0]) >= 0; }).sort(function (a, b) { return b[4] - a[4]; });
    var wide = { h: 'กองทุนย่อย', wrap: 1 }, yearCols = ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; });
    view.innerHTML = hero('กองทุนย่อย', METRICS[m], [
      fact(METRICS[m], val(total), m, claim() ? 'เฉลี่ย ' + num(perTime(total)) + ' บาท/ครั้ง' : 'ร้อยละออก ' + pct(C.rate(total)), 'fa-sack-dollar', 0),
      fact('กองทุน' + SHORT[m] + 'สูงสุด', names.length ? val(fy.a.get(names[0])) : null, m, names[0] || 'N/A', 'fa-trophy', 1),
      fact('หมวด' + SHORT[m] + 'สูงสุด', cats.length ? val(cy.a.get(cats[0])) : null, m, cats[0] || 'N/A', 'fa-layer-group', 2),
      { label: 'กองทุนที่มีข้อมูล', value: num(fy.a.size), unit: 'กองทุน', note: num(total.times) + ' ครั้งบริการ', icon: 'fa-cubes', color: 4 }
    ]) + '<div class="main-grid">' +
      card('col-6 c-pink', '10 กองทุนแรก: ' + METRICS[m], sub, canvas('c1', 420) + analysis([
        names.length && esc(names[0]) + ' สูงสุด ' + say(val(fy.a.get(names[0]))) + share(names[0]),
        m !== 'rate' && names.length > 10 && val(total) && '10 กองทุนแรกรวมกันคิดเป็น ' + pct(top.reduce(function (a, n) { return a + val(fy.a.get(n)); }, 0) / val(total) * 100) + ' จาก ' + fy.a.size + ' กองทุน'
      ])) +
      card('col-6 c-orange', m === 'rate' ? 'ร้อยละออก Statement ตามหมวด' : 'สัดส่วนตามหมวดกองทุน: ' + METRICS[m], sub, canvas('c2', 420) + analysis([
        cats.length && esc(cats[0]) + ' สูงสุด ' + say(val(cy.a.get(cats[0]))) + (m === 'rate' || !val(total) ? '' : ' คิดเป็น ' + pct(val(cy.a.get(cats[0])) / val(total) * 100))
      ])) +
      card('col-12 c-purple', 'แนวโน้มรายปีของกองทุน: ' + METRICS[m], sub + (names.length > 8 ? ' · แสดง 8 กองทุนแรก เลือกกองทุนได้ที่ตัวกรอง' : ''), canvas('c3', 420)) +
      card('col-6 c-green', 'หมวดกองทุนเทียบรายปี: ' + METRICS[m], sub, canvas('c4', true)) +
      card('col-6 c-blue', 'โรงพยาบาลเทียบรายปี: ' + METRICS[m], sub, canvas('c5', true)) +
      '</div><div class="filterbar"><label>ค้นหาในตาราง <input type="search" id="oQ" placeholder="ชื่อหรือรหัสกองทุน" value="' + esc(O.q) + '"></label></div><div class="main-grid cont">' +
      card('col-12 c-green', 'กองทุน × ปี: ' + METRICS[m], sub + (pair.length === 2 ? ' · คอลัมน์ท้าย = ปี ' + pair[1] + ' เทียบปี ' + pair[0] : ''),
        table('กองทุนรายปี', [wide].concat(yearCols, pair.length === 2 ? [{ h: 'เปลี่ยนแปลง', num: 1, f: fmtDelta }] : []),
          shown.map(function (n) { return [n].concat(ys.map(function (y) { return val(fy.cell(n, y)); }), pair.length === 2 ? [C.delta(val(fy.cell(n, pair[1])), val(fy.cell(n, pair[0])), m)] : []); }))) +
      card('col-12 c-orange', 'กองทุน × โรงพยาบาล: ' + METRICS[m], sub,
        table('กองทุนรายโรงพยาบาล', [wide].concat(units.map(function (u) { return { h: u[1], num: 1, f: fmtFull, heat: 1 }; }), [{ h: 'รวม', num: 1, f: fmtFull }]),
          shown.map(function (n) { return [n].concat(units.map(function (u) { return val(fu.cell(n, u[0])); }), [val(fu.a.get(n))]); }))) +
      card('col-12 c-blue', 'รายละเอียดกองทุนย่อย', sub, table('กองทุนย่อย', [wide, { h: 'รหัส' }, { h: 'หมวด' }, { h: 'ครั้ง', num: 1, f: num }].concat(moneyCols()), detail)) + '</div>';
    chart('c1', 'bar', top, [bar(METRICS[m], top.map(function (n) { return val(fy.a.get(n)); }), top.map(function (_, i) { return COLORS[i]; }))], { horizontal: true, log: isLog() });
    if (m === 'rate') chart('c2', 'bar', cats, [bar(METRICS[m], cats.map(function (c) { return val(cy.a.get(c)); }), cats.map(catColor))], {});
    else doughnut('c2', cy.a, cats, function (i) { return catColor(cats[i]); });
    chart('c3', 'line', ys.map(String), lines.map(function (n, i) { return line(n, ys.map(function (y) { return val(fy.cell(n, y)); }), COLORS[i]); }), { labels: false, cut: 50, log: isLog() });
    chart('c4', 'bar', cats, ys.map(function (y) { return bar('ปี ' + y, cats.map(function (c) { return val(cy.cell(c, y)); }), yearColor(y)); }), { labels: false, log: isLog() });
    chart('c5', 'bar', units.map(function (u) { return u[1]; }), ys.map(function (y) { return bar('ปี ' + y, units.map(function (u) { return val(uy.cell(u[0], y)); }), yearColor(y)); }), { labels: false, log: isLog() });
    $('oQ').onchange = function () { O.q = this.value; render(); };
  }

  /* ---------- วิเคราะห์หลายมิติ: ผู้ใช้เลือกแกนหลัก แกนแยกสี และรูปแบบกราฟเอง ---------- */
  function options(list, value) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function multi() {
    var rows = fundRows();
    if (!rows.length) return empty();
    var m = metric(), names = new Map(units2()), sub = scopeText();
    var KEY = { fund: function (r) { return r[3]; }, cat: function (r) { return C.catOf(D, r[4]); }, unit: function (r) { return r[1]; }, year: function (r) { return r[0]; } };
    var text = function (dim, k) { return dim === 'unit' ? names.get(k) : dim === 'year' ? 'ปี ' + k : k; };
    if (O.s === O.x) O.s = O.x === 'year' ? 'unit' : 'year';
    var X = O.x, S = O.s, p = C.pivot(rows, KEY[X], S ? KEY[S] : function () { return ''; }, C.addF);
    /* ปีและโรงพยาบาลเรียงตามลำดับเดิม นอกนั้นเรียงตามค่ามากไปน้อย */
    var order = function (dim, map) { return dim === 'year' || dim === 'unit' ? Array.from(map.keys()).sort() : C.rank(map, m); };
    var allX = order(X, p.a), xs = allX.slice(0, O.top), allS = S ? order(S, p.b) : [''], ss = allS.slice(0, 10);
    var colorOf = function (k, i) { return S === 'year' ? yearColor(k) : S === 'unit' ? unitColor(k) : S === 'cat' ? catColor(k) : COLORS[i % COLORS.length]; };
    var xColor = function (k, i) { return X === 'year' ? yearColor(k) : X === 'unit' ? unitColor(k) : X === 'cat' ? catColor(k) : COLORS[i % COLORS.length]; };
    var style = m === 'rate' && (O.style === 'stack' || O.style === 'share') ? 'group' : O.style;
    if (!S && style === 'share') style = 'group';
    var ys = C.uniq(rows.map(KEY.year)).sort(), full = fullYears(ys);
    if (ys.indexOf(O.y1) < 0 || ys.indexOf(O.y2) < 0 || O.y1 === O.y2) { var pair = full.length > 1 ? full.slice(-2) : ys.slice(-2); O.y1 = pair[0]; O.y2 = pair[1] || pair[0]; }
    var cx = X === 'year' ? 'fund' : X, cp = C.pivot(rows, KEY[cx], KEY.year, C.addF);
    /* เทียบปีก่อน: ใช้ผลต่างจริง (บาท/ครั้ง/จุดร้อยละ) เรียงตามขนาด */
    var diff = O.y1 === O.y2 ? [] : Array.from(cp.a.keys()).map(function (k) {
      var a = val(cp.cell(k, O.y1)), b = val(cp.cell(k, O.y2));
      if (m !== 'rate') { a = a || 0; b = b || 0; }
      return [k, a, b, a == null || b == null ? null : b - a, C.delta(b, a, m)];
    }).filter(function (d) { return d[3]; }).sort(function (a, b) { return b[3] - a[3]; });
    var ups = diff.filter(function (d) { return d[3] > 0; }), downs = diff.filter(function (d) { return d[3] < 0; }).reverse();
    var bars = ups.slice(0, 10).concat(downs.slice(0, 10).reverse());
    var uneven = [O.y1, O.y2].filter(function (y) { return full.indexOf(y) < 0; });
    var pareto = m === 'rate' ? [] : C.rank(cp.a, m), sum = val(C.sum(rows, C.addF)), run = 0, cum = pareto.map(function (k) { return sum ? (run += val(cp.a.get(k))) / sum * 100 : null; });
    var n80 = cum.findIndex(function (v) { return v >= 80; }) + 1, px = pareto.slice(0, 20);
    var bub = C.rank(p.a, 'calc').filter(function (k) { return p.a.get(k).calc > 0 && (!claim() || p.a.get(k).times > 0); }).slice(0, 40);
    var dims = Object.keys(DIMS).map(function (k) { return [k, DIMS[k]]; });
    var title = METRICS[m] + ' ตาม' + DIMS[X] + (S ? ' แยก' + DIMS[S] : '');
    var diffUnit = m === 'rate' ? function (v) { return (v > 0 ? '+' : '') + num(v, 1) + ' จุด'; } : m === 'times' ? function (v) { return (v > 0 ? '+' : '') + num(v); } : function (v) { return (v > 0 ? '+' : '') + baht(v); };
    var all = C.sum(rows, C.addF);
    view.innerHTML = hero('วิเคราะห์หลายมิติ', METRICS[m], claim() ? [
      fact('ยอดคำนวณ', all.calc, 'calc', baht(all.calc) + ' บาท', 'fa-sack-dollar', 0),
      fact('จำนวนครั้งบริการ', all.times, 'times', 'ตามตัวกรองที่เลือก', 'fa-hospital-user', 2),
      perTimeBox(all, 'ยอดคำนวณ ÷ จำนวนครั้ง'),
      { label: 'ขอบเขตที่เลือก', value: num(C.uniq(rows.map(KEY.fund)).length), unit: 'กองทุน', note: C.uniq(rows.map(KEY.unit)).length + ' โรงพยาบาล · ' + ys.length + ' ปี', icon: 'fa-cubes', color: 1 }
    ] : [
      fact('ออก Statement แล้ว', all.paid, 'paid', baht(all.paid) + ' บาท', 'fa-circle-check', 0, [C.rate(all), pct(C.rate(all))]),
      fact('ไม่ออก Statement', all.pending, 'pending', baht(all.pending) + ' บาท · ' + OTHER_PAY, 'fa-right-left', 1),
      fact('ยอดคำนวณ', all.calc, 'calc', baht(all.calc) + ' บาท', 'fa-calculator', 4),
      fact('จำนวนครั้งบริการ', all.times, 'times', C.uniq(rows.map(KEY.fund)).length + ' กองทุน · ' + C.uniq(rows.map(KEY.unit)).length + ' โรงพยาบาล · ' + ys.length + ' ปี', 'fa-hospital-user', 2)
    ]) + '<div class="filterbar"><label>แกนหลัก <select id="oX">' + options(dims, X) + '</select></label>' +
      '<label>แยกสีตาม <select id="oS">' + options([['', 'ไม่แยก']].concat(dims.filter(function (d) { return d[0] !== X; })), S) + '</select></label>' +
      '<label>รูปแบบกราฟ <select id="oStyle">' + options(Object.keys(STYLES).map(function (k) { return [k, STYLES[k]]; }), style) + '</select></label>' +
      '<label>จำนวนที่แสดง <select id="oTop">' + options([5, 10, 15, 20, 30].map(function (n) { return [n, n + ' อันดับแรก']; }), O.top) + '</select></label></div><div class="main-grid">' +
      card('col-12 c-blue', title, sub + (allX.length > xs.length ? ' · กราฟแสดง ' + xs.length + ' จาก ' + allX.length + ' รายการ ตารางแสดงครบ' : ''),
        canvas('c1', style === 'line' || style === 'radar' ? 460 : Math.max(380, 90 + xs.length * (style === 'group' ? Math.max(30, 11 * ss.length) : 30))) + analysis([
          C.rank(p.a, m).length > 0 && esc(text(X, C.rank(p.a, m)[0])) + ' สูงสุด ' + say(val(p.a.get(C.rank(p.a, m)[0]))),
          allS.length > ss.length && 'กราฟแยกสีเฉพาะ 10 ' + DIMS[S] + 'แรก' + (m === 'rate' ? '' : ' ที่เหลือรวมเป็น “' + OTHER + '”')
        ]) + table('ตารางไขว้', [{ h: DIMS[X], wrap: 1 }].concat(S ? allS.slice(0, 30).map(function (k) { return { h: text(S, k), num: 1, f: fmtFull, heat: 1 }; }) : [], [{ h: S ? 'รวม' : METRICS[m], num: 1, f: fmtFull }]),
          Array.from(p.a.keys()).sort(function (a, b) { return X === 'year' || X === 'unit' ? (a < b ? -1 : 1) : (val(p.a.get(b)) || 0) - (val(p.a.get(a)) || 0); })
            .map(function (k) { return [text(X, k)].concat(S ? allS.slice(0, 30).map(function (s) { return val(p.cell(k, s)); }) : [], [val(p.a.get(k))]); }))) +
      (m === 'rate' ? '' : card('col-6 c-orange', 'สัดส่วนตาม' + DIMS[X] + ': ' + METRICS[m], sub, canvas('c2', 420))) +
      card((m === 'rate' ? 'col-12' : 'col-6') + ' c-purple', claim() ? 'จำนวนครั้ง × เฉลี่ยต่อครั้ง × ยอดคำนวณ' : 'ยอดคำนวณ × ร้อยละออก × จำนวนครั้ง', sub + (claim() ? ' · ขนาดวงกลม = ยอดคำนวณ · ทั้งสองแกนเป็นลอการิทึม' : ' · ขนาดวงกลม = จำนวนครั้ง · แกนนอนเป็นลอการิทึม'), canvas('c3', 420)) +
      '</div>' + (ys.length < 2 ? '' : '<div class="filterbar"><label>เทียบปี <select id="oY2">' + options(ys.map(function (y) { return [y, y]; }), O.y2) + '</select></label><label>กับปี <select id="oY1">' + options(ys.map(function (y) { return [y, y]; }), O.y1) + '</select></label></div>') + '<div class="main-grid cont">' +
      (diff.length ? card('col-12 c-green', DIMS[cx] + 'ที่เพิ่มและลดมากที่สุด: ' + METRICS[m], 'ปี ' + O.y2 + ' เทียบปี ' + O.y1 + ' · ' + unitText() + fundText(), canvas('c4', 90 + bars.length * 27) + analysis([
        uneven.length && 'ปีงบ ' + uneven.join(', ') + ' มีข้อมูลไม่ครบ 12 เดือน ส่วนต่างจึงเทียบกันโดยตรงไม่ได้',
        ups.length && 'เพิ่มมากที่สุด: ' + esc(text(cx, ups[0][0])) + ' ' + diffUnit(ups[0][3]), downs.length && 'ลดมากที่สุด: ' + esc(text(cx, downs[0][0])) + ' ' + diffUnit(downs[0][3])
      ]) + table('เปลี่ยนแปลงรายปี', [{ h: DIMS[cx], wrap: 1 }, { h: 'ปี ' + O.y1, num: 1, f: fmtFull }, { h: 'ปี ' + O.y2, num: 1, f: fmtFull }, { h: 'ส่วนต่าง', num: 1, f: diffUnit }].concat(m === 'rate' ? [] : [{ h: 'เปลี่ยนแปลง', num: 1, f: change }]),
        diff.map(function (d) { return [text(cx, d[0]), d[1], d[2], d[3]].concat(m === 'rate' ? [] : [d[4]]); }))) : '') +
      (px.length > 1 && sum ? card('col-12 c-pink', 'การกระจุกตัว (Pareto) ตาม' + DIMS[cx] + ': ' + METRICS[m], sub + (pareto.length > px.length ? ' · แสดง ' + px.length + ' อันดับแรก' : ''), canvas('c5', 440) + analysis([
        n80 > 0 && n80 + ' จาก ' + pareto.length + ' ' + DIMS[cx] + ' แรก รวมกันเกินร้อยละ 80 ของทั้งหมด'
      ]) + table('Pareto', [{ h: 'อันดับ', num: 1 }, { h: DIMS[cx], wrap: 1 }, { h: METRICS[m], num: 1, f: fmtFull }, { h: 'สัดส่วน', num: 1, f: pct }, { h: 'สะสม', num: 1, f: pct }],
        pareto.map(function (k, i) { var v = val(cp.a.get(k)); return [i + 1, text(cx, k), v, v / sum * 100, cum[i]]; }))) : '') + '</div>';

    /* กราฟหลัก */
    var series = ss.map(function (s, i) { return { label: S ? text(S, s) : METRICS[m], color: S ? colorOf(s, i) : '#2563EB', data: xs.map(function (x) { return val(p.cell(x, s)); }) }; });
    if (allS.length > ss.length && m !== 'rate') series.push({ label: OTHER, color: '#94A3B8', data: xs.map(function (x, i) { return (val(p.a.get(x)) || 0) - series.reduce(function (a, d) { return a + (d.data[i] || 0); }, 0); }) });
    if (style === 'share') { var sums = xs.map(function (_, i) { return series.reduce(function (a, d) { return a + (d.data[i] || 0); }, 0); }); series.forEach(function (d) { d.raw = d.data; d.data = d.data.map(function (v, i) { return sums[i] ? (v || 0) / sums[i] * 100 : null; }); }); }
    var labels = xs.map(function (x) { return text(X, x); }), lineLike = style === 'line' || style === 'radar';
    chart('c1', style === 'radar' ? 'radar' : style === 'line' ? 'line' : 'bar', labels, series.map(function (d) {
      if (!lineLike) return Object.assign(bar(d.label, d.data, d.color), style === 'group' ? {} : { borderRadius: 0 });
      var l = line(d.label, d.data, d.color); if (style === 'radar') l.backgroundColor = d.color + '22'; return l;
    }), Object.assign({ horizontal: !lineLike, stacked: style === 'stack' || style === 'share', log: isLog() && (style === 'group' || style === 'line'), labels: style === 'group' && series.length <= 5 }, style === 'share' ? { fmt: function (v) { return num(v, 0) + '%'; }, max: 100, tip: function (c) { return series[c.datasetIndex].label + ': ' + pct(c.raw) + ' (' + fmtFull(series[c.datasetIndex].raw[c.dataIndex]) + ')'; } } : {}));
    if (m !== 'rate') { var best = C.rank(p.a, m).slice(0, 8), byText = new Map(Array.from(p.a).map(function (e) { return [text(X, e[0]), e[1]]; })); doughnut('c2', byText, best.map(function (k) { return text(X, k); }), function (i) { return xColor(best[i], i); }); }
    var size = claim() ? 'calc' : 'times', most = Math.max.apply(null, bub.map(function (k) { return p.a.get(k)[size]; }).concat([1]));
    chart('c3', 'bubble', [], bub.map(function (k, i) { var t = p.a.get(k); return { label: text(X, k), clip: false, data: [{ x: claim() ? t.times : t.calc, y: claim() ? perTime(t) : C.rate(t), r: 5 + Math.sqrt(t[size] / most) * 24 }], backgroundColor: xColor(k, i) + 'AA', borderColor: xColor(k, i) }; }), {
      labels: false, tip: function (c) { var t = p.a.get(bub[c.datasetIndex]); return [text(X, bub[c.datasetIndex]), 'ยอดคำนวณ ' + baht(t.calc), claim() ? 'เฉลี่ยต่อครั้ง ' + baht(perTime(t)) : 'ร้อยละออก ' + pct(C.rate(t)), 'จำนวนครั้ง ' + num(t.times)]; },
      tweak: function (cfg) {
        cfg.options.scales = { x: { type: 'logarithmic', title: { display: true, text: 'ยอดคำนวณ (บาท)' }, ticks: { callback: function (v) { return Math.log10(v) % 1 === 0 ? short(v) : ''; } } }, y: { min: 0, max: 105, title: { display: true, text: 'ร้อยละออก Statement' }, ticks: { callback: function (v) { return v > 100 ? '' : v + '%'; } } } };
        if (claim()) {
          var tick = function (v) { return Math.log10(v) % 1 === 0 ? short(v) : ''; };
          cfg.options.scales = { x: { type: 'logarithmic', title: { display: true, text: 'จำนวนครั้ง' }, ticks: { callback: tick } }, y: { type: 'logarithmic', title: { display: true, text: 'ยอดคำนวณเฉลี่ยต่อครั้ง (บาท)' }, ticks: { callback: tick } } };
        }
        cfg.options.plugins.legend.display = bub.length <= 12; cfg.options.plugins.tooltip.callbacks.title = function () { return ''; };
      }
    });
    if (diff.length) chart('c4', 'bar', bars.map(function (d) { return text(cx, d[0]); }), [bar('ส่วนต่าง', bars.map(function (d) { return d[3]; }), bars.map(function (d) { return d[3] > 0 ? '#10B981' : '#EF4444'; }))], {
      horizontal: true, full: diffUnit, tweak: function (cfg) { cfg.options.layout.padding.left = 8; cfg.options.plugins.datalabels.align = function (c) { return c.dataset.data[c.dataIndex] < 0 ? 'left' : 'right'; }; cfg.options.plugins.datalabels.anchor = function (c) { return c.dataset.data[c.dataIndex] < 0 ? 'start' : 'end'; }; cfg.options.scales.x.grace = '12%'; }
    });
    if (px.length > 1 && sum) chart('c5', 'bar', px.map(function (k) { return text(cx, k); }), [
      Object.assign(line('ร้อยละสะสม', cum.slice(0, 20), '#F97316'), { type: 'line', yAxisID: 'y2', order: 0 }), Object.assign(bar(METRICS[m], px.map(function (k) { return val(cp.a.get(k)); }), '#2563EB'), { order: 1 })
    ], { labels: false, cut: 26, tip: function (c) { return c.dataset.label + ': ' + (c.datasetIndex ? fmtFull(c.raw) : pct(c.raw)); }, tweak: function (cfg) { cfg.options.scales.y2 = { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { callback: function (v) { return v + '%'; } } }; } });

    [['oX', 'x'], ['oS', 's'], ['oStyle', 'style'], ['oTop', 'top'], ['oY1', 'y1'], ['oY2', 'y2']].forEach(function (b) {
      if ($(b[0])) $(b[0]).onchange = function () { O[b[1]] = b[1] === 'top' || b[1][0] === 'y' ? Number(this.value) : this.value; render(); };
    });
  }

  /* ---------- ตรวจสอบและส่งออก ---------- */
  function quality() {
    var rec = C.reconcile(D).filter(function (r) { return inYears().indexOf(r.year) >= 0 && (!F.units.length || F.units.indexOf(r.code) >= 0); });
    var months = C.group(D.monthly, function (r) { return r[0]; }, C.addM), ys = C.years(D);
    var have = function (y) { return C.monthsOf(D, y); };
    var jumps = ys.slice(1).map(function (y) {
      if (have(y) < 12 || have(y - 1) < 12) return null;
      var p = (months.get(y).calc - months.get(y - 1).calc) / months.get(y - 1).calc * 100;
      return Math.abs(p) >= 50 ? 'ยอดคำนวณรวมปีงบ ' + y + ' ต่างจากปี ' + (y - 1) + ' ' + change(p) + ' ควรตรวจสอบกับรายงานต้นทาง' : null;
    });
    var bad = rec.filter(function (r) { return !r.ok; }).length;
    var end = ys[ys.length - 1];
    view.innerHTML = hero('ตรวจสอบคุณภาพข้อมูล', 'รายเดือนเทียบกองทุนย่อย', [
      { label: 'ยอดตรงกัน', value: num(rec.length - bad), unit: 'รายการ', note: 'จาก ' + rec.length + ' รายการ (ปี × โรงพยาบาล)', icon: 'fa-circle-check', color: 2, ring: rec.length ? [(rec.length - bad) / rec.length * 100, pct((rec.length - bad) / rec.length * 100)] : null },
      { label: 'ยอดไม่ตรงกัน', value: num(bad), unit: 'รายการ', note: 'ส่วนต่างเกิน 1 บาท', icon: 'fa-triangle-exclamation', color: 1 },
      { label: 'ปีงบ ' + end, value: have(end) + '/12', unit: 'เดือน', note: 'เดือนที่มีข้อมูลในปีล่าสุด', icon: 'fa-calendar-days', color: 0 },
      { label: 'แถวข้อมูล', value: num(D.monthly.length + D.funds.length), unit: 'แถว', note: 'รายเดือน ' + num(D.monthly.length) + ' · กองทุนย่อย ' + num(D.funds.length), icon: 'fa-database', color: 4 }
    ]) + '<div class="main-grid">' +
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
  function save(wb, name) { XLSX.writeFile(wb, 'statement-uc_' + group + '_' + name + '_' + new Date().toISOString().slice(0, 10) + '.xlsx'); }
  function exportAll() {
    if (!D) return;
    var wb = XLSX.utils.book_new(), names = new Map(C.units(D)), cut = claim() ? -2 : undefined, trim = function (r) { return r.slice(0, cut); };
    addSheet(wb, 'รายเดือน', ['ปีงบประมาณ', 'รหัส', 'หน่วยบริการ', 'เดือน', 'ยอดคำนวณ', 'ออกแล้ว', 'ไม่ออก'].slice(0, cut),
      C.filterM(D, F).map(function (r) { return [r[0], r[1], names.get(r[1]), C.MONTHS[r[3] - 1], r[4], r[5], r[6]]; }).map(trim));
    addSheet(wb, 'กองทุนย่อย (ทั้งปี)', ['ปีงบประมาณ', 'รหัส', 'หน่วยบริการ', 'กองทุนย่อย', 'รหัสกองทุน', 'ครั้ง', 'ยอดคำนวณ', 'ออกแล้ว', 'ไม่ออก'].slice(0, cut), fundRows().map(trim));
    save(wb, 'all');
  }
  function exportView(kind, parts, name) {
    var m = tab === 'quality' ? '' : METRICS[metric()] + ' · ';
    Exporter.run({
      kind: kind, parts: parts, name: 'statement-uc_' + group + '_' + name.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) + '_' + new Date().toISOString().slice(0, 10),
      title: GROUPS[group].title + ' ' + GROUPS[group].em + ' จังหวัดแม่ฮ่องสอน', scope: m + scopeText(),
      foot: $('foot').textContent + ' · ข้อมูล ณ ' + $('asOf').textContent,
      drawChart: function (id, target) { return makers[id] && makers[id](target, 2); }
    });
  }
  function exportTab(kind) {
    if (!D) return;
    var parts = Array.from(view.querySelectorAll('.ig,.hero,.card')).map(function (el) { return { el: el, mode: 'all' }; });
    if (parts.length) exportView(kind, parts, tab);
  }

  /* ---------- โครงหน้า ---------- */
  var RENDER = { overview: overview, trend: trend, compare: compare, fund: fund, multi: multi, quality: quality };
  function hidden(id) { return !!(gate && gate.has(id)); }
  function render() {
    if (!D) return;
    charts.forEach(function (c) { c.destroy(); }); charts = []; makers = {}; sheets = [];
    document.querySelectorAll('#groups button').forEach(function (b) { b.classList.toggle('active', b.dataset.group === group); });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.hidden = hidden(b.dataset.tab); b.classList.toggle('active', b.dataset.tab === tab); });
    if (TABS.every(hidden)) { view.innerHTML = '<div class="state-box">ผู้ดูแลปิดทุกแท็บอยู่</div>'; return; }
    if (hidden(tab)) { tab = TABS.filter(function (t) { return !hidden(t); })[0]; return render(); }
    $('fundFilters').hidden = !isFund();
    $('mMetric').parentNode.hidden = tab === 'quality' || metrics().length < 2;
    fill('mMetric', metrics().map(function (k) { return [k, METRICS[k]]; }), metric());
    $('mLog').checked = isLog(); $('mLog').disabled = metric() === 'rate'; $('mLog').parentNode.hidden = tab === 'quality' || tab === 'overview';
    RENDER[tab]();
  }
  function fill(id, options, value) {
    $(id).innerHTML = options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    $(id).value = String(value);
  }
  function filters() {
    var ys = C.years(D);
    MultiSelect($('fYear'), { label: 'ปีงบประมาณ', all: 'ทุกปี', show: 5, options: ys.map(function (y) { return [y, String(y)]; }), value: F.years, quick: [5, 3, 2].filter(function (n) { return n < ys.length; }).map(function (n) { return [n + ' ปีล่าสุด', lastYears(n)]; }) }, function (v) { F.years = v; render(); });
    MultiSelect($('fUnit'), { label: 'โรงพยาบาล', all: 'ทุกโรงพยาบาล', options: units2(), value: F.units }, function (v) { F.units = v; render(); });
    var m = C.MONTHS.map(function (n, i) { return [i + 1, n]; });
    fill('fFrom', m, F.from); fill('fTo', m, F.to);
    var cats = C.uniq(D.funds.map(function (r) { return C.catOf(D, r[4]); })).sort();
    MultiSelect($('fCat'), { label: 'หมวดกองทุน', all: 'ทุกหมวด', options: cats.map(function (c) { return [c, c]; }), value: F.cats }, function (v) {
      F.cats = v; var ok = fundNames(); F.funds = F.funds.filter(function (n) { return ok.has(n); }); fundPicker(); render();
    });
    fundPicker();
    $('filters').hidden = false;
  }
  /** กองทุนในหมวดที่เลือก → รหัสกองทุน (ใช้ค้นหา) */
  function fundNames() {
    var m = new Map();
    C.filterF(D, { cats: F.cats }).forEach(function (r) { if (!m.has(r[3])) m.set(r[3], new Set()); m.get(r[3]).add(r[4]); });
    return m;
  }
  function fundPicker() {
    var total = C.group(D.funds, function (r) { return r[3]; }, C.addF);
    var list = Array.from(fundNames()).sort(function (a, b) { return total.get(b[0]).calc - total.get(a[0]).calc; });
    var names = list.map(function (x) { return x[0]; });
    MultiSelect($('fFund'), { label: 'กองทุนย่อย', all: 'ทุกกองทุน (' + names.length + ')', search: true, value: F.funds, quick: [['5 กองทุนยอดสูงสุด', names.slice(0, 5)], ['10 กองทุนยอดสูงสุด', names.slice(0, 10)]],
      options: list.map(function (x) { return [x[0], x[0], Array.from(x[1]).join(' ')]; }) }, function (v) { F.funds = v; render(); });
  }
  function onMonth(e) {
    F.from = Number($('fFrom').value); F.to = Number($('fTo').value);
    if (F.from > F.to) { if (e.target.id === 'fFrom') F.to = F.from; else F.from = F.to; $('fFrom').value = F.from; $('fTo').value = F.to; }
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
      /* แสดงเฉพาะตั้งแต่ปีที่กำหนด ข้อมูลปีก่อนหน้ายังอยู่ครบในชีต */
      var since = function (x) { return x[0] >= (cfg.minYear || 0); };
      D.monthly = D.monthly.filter(since); D.funds = D.funds.filter(since);
      if (!D.monthly.length) return fail('N/A ไม่มีข้อมูลตั้งแต่ปีงบประมาณ ' + cfg.minYear);
      F = defaults();
      if (r.admin && cfg.dataAdminUrl) { $('btnAdmin').href = cfg.dataAdminUrl; $('btnAdmin').hidden = false; }
      $('asOf').textContent = thaiDate(D.asOf);
      var all = C.years(D);
      $('yearSpan').textContent = all[0] + (all.length > 1 ? '–' + all[all.length - 1] : '');
      $('unitCount').textContent = C.units(D).length + ' แห่ง';
      var last = C.years(D).slice(-1)[0];
      var n = C.uniq(D.monthly.filter(function (x) { return x[0] === last; }).map(function (x) { return x[3]; })).length;
      $('note').hidden = n >= 12;
      $('note').textContent = 'ปีงบประมาณ ' + last + ' มีข้อมูล ' + n + ' เดือน จึงเทียบยอดทั้งปีกับปีอื่นโดยตรงไม่ได้';
      filters(); render();
    } catch (e) { console.error(e); fail('โหลดข้อมูลไม่สำเร็จ กรุณากดโหลดใหม่'); }
  }

  $('groups').onclick = function (e) { var b = e.target.closest('button'); if (b) { group = b.dataset.group; render(); } };
  $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } };
  ['fFrom', 'fTo'].forEach(function (id) { $(id).onchange = onMonth; });
  $('mMetric').onchange = function () { picked[group] = this.value; render(); };
  $('mLog').onchange = function () { O.log = this.checked; render(); };
  $('fReset').onclick = function () { F = defaults(); picked = {}; O.q = ''; O.log = false; filters(); render(); };
  view.onclick = function (e) {
    if (e.target.closest('[data-poster]')) return exportView('poster', [{ el: view.querySelector('.ig'), mode: 'all' }], 'infographic');
    var x = e.target.closest('[data-exp]');
    if (x) { var c = x.closest('.card'); return exportView(x.dataset.exp, [{ el: c, mode: x.dataset.mode }], tab + '_' + (Array.from(view.querySelectorAll('.card')).indexOf(c) + 1) + '_' + x.dataset.mode); }
    var b = e.target.closest('[data-x]'); if (!b) return;
    var s = sheets[b.dataset.x], wb = XLSX.utils.book_new(); addSheet(wb, s.name, s.head, s.rows); save(wb, tab);
  };
  $('btnPng').onclick = function () { exportTab('png'); };
  $('btnPdf').onclick = function () { exportTab('pdf'); };
  $('btnAll').onclick = exportAll;
  $('btnPrint').onclick = function () { print(); };
  $('btnReload').onclick = function () { location.reload(); };
  if (cfg.credit) $('foot').textContent += ' · ' + cfg.credit;
  Chart.register(ChartDataLabels);
  Chart.defaults.font.family = '"Noto Sans Thai",sans-serif';
  Chart.defaults.color = '#475569';
  load();
})();
