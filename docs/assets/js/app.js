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
  var F = {}, O = { log: false, q: '', x: 'fund', s: 'year', style: 'group', top: 10, y1: 0, y2: 0, fv: 'sum', fund: '', cmp: [], cmpN: 'all', slot: {}, ui: null, cy: 0, base: 0, hy: 0, hf: '', more: false, who: 'exec' };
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
    var graph = /<canvas|class="rank"|class="tmap"|class="fp-grid"/.test(body) || (/class="analysis"/.test(body) && !/<table/.test(body));
    return '<section class="card ' + cls + '" data-title="' + esc(title) + '"><h3>' + esc(title) + '</h3><div class="card-sub">' + esc(sub) + '</div>' + (graph ? '<div class="card-exp">' + expButtons('chart', 'กราฟ') + '</div>' : '') + body + '</section>';
  }
  function canvas(id, size) {
    /* กราฟที่ยาวมาก (หลายสิบกองทุน) อยู่ในกรอบเลื่อนดู ส่งออกแล้วเห็นเต็ม */
    if (size > LONG) return '<div class="long-tip"><i class="fa-solid fa-arrows-up-down"></i> เลื่อนในกรอบเพื่อดูครบทุกกองทุน</div><div class="chart-box long"><div class="chart-in" style="height:' + size + 'px"><canvas id="' + id + '" role="img"></canvas></div></div>';
    return '<div class="chart-box' + (size === true ? ' tall' : '') + '"' + (size > 1 ? ' style="height:' + size + 'px"' : '') + '><div class="chart-in"><canvas id="' + id + '" role="img"></canvas></div></div>'; }
  var LONG = 1100, IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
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
        var v = r[i], text = v == null ? 'N/A' : c.row ? c.row(v, r) : c.f ? c.f(v) : v;
        /* รากที่สองช่วยให้เห็นความต่างของค่าน้อยเมื่อมีค่าหนึ่งสูงมาก */
        var heat = body && c.heat && max && v > 0 ? ' style="background:rgba(37,99,235,' + (Math.sqrt(v / max) * .42).toFixed(3) + ')"' : '';
        if (body && c.tint && v > 0) { var tint = c.tint(v); heat = ' style="background:' + tint[0] + ('0' + Math.round(8 + tint[1] * 120).toString(16)).slice(-2) + '"'; }
        return '<td class="' + (c.num ? 'num' : '') + (c.wrap ? ' wrap' : '') + '"' + heat + '>' + (c.html ? text : esc(text)) + '</td>';
      }).join('') + '</tr>';
    }
    return '<div class="tools"><span>ตาราง' + (rows.length > 10 ? ' ' + num(rows.length) + ' รายการ เลื่อนเพื่อดูครบ' : '') + '</span><button type="button" class="btn btn-xlsx" data-x="' + id + '"><i class="fa-solid fa-file-excel"></i> Excel</button>' + expButtons('table', 'ตาราง') + '</div>' +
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
  /* ข้อความวิเคราะห์ที่ใช้ซ้ำ: เฉลี่ยต่อครั้งสูงสุด และจำนวนครั้งสูงสุด */
  function topBy(keys, get) { return keys.filter(function (k) { return get(k) != null; }).sort(function (a, b) { return get(b) - get(a); })[0]; }
  function topPer(keys, get, name) { var k = topBy(keys, function (q) { return perTime(get(q)); }); return k != null && 'ยอดคำนวณเฉลี่ยต่อครั้งสูงสุด: ' + esc(name ? name(k) : k) + ' ' + num(perTime(get(k))) + ' บาท/ครั้ง (' + num(get(k).times) + ' ครั้ง)'; }
  function topTimes(keys, get, name) { var k = topBy(keys, function (q) { var t = get(q); return t ? t.times : null; }); return k != null && 'จำนวนครั้งสูงสุด: ' + esc(name ? name(k) : k) + ' ' + num(get(k).times) + ' ครั้ง'; }
  function perTimeBox(t, note) { var v = perTime(t); return { label: 'ยอดคำนวณเฉลี่ยต่อครั้ง', value: num(v), unit: v == null ? '' : 'บาท/ครั้ง', note: note, icon: 'fa-receipt', color: 4 }; }

  /** วาดกราฟ และเก็บวิธีสร้างไว้วาดซ้ำแบบความละเอียดสูงตอนส่งออก */
  function chart(id, type, labels, datasets, o) {
    o = o || {};
    var fmt = o.fmt || fmtShort, full = o.full || fmtFull, horizontal = !!o.horizontal, round = type === 'doughnut' || type === 'radar';
    var cut = function (n) { n = String(n); var m = o.cut || 34; return n.length > m ? n.slice(0, m - 1) + '…' : n; };
    /* ชื่อยาวแบ่งเป็นสองบรรทัดที่ช่องว่าง ชื่อที่ขึ้นต้นเหมือนกันจึงแยกออก */
    var axis = !o.wrap ? cut : function (n) {
      n = String(n); if (n.length <= o.wrap) return n;
      var at = n.lastIndexOf(' ', o.wrap); if (at < o.wrap / 3) at = o.wrap;
      var rest = n.slice(at).trim(); return [n.slice(0, at), rest.length > o.wrap ? rest.slice(0, o.wrap - 1) + '…' : rest];
    };
    var long = !!$(id).closest('.long');
    makers[id] = function (target, ratio) {
      var value = { beginAtZero: !o.log, type: o.log ? 'logarithmic' : 'linear', stacked: !!o.stacked, max: o.max, ticks: { callback: function (v) { return fmt(v); } } };
      var cat = { stacked: !!o.stacked, ticks: { autoSkip: !horizontal } };
      var scales = type === 'doughnut' ? {} : type === 'radar' ? { r: { beginAtZero: true, ticks: { callback: function (v) { return fmt(v); }, backdropColor: 'transparent' } } } : horizontal ? { x: value, y: cat } : { x: cat, y: value };
      var config = {
        type: type, data: { labels: labels.map(axis), datasets: datasets.map(function (d) { return Object.assign({}, d, { label: d.label == null ? d.label : cut(d.label) }); }) },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false, indexAxis: horizontal ? 'y' : 'x',
          layout: { padding: type === 'doughnut' ? { top: 26, bottom: 14, left: 50, right: 50 } : { top: 20, right: horizontal ? 70 : type === 'line' ? 26 : o.stacked ? 40 : 8 } }, scales: scales,
          plugins: {
            legend: { display: datasets.length > 1 || type === 'doughnut', position: long ? 'top' : 'bottom' },
            numbers: { text: function (v, di, i) { return o.labelText ? o.labelText(v, di, i) : fmt(v); }, total: o.stacked && !o.max && datasets.length > 1 ? fmt : null },
            tooltip: { callbacks: { title: function (c) { return c.length ? String(labels[c[0].dataIndex]) : ''; }, label: o.tip || function (c) { return (datasets[c.datasetIndex].label || labels[c.dataIndex]) + ': ' + full(c.raw); } } }
          }
        }
      };
      /* เผื่อที่ปลายแท่งสำหรับตัวเลขแนวตั้งของกราฟหลายชุด */
      if (type === 'bar' && !horizontal && !o.max && !o.log) value.grace = datasets.length > 1 ? '16%' : '6%';
      if (ratio) config.options.devicePixelRatio = ratio;
      /* จำกัดจำนวนพิกเซลของกราฟยาว เบราว์เซอร์มือถือวาดภาพใหญ่เกินไม่ได้ */
      var pw = target.parentNode.clientWidth, ph = target.parentNode.clientHeight;
      if (ph > LONG) config.options.devicePixelRatio = Math.min(ratio || window.devicePixelRatio || 1, Math.sqrt((IOS || !ratio ? 16e6 : 6e7) / (pw * ph)));
      if (type === 'line') cat.offset = true;
      if (o.tweak) o.tweak(config);
      return new Chart(target, config);
    };
    /* กราฟที่มีจุดหรือแท่งมาก: จอแคบเลื่อนดูด้านข้างได้ ตัวเลขจึงไม่เบียด */
    var need = horizontal && o.stacked && datasets.length > 1 ? 580 : horizontal || round || type === 'bubble' ? 0 : 90 + labels.length * (type === 'line' ? 47 : o.stacked ? 96 : Math.max(44, datasets.length * 14));
    $(id).parentNode.style.minWidth = need + 'px';
    if ($(id).closest('.long')) later(id); else charts.push(makers[id]($(id)));
    $(id).setAttribute('aria-label', labels.join(', '));
    chartTable(id, labels, datasets, o, full);
  }
  /* ตารางข้อมูลใต้กราฟทุกอัน · o.data = ตารางที่ครบกว่ากราฟ (กราฟแสดงเฉพาะอันดับต้น) · การ์ดที่มีตารางอยู่แล้วไม่ใส่ซ้ำ */
  function chartTable(id, labels, datasets, o, full) {
    var box = $(id).closest('.card');
    if (!box) return;
    var t = o.data || grid(dimOf(labels), labels.map(function (_, i) { return i; }), datasets.filter(function (d) { return d.numbers !== false; }).map(function (d) {
      return [d.label || METRICS[metric()], full, function (i) { return d.data[i] == null ? null : d.data[i]; }];
    }), function (i) { return labels[i]; });
    if (!box.querySelector('.analysis')) $(id).closest('.chart-box').insertAdjacentHTML('afterend', analysis(insight(t)));
    if (!o.data && box.querySelector('.table-wrap')) return;
    box.insertAdjacentHTML('beforeend', '<div class="chart-table">' + table(box.dataset.title.replace(/[\\\/:*?\[\]]+/g, ' ').replace(/ +/g, ' '), t.cols, t.rows) + '</div>');
  }
  /* ค่าพร้อมหน่วยตามรูปแบบของคอลัมน์ */
  function withUnit(f, v) { return f === fmtFull ? say(v) : f === baht ? baht(v) + ' บาท' : f === num ? num(v) + ' ครั้ง' : f(v); }
  /** ข้อเท็จจริงจากตารางของกราฟ: ค่าสูงสุด ต่ำสุด และจำนวนรายการที่ไม่มีข้อมูล (ไม่ตีความ ไม่เสนอแนะ) */
  function insight(t) {
    var cols = t.cols, rows = t.rows, lines = [], dim = cols[0].h, both = cols.length === 3 && cols[2].h === 'สัดส่วน';
    var list = function (names) { return esc(names.length > 2 ? names.slice(0, 2).join(', ') + ' และอีก ' + (names.length - 2) + ' รายการ' : names.join(', ')); };
    /* ค่าที่แสดงเท่ากันนับเป็นอันดับร่วม */
    var ends = function (pairs, f) {
      var has = pairs.filter(function (p) { return p[1] != null; }).sort(function (a, b) { return b[1] - a[1]; });
      if (!has.length) return null;
      var pick = function (v) { return { v: v, text: withUnit(f, v), names: has.filter(function (p) { return withUnit(f, p[1]) === withUnit(f, v); }).map(function (p) { return p[0]; }) }; };
      return { max: pick(has[0][1]), min: pick(has[has.length - 1][1]), n: has.length, next: has[1] };
    };
    if ((dim === 'ปีงบประมาณ' || dim === 'เดือน') && cols.length > 2 && !both) {
      rows.forEach(function (r) {
        var e = ends(cols.slice(1).map(function (c, i) { return [c.h, r[i + 1]]; }), cols[1].f);
        if (e) lines.push(esc(r[0]) + ': ' + list(e.max.names) + ' สูงสุด ' + e.max.text + (e.n > 1 && e.min.text !== e.max.text ? ' · ' + list(e.min.names) + ' ต่ำสุด ' + e.min.text : ''));
      });
    } else (both ? cols.slice(1, 2) : cols.slice(1)).forEach(function (c, i) {
      var e = ends(rows.map(function (r) { return [r[0], r[i + 1]]; }), c.f), one = both || cols.length === 2, share = both && e ? (rows.filter(function (r) { return r[0] === e.max.names[0]; })[0] || [])[2] : null;
      if (!e) return;
      lines.push((one ? '' : esc(c.h) + ': ') + list(e.max.names) + ' สูงสุด ' + e.max.text + (share == null ? '' : ' คิดเป็น ' + pct(share)) + (e.n > 1 && e.min.text !== e.max.text && (one || rows.length <= 12) ? ' · ' + list(e.min.names) + ' ต่ำสุด ' + e.min.text : ''));
      if (one && e.next && e.max.names.length === 1 && e.next[1] > 0 && c.f !== pct && !(c.f === fmtFull && metric() === 'rate')) lines.push(esc(e.max.names[0]) + ' เป็น ' + num(e.max.v / e.next[1], 1) + ' เท่าของอันดับสอง (' + esc(e.next[0]) + ')');
      if (one && rows.length > e.n) lines.push('ไม่มีข้อมูล (N/A) ' + num(rows.length - e.n) + ' จาก ' + num(rows.length) + ' รายการ');
    });
    return lines.length > 8 ? lines.slice(0, 8).concat(['ดูรายการที่เหลืออีก ' + (lines.length - 8) + ' รายการในตาราง']) : lines;
  }
  /** ตารางหนึ่งแกน: cols = [[หัวคอลัมน์, รูปแบบ, ฟังก์ชันอ่านค่าจากคีย์]] */
  function grid(dim, keys, cols, text) {
    return { cols: [{ h: dim, wrap: 1 }].concat(cols.map(function (c) { return { h: c[0], num: 1, f: c[1] }; })), rows: keys.map(function (k) { return [text ? text(k) : k].concat(cols.map(function (c) { return c[2](k); })); }) };
  }
  function dimOf(labels) {
    var n = String(labels[0]);
    if (/^(ปี )?25\d\d/.test(n)) return 'ปีงบประมาณ';
    if (/^\d{5} /.test(n)) return 'หน่วยบริการ';
    if (C.MONTHS.some(function (k) { return n.indexOf(k) === 0; })) return 'เดือน';
    return CAT_ICON[n] ? 'หมวดกองทุน' : 'กองทุนย่อย';
  }
  /* กราฟยาวกินหน่วยความจำมาก จึงมีอยู่เฉพาะตอนอยู่ใกล้จอ */
  function later(id) {
    var el = $(id), live = null, make = makers[id];
    var eye = new IntersectionObserver(function (e) {
      var near = e[e.length - 1].isIntersecting;
      if (near && !live) live = make(el); else if (!near && live) { live.destroy(); live = null; }
    }, { rootMargin: '500px 0px' });
    eye.observe(el.closest('.chart-box'));
    charts.push({ destroy: function () { eye.disconnect(); if (live) live.destroy(); } });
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
    var ranked = C.rank(byUnit, m), last = ys[ys.length - 1], before = prevYear(ys, last), cmp = C.yoy(D, F, last, m, before), topYear = C.rank(byYear, m)[0];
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
    var yoyBox = { label: 'ปีงบ ' + last + ' เทียบ ' + (before || 'ปีก่อน'), value: cmp.pct == null ? 'N/A' : (cmp.pct > 0 ? '▲ ' : cmp.pct < 0 ? '▼ ' : '') + pair[0], unit: cmp.pct == null ? '' : m === 'rate' ? 'จุดร้อยละ' : '%', icon: 'fa-scale-balanced', color: 3,
          note: cmp.pct == null ? before ? 'ไม่มีข้อมูลให้เทียบ' : 'เลือกอย่างน้อย 2 ปีเพื่อเทียบ' : SHORT[m] + ' ' + n + ' เดือนเดียวกัน: ' + fmtShort(val(cmp.cur)) + ' จาก ' + fmtShort(val(cmp.prev)) };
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
      years: { title: 'รายปีงบประมาณ: ' + METRICS[m], items: items(byYear, ys, function (y, x) { var have = haveMonths(y); return { label: 'ปีงบ ' + y, icon: 'fa-calendar-check', color: yearIndex(y), note: note(x) + (have < wantMonths() ? ' · มีข้อมูล ' + have + ' เดือน' : '') }; }) },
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
      card('col-6 c-blue', 'รายปีงบประมาณ: ' + METRICS[m], scopeText(), canvas('c1', 360) + analysis([
        'รวม ' + say(val(t)) + (claim() ? '' : m === 'calc' ? ' ออก Statement แล้ว ' + pct(C.rate(t)) : m === 'paid' ? ' คิดเป็น ' + pct(C.rate(t)) + ' ของยอดคำนวณ' : m === 'pending' && t.calc ? ' คิดเป็น ' + pct(t.pending / t.calc * 100) + ' ของยอดคำนวณ' : ''),
        ys.length > 1 && 'สูงสุดปีงบ ' + topYear + ' (' + say(val(byYear.get(topYear))) + ')',
        cmp.pct != null && 'ปีงบ ' + last + ' เทียบ ' + before + ' ช่วงเดือนเดียวกัน (' + cmp.months + ' เดือน): ' + fmtDelta(cmp.pct)
      ]) + table('รายปี', [{ h: 'ปีงบประมาณ' }].concat(moneyCols()), ys.map(function (y) { return [y].concat(money(byYear.get(y), t)); }), ['รวม'].concat(money(t, t)))) +
      card('col-6 c-green', 'รายโรงพยาบาล: ' + METRICS[m], scopeText(), canvas('c2', 360) + analysis([
        ranked.length > 1 && esc(names.get(ranked[0])) + ' สูงสุด ' + say(val(byUnit.get(ranked[0]))) + (m === 'rate' ? '' : ' คิดเป็น ' + pct(val(t) ? val(byUnit.get(ranked[0])) / val(t) * 100 : null) + ' ของยอดรวม'),
        ranked.length > 1 && esc(names.get(ranked[ranked.length - 1])) + ' ต่ำสุด ' + say(val(byUnit.get(ranked[ranked.length - 1])))
      ]) + table('หน่วยบริการ', [{ h: 'หน่วยบริการ' }].concat(moneyCols()), ranked.map(function (u) { return [names.get(u)].concat(money(byUnit.get(u), t)); }))) +
      (!cats.length ? '' : card('col-12 c-purple', 'ตารางหมวดกองทุน', scopeText(), analysis([
        cats.length > 0 && esc(cats[0]) + ' สูงสุด ' + say(val(cat.get(cats[0]))) + (part(cat.get(cats[0]), ft) == null ? '' : ' คิดเป็น ' + pct(part(cat.get(cats[0]), ft)) + ' ของทั้งหมด'),
        topPer(cats, function (c) { return cat.get(c); }), topTimes(cats, function (c) { return cat.get(c); })
      ]) + table('หมวดกองทุน', [{ h: 'หมวดกองทุน' }, { h: 'ครั้ง', num: 1, f: num }, { h: 'เฉลี่ย/ครั้ง', num: 1, f: baht }].concat(moneyCols()),
        cats.map(function (c) { var a = cat.get(c); return [c, a.times, perTime(a)].concat(money(a, ft)); }), ['รวม', ft.times, perTime(ft)].concat(money(ft, ft))))) +
      '</div>';
    /* แท็บ Statement เลือกยอดคำนวณ = เห็นทั้งส่วนที่ออกและไม่ออกซ้อนกัน */
    var stacked = m === 'calc' && !claim();
    var sets = function (map, keys, colors) {
      return stacked ? [bar('ออกแล้ว', keys.map(function (k) { return map.get(k).paid; }), '#2563EB'), bar('ไม่ออก', keys.map(function (k) { return map.get(k).pending; }), '#F97316')]
        : [bar(SHORT[m], keys.map(function (k) { return val(map.get(k)); }), colors)];
    };
    chart('c1', 'bar', ys.map(String), sets(byYear, ys, ys.map(yearColor)), { stacked: stacked });
    chart('c2', 'bar', ranked.map(function (u) { return names.get(u); }), sets(byUnit, ranked, ranked.map(unitColor)), { stacked: stacked, horizontal: true });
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
    var total = C.sum(rows, C.addM), lastYear = ys[ys.length - 1], beforeLast = prevYear(ys, lastYear), yo = C.yoy(D, F, lastYear, m, beforeLast), end = sorted.length - 1;
    view.innerHTML = hero('แนวโน้มการชดเชย', METRICS[m], [
      fact('เดือนที่สูงสุด', sorted.length ? val(sorted[0][3]) : null, m, sorted.length ? sorted[0][2] : 'N/A', 'fa-arrow-trend-up', 2),
      fact('เดือนที่ต่ำสุด', sorted.length ? val(sorted[end][3]) : null, m, sorted.length ? sorted[end][2] : 'N/A', 'fa-arrow-trend-down', 1),
      m === 'rate' ? fact('ร้อยละออกรวม', val(total), m, timeline.length + ' เดือนที่มีข้อมูล', 'fa-percent', 0) : fact('เฉลี่ยต่อเดือน', val(total) / timeline.length, m, timeline.length + ' เดือนที่มีข้อมูล', 'fa-calendar-days', 0),
      { label: 'ปีงบ ' + lastYear + ' เทียบ ' + (beforeLast || 'ปีก่อน'), value: yo.pct == null ? 'N/A' : fmtDelta(yo.pct), unit: '', note: yo.pct == null ? beforeLast ? 'ไม่มีข้อมูลให้เทียบ' : 'เลือกอย่างน้อย 2 ปีเพื่อเทียบ' : yo.months + ' เดือนเดียวกัน', icon: 'fa-scale-balanced', color: 3 }
    ]) + '<div class="main-grid">' +
      card('col-12 c-purple', 'แนวโน้มต่อเนื่องรายเดือน: ' + METRICS[m], scopeText(), canvas('c1', true) + analysis([
        sorted.length && 'สูงสุด: ' + show(sorted[0]), sorted.length > 1 && 'ต่ำสุด: ' + show(sorted[sorted.length - 1])
      ])) +
      card('col-12 c-blue', 'เทียบเดือนเดียวกันข้ามปีงบประมาณ: ' + METRICS[m], scopeText(), canvas('c2', true) +
        analysis(ys.slice(1).map(function (y) {
          var b = prevYear(ys, y), c = C.yoy(D, F, y, m, b);
          return c.pct == null ? null : 'ปีงบ ' + y + ' เทียบ ' + b + ' (' + c.months + ' เดือนเดียวกัน): ' + fmtDelta(c.pct);
        })) + table('แนวโน้มรายเดือน', [{ h: 'ปีงบประมาณ' }, { h: 'เดือน' }].concat(moneyCols()), timeline.map(function (x) { return [x[0], x[2]].concat(money(x[3], total)); }))) +
      card('col-12 c-green', 'แนวโน้มรายปีแยกโรงพยาบาล: ' + METRICS[m], scopeText(), canvas('c3', true) +
        table('รายปีแยกโรงพยาบาล', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; })),
          units.map(function (u) { return [u[1]].concat(ys.map(function (y) { return val(p.cell(u[0], y)); })); }))) +
      '</div>';
    var one = line(METRICS[m], timeline.map(function (x) { return val(x[3]); }), '#8B5CF6'), log = isLog();
    one.fill = true; one.backgroundColor = '#8B5CF633';
    chart('c1', 'line', timeline.map(function (x) { return x[2]; }), [one], { log: log });
    chart('c2', 'line', months, ys.map(function (y) { return line('ปีงบ ' + y, months.map(function (_, i) { return val(g.get(y + '|' + (F.from + i))); }), yearColor(y)); }), { log: log });
    chart('c3', 'line', ys.map(String), units.map(function (u) { return line(u[1], ys.map(function (y) { return val(p.cell(u[0], y)); }), unitColor(u[0])); }), { log: log });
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
      { label: grow.length && grow[0][1] < 0 ? 'ลดน้อยที่สุด' : 'เพิ่มมากที่สุด', value: grow.length ? change(grow[0][1]) : 'N/A', unit: '', note: grow.length ? names.get(grow[0][0]) + ' · ปี ' + pair[1] + ' เทียบ ' + pair[0] : 'ต้องมี 2 ปีที่ข้อมูลครบช่วงเดือนที่เลือก', icon: grow.length && grow[0][1] < 0 ? 'fa-arrow-trend-down' : 'fa-arrow-trend-up', color: 1 }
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
      }).join('') + '</ol>' + analysis([
        ranked.length > 2 && claim() && esc(names.get(ranked[0])) + ' และ ' + esc(names.get(ranked[1])) + ' รวมกันคิดเป็น ' + pct(score(p.a.get(ranked[0])) + score(p.a.get(ranked[1]))) + ' ของยอดคำนวณทั้งหมด',
        !claim() && byRate.length > 1 && esc(names.get(byRate[0])) + ' สูงสุด ' + pct(C.rate(p.a.get(byRate[0]))) + ' ห่างจากต่ำสุด ' + esc(names.get(byRate[byRate.length - 1])) + ' ' + num(C.rate(p.a.get(byRate[0])) - C.rate(p.a.get(byRate[byRate.length - 1])), 1) + ' จุดร้อยละ',
        grow.length > 1 && 'ปี ' + pair[1] + ' เทียบ ' + pair[0] + ' (' + METRICS[m] + '): ' + esc(names.get(grow[0][0])) + ' ' + fmtDelta(grow[0][1]) + ' ถึง ' + esc(names.get(grow[grow.length - 1][0])) + ' ' + fmtDelta(grow[grow.length - 1][1])
      ]) + table('อันดับหน่วยบริการ', [{ h: 'อันดับ', num: 1 }, { h: 'หน่วยบริการ' }].concat(moneyCols()), (claim() ? ranked : byRate).map(function (u, i) { return [i + 1, names.get(u)].concat(money(p.a.get(u), all)); }))) +
      card('col-12 c-green', claim() ? 'ส่วนแบ่งยอดคำนวณรายปี (รวมทุกโรงพยาบาลที่เลือก = 100%)' : 'ร้อยละออก Statement รายปี', scopeText(), canvas('c2', true)) + '</div>';
    var sets = function (get) { return ys.map(function (y) { return bar('ปีงบ ' + y, ranked.map(function (u) { return get(p.cell(u, y)); }), yearColor(y)); }); };
    var labels = ranked.map(function (u) { return names.get(u); });
    chart('c1', 'bar', labels, sets(val), { log: isLog() });
    if (claim()) chart('c2', 'bar', ys.map(String), ranked.map(function (u) { return Object.assign(bar(names.get(u), ys.map(function (y) { return share(p.cell(u, y), byYear.get(y)); }), unitColor(u)), { borderRadius: 0 }); }),
      { stacked: true, max: 100, fmt: pct, full: pct });
    else chart('c2', 'bar', labels, sets(C.rate), { fmt: pct, full: pct });
  }

  /* ---------- กองทุนย่อย ---------- */
  function fundRows() { return C.filterF(D, isFund() ? F : { years: F.years, units: F.units }); }
  /* เทียบยอดข้ามปีได้เฉพาะปีที่มีข้อมูลครบทุกเดือนของช่วงที่เลือก */
  function useMonths() { return !isFund() && tab !== 'quality'; }
  function wantMonths() { return useMonths() ? F.to - F.from + 1 : 12; }
  function haveMonths(y) {
    return C.uniq(C.filterM(D, { years: [y], units: F.units, from: useMonths() ? F.from : 1, to: useMonths() ? F.to : 12 }).map(function (r) { return r[3]; })).length;
  }
  function fullYears(ys) { return ys.filter(function (y) { return haveMonths(y) === wantMonths(); }); }
  /* ปีก่อนหน้าในบรรดาปีที่เลือก */
  function prevYear(ys, y) { return ys[ys.indexOf(y) - 1] || 0; }
  function doughnut(id, map, keys, color) {
    var sum = 0; map.forEach(function (t) { sum += val(t) || 0; });
    var data = keys.map(function (k) { return val(map.get(k)); }), rest = sum - data.reduce(function (a, b) { return a + b; }, 0);
    if (keys.length < map.size && rest > 0) { keys = keys.concat([OTHER]); data.push(rest); }
    var share = function (v) { return sum ? v / sum * 100 : null; };
    var every = Array.from(map.keys()).sort(function (a, b) { return (val(map.get(b)) || 0) - (val(map.get(a)) || 0); });
    if (dimOf(keys) === 'กองทุนย่อย') every = everyFund(every, fundNames({ cats: F.cats, funds: F.funds }));
    chart(id, 'doughnut', keys, [{ data: data, backgroundColor: keys.map(function (k, i) { return k === OTHER ? '#94A3B8' : color ? color(i) : COLORS[i % COLORS.length]; }), borderColor: '#fff', borderWidth: 2 }], {
      data: grid(dimOf(keys), every, [[METRICS[metric()], fmtFull, function (k) { return val(map.get(k)); }], ['สัดส่วน', pct, function (k) { return share(val(map.get(k))); }]]),
      cut: 44, labelText: function (v) { return pct(share(v)); }, tip: function (c) { return fmtFull(c.raw) + ' (' + pct(share(c.raw)) + ')'; }
    });
  }
  function everyFund(list, codes) { var has = new Set(list); return list.concat(Array.from(codes.keys()).filter(function (n) { return !has.has(n); }).sort(function (a, b) { return a.localeCompare(b, 'th'); })); }
  /* แท็บกองทุนย่อยมี 5 มุมมอง ใช้ตัวกรองชุดเดียวกัน */
  var FUND_VIEWS = [['sum', 'fa-chart-pie', 'ภาพรวมกองทุน'], ['hosp', 'fa-hospital', 'เจาะรายโรงพยาบาล'], ['one', 'fa-magnifying-glass-chart', 'เจาะรายกองทุน'], ['cmp', 'fa-code-compare', 'เปรียบเทียบกองทุน'], ['table', 'fa-table', 'ตารางรายละเอียด']];
  function catShade(c) { return Info.GRAD[catIndex(c) % Info.GRAD.length][1]; }
  function fund() {
    var rows = fundRows();
    if (!rows.length) return empty();
    var m = metric(), ys = C.uniq(rows.map(function (r) { return r[0]; })).sort(), sub = scopeText();
    var by = { name: function (r) { return r[3]; }, cat: function (r) { return C.catOf(D, r[4]); }, year: function (r) { return r[0]; }, unit: function (r) { return r[1]; } };
    var fy = C.pivot(rows, by.name, by.year, C.addF), total = C.sum(rows, C.addF), names = C.rank(fy.a, m), have = C.group(rows, by.unit, C.addF);
    var x = {
      rows: rows, m: m, ys: ys, sub: sub, by: by, fy: fy, total: total, names: names, pair: fullYears(ys).slice(-2),
      units: inUnits().filter(function (u) { return have.has(u[0]); }),
      fu: C.pivot(rows, by.name, by.unit, C.addF), cy: C.pivot(rows, by.cat, by.year, C.addF), cu: C.pivot(rows, by.cat, by.unit, C.addF), uy: C.pivot(rows, by.unit, by.year, C.addF),
      /* สัดส่วนของยอด · ถ้าเลือกร้อยละออกใช้ค่าร้อยละของรายการนั้นแทน */
      share: function (t, whole) { return !t ? null : m === 'rate' ? C.rate(t) : val(whole) ? val(t) / val(whole) * 100 : null; },
      catName: function (n) { var g = C.group(rows.filter(function (r) { return r[3] === n; }), by.cat, C.addF); return C.rank(g, 'calc')[0] || Array.from(g.keys())[0]; }
    };
    x.cats = C.rank(x.cy.a, m);
    /* ทุกกองทุนตามตัวกรองหมวดและกองทุน รวมที่ไม่มีข้อมูลในปีหรือหน่วยบริการที่เลือก (แสดง N/A ต่อท้าย) */
    x.codes = fundNames({ cats: F.cats, funds: F.funds });
    x.every = function (list) { return everyFund(list, x.codes); };
    x.catFor = function (n) { return x.fy.a.has(n) ? x.catName(n) : C.catOf(D, Array.from(x.codes.get(n))[0]); };
    x.countText = function () { var none = x.codes.size - x.fy.a.size; return ' · ทุกกองทุน ' + num(x.codes.size) + ' กองทุน' + (none > 0 ? ' (N/A = ไม่มีข้อมูลในตัวกรองนี้ ' + num(none) + ' กองทุน)' : ''); };
    x.change = function (a, b) { return x.pair.length < 2 ? null : C.delta(val(a), val(b), m); };
    x.pairText = x.pair.length < 2 ? 'ต้องมีข้อมูลครบ 12 เดือน 2 ปี' : 'ปี ' + x.pair[1] + ' เทียบ ' + x.pair[0];
    if (!fy.a.has(O.fund)) O.fund = names[0] || Array.from(fy.a.keys())[0];
    x.nav = '<nav class="fv" aria-label="มุมมองกองทุน">' + FUND_VIEWS.map(function (v) { return '<button type="button" data-fv="' + v[0] + '"' + (O.fv === v[0] ? ' class="active"' : '') + '><i class="fa-solid ' + v[1] + '"></i> ' + v[2] + '</button>'; }).join('') + '</nav>';
    ({ sum: fundSum, hosp: fundHosp, one: fundOne, cmp: fundCompare, table: fundTable })[O.fv](x);
  }

  /* จัดสี่เหลี่ยมตามสัดส่วน (squarified) คืนตำแหน่งเป็นร้อยละของกรอบ */
  function squarify(items, w, h) {
    var out = [], x = 0, y = 0, W = w, H = h, sum = items.reduce(function (a, i) { return a + i.v; }, 0), list = items.map(function (i) { return { d: i, a: i.v / sum * w * h }; });
    var worst = function (row, side) { var s = row.reduce(function (a, r) { return a + r.a; }, 0); return Math.max.apply(null, row.map(function (r) { return Math.max(side * side * r.a / (s * s), s * s / (side * side * r.a)); })); };
    while (list.length) {
      var side = Math.min(w, h), row = [list.shift()];
      while (list.length && worst(row.concat([list[0]]), side) <= worst(row, side)) row.push(list.shift());
      var s = row.reduce(function (a, r) { return a + r.a; }, 0), thick = s / side, pos = 0;
      row.forEach(function (r) {
        var len = r.a / thick, wide = w >= h;
        out.push({ d: r.d, x: (wide ? x : x + pos) / W * 100, y: (wide ? y + pos : y) / H * 100, w: (wide ? thick : len) / W * 100, h: (wide ? len : thick) / H * 100 }); pos += len;
      });
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    }
    return out;
  }
  function treemap(x) {
    var list = x.names.filter(function (n) { return val(x.fy.a.get(n)) > 0; }), top = list.slice(0, 22), W = Math.max(300, view.clientWidth - 32), H = W < 600 ? 520 : 430;
    var items = top.map(function (n) { return { n: n, v: val(x.fy.a.get(n)), c: x.catName(n) }; });
    var rest = list.slice(22).reduce(function (a, n) { return a + val(x.fy.a.get(n)); }, 0);
    if (rest > 0) items.push({ n: OTHER + ' ' + (list.length - 22) + ' กองทุน', v: rest });
    items.sort(function (a, b) { return b.v - a.v; });
    return '<div class="tmap-key">' + x.cats.map(function (c) { return '<span><i style="background:' + catShade(c) + '"></i>' + esc(c) + '</span>'; }).join('') + '</div><div class="tmap" style="height:' + H + 'px">' + squarify(items, W, H).map(function (t) {
      var pw = t.w * W / 100 - 21, ph = t.h * H / 100 - 17, p = pct(t.d.v / val(x.total) * 100), big = pw > 190 && ph > 90;
      /* ตัดชื่อให้พอดีช่อง ช่องที่เล็กเกินอ่านได้จากคำอธิบายเมื่อชี้ */
      var line = big ? 27 : 17, max = Math.floor(pw / (big ? 11 : 7.6)) * Math.floor((ph - line) / line), name = t.d.n.length > max ? t.d.n.slice(0, Math.max(0, max - 2)) + '…' : t.d.n;
      return '<button type="button" ' + (t.d.c ? 'data-fund="' + esc(t.d.n) + '"' : 'disabled') + ' class="' + (big ? 'big' : '') + '" title="' + esc(t.d.n + ' ' + say(t.d.v) + ' (' + p + ')') + '" style="left:' + t.x.toFixed(3) + '%;top:' + t.y.toFixed(3) + '%;width:' + t.w.toFixed(3) + '%;height:' + t.h.toFixed(3) + '%"><span style="background:' + (t.d.c ? catShade(t.d.c) : '#64748B') + '">' +
        (pw > 44 && max >= 8 ? '<b>' + esc(name) + '</b><small>' + (pw > 96 ? esc(short(t.d.v)) + ' · ' : '') + p + '</small>' : '') + '</span></button>';
    }).join('') + '</div>';
  }

  function fundSum(x) {
    var m = x.m, top = x.names.slice(0, 10), lines = x.names.slice(0, 8), first = x.names[0], lead = x.cats[0], sum = val(x.total);
    var moves = x.pair.length < 2 || m === 'rate' ? [] : Array.from(x.fy.a.keys()).map(function (n) { return [n, (val(x.fy.cell(n, x.pair[1])) || 0) - (val(x.fy.cell(n, x.pair[0])) || 0)]; }).filter(function (d) { return d[1]; }).sort(function (a, b) { return b[1] - a[1]; });
    var up = moves.filter(function (d) { return d[1] > 0; }).slice(0, 7), down = moves.filter(function (d) { return d[1] < 0; }).slice(-7), diff = up.concat(down);
    var every = x.every(x.names.concat(Array.from(x.fy.a.keys()).filter(function (n) { return x.names.indexOf(n) < 0; }))), of = function (n) { return x.fy.a.get(n); };
    view.innerHTML = hero('กองทุนย่อย', METRICS[m], [
      fact(METRICS[m], sum, m, claim() ? 'เฉลี่ย ' + num(perTime(x.total)) + ' บาท/ครั้ง' : 'ร้อยละออก ' + pct(C.rate(x.total)), 'fa-sack-dollar', 0),
      fact('กองทุน' + SHORT[m] + 'สูงสุด', first ? val(x.fy.a.get(first)) : null, m, first || 'N/A', 'fa-trophy', 1),
      fact('หมวด' + SHORT[m] + 'สูงสุด', lead ? val(x.cy.a.get(lead)) : null, m, lead || 'N/A', 'fa-layer-group', 2),
      { label: 'กองทุนที่มีข้อมูล', value: num(x.fy.a.size), unit: 'กองทุน', note: num(x.total.times) + ' ครั้งบริการ', icon: 'fa-cubes', color: 4 }
    ]) + x.nav + '<div class="main-grid">' +
      (m === 'rate' || !sum ? '' : card('col-12 c-blue', 'แผนผังสัดส่วนกองทุน: ' + METRICS[m], x.sub + ' · พื้นที่ใหญ่ = ยอดมาก · กดที่กองทุนเพื่อเจาะรายละเอียด', treemap(x) + analysis([
        first && esc(first) + ' สูงสุด ' + say(val(x.fy.a.get(first))) + ' คิดเป็น ' + pct(x.share(x.fy.a.get(first), x.total)) + ' ของทั้งหมด',
        x.names.length > 10 && '10 กองทุนแรกรวมกันคิดเป็น ' + pct(top.reduce(function (a, n) { return a + val(x.fy.a.get(n)); }, 0) / sum * 100) + ' จาก ' + x.fy.a.size + ' กองทุน'
      ]) + table('ทุกกองทุน', [{ h: 'กองทุนย่อย', wrap: 1 }, { h: 'หมวด' }, { h: METRICS[m], num: 1, f: fmtFull }, { h: 'สัดส่วน', num: 1, f: pct }, { h: 'ครั้ง', num: 1, f: num }, { h: 'เฉลี่ย/ครั้ง', num: 1, f: baht }],
        every.map(function (n) { var t = of(n); return [n, x.catFor(n), val(t), x.share(t, x.total), t ? t.times : null, perTime(t)]; })))) +
      card('col-6 c-pink', '10 กองทุนแรก: ' + METRICS[m], x.sub + ' · สีตามหมวดกองทุน', canvas('c1', 420)) +
      card('col-6 c-orange', m === 'rate' ? 'ร้อยละออก Statement ตามหมวด' : 'สัดส่วนตามหมวดกองทุน: ' + METRICS[m], x.sub, canvas('c2', 420)) +
      card('col-6 c-purple', 'กองทุนเทียบรายปี: ' + METRICS[m], x.sub + (x.names.length > 8 ? ' · 8 กองทุนแรก' : ''), canvas('c3', Math.max(420, 80 + lines.length * x.ys.length * 18))) +
      card('col-6 c-green', 'หมวดกองทุนเทียบรายปี: ' + METRICS[m], x.sub, canvas('c4', Math.max(420, 80 + lines.length * x.ys.length * 18))) +
      (diff.length ? card('col-12 c-green', 'กองทุนที่เพิ่มและลดมากที่สุด: ' + METRICS[m], x.pairText + ' · ' + unitText() + fundText(), canvas('c5', 80 + diff.length * 28) + analysis([
        up.length && 'เพิ่มมากที่สุด: ' + esc(up[0][0]) + ' เพิ่มขึ้น ' + say(up[0][1]), down.length && 'ลดมากที่สุด: ' + esc(down[down.length - 1][0]) + ' ลดลง ' + say(Math.abs(down[down.length - 1][1]))
      ])) : '') + '</div>';
    chart('c1', 'bar', top, [bar(METRICS[m], top.map(function (n) { return val(x.fy.a.get(n)); }), top.map(function (n) { return catShade(x.catName(n)); }))], { horizontal: true, log: isLog(), data: grid('กองทุนย่อย', every, [[METRICS[m], fmtFull, function (n) { return val(of(n)); }]].concat(m === 'rate' ? [] : [['สัดส่วน', pct, function (n) { return x.share(of(n), x.total); }]])) });
    if (m === 'rate') chart('c2', 'bar', x.cats, [bar(METRICS[m], x.cats.map(function (c) { return val(x.cy.a.get(c)); }), x.cats.map(catShade))], {});
    else doughnut('c2', x.cy.a, x.cats, function (i) { return catShade(x.cats[i]); });
    chart('c3', 'bar', lines, x.ys.map(function (y) { return bar('ปี ' + y, lines.map(function (n) { return val(x.fy.cell(n, y)); }), yearColor(y)); }), { horizontal: true, cut: 40, log: isLog(), data: grid('กองทุนย่อย', every, x.ys.map(function (y) { return ['ปี ' + y, fmtFull, function (n) { return val(x.fy.cell(n, y)); }]; })) });
    chart('c4', 'bar', x.cats, x.ys.map(function (y) { return bar('ปี ' + y, x.cats.map(function (c) { return val(x.cy.cell(c, y)); }), yearColor(y)); }), { log: isLog() });
    if (diff.length) chart('c5', 'bar', diff.map(function (d) { return d[0]; }), [bar('ส่วนต่าง', diff.map(function (d) { return d[1]; }), diff.map(function (d) { return d[1] > 0 ? '#10B981' : '#E11D48'; }))], { horizontal: true, cut: 44, tweak: signed, data: grid('กองทุนย่อย', moves.map(function (d) { return d[0]; }).concat(every.filter(function (n) { return !moves.some(function (d) { return d[0] === n; }); })), x.pair.map(function (y) { return ['ปี ' + y, fmtFull, function (n) { return val(x.fy.cell(n, y)); }]; }).concat([['ส่วนต่าง', plus, function (n) { var a = val(x.fy.cell(n, x.pair[0])), b = val(x.fy.cell(n, x.pair[1])); return a == null && b == null ? null : (b || 0) - (a || 0); }]])) });
  }
  function plus(v) { return (v > 0 ? '+' : '') + fmtFull(v); }
  /* ป้ายตัวเลขของแท่งติดลบอยู่ด้านซ้าย */
  function signed(cfg) {
    cfg.options.layout.padding.left = 8; cfg.options.layout.padding.right = 14; cfg.options.scales.x.grace = '18%';
  }

  /* ---------- กองทุนย่อย: เจาะรายโรงพยาบาล ---------- */
  function fundHosp(x) {
    var m = x.m, names = new Map(units2()), ranked = C.rank(x.uy.a, m), topFunds = x.every(C.rank(x.fy.a, m === 'rate' ? 'calc' : m).concat(Array.from(x.fy.a.keys())).filter(function (n, i, a) { return a.indexOf(n) === i; }));
    var lead = ranked[0], total = function (u) { return x.uy.a.get(u); }, chg = function (u) { return x.change(x.uy.cell(u, x.pair[1]), x.uy.cell(u, x.pair[0])); };
    var diverse = ranked.map(function (u) { return [u, C.uniq(x.rows.filter(function (r) { return r[1] === u; }).map(x.by.name)).length]; });
    var most = diverse.slice().sort(function (a, b) { return b[1] - a[1]; })[0], avg = ranked.filter(function (u) { return perTime(total(u)) != null; }).sort(function (a, b) { return perTime(total(b)) - perTime(total(a)); });
    var profile = function (u, i) {
      var g = C.group(x.rows.filter(function (r) { return r[1] === u; }), x.by.name, C.addF), list = C.rank(g, m === 'rate' ? 'calc' : m).slice(0, 5), v = parts(val(total(u)), m), d = chg(u), color = Info.GRAD[unitIndex(u) % Info.GRAD.length];
      return '<article class="fp" style="--g1:' + color[0] + ';--g2:' + color[1] + '"><header><span class="no">' + (i + 1) + '</span><div><h4>' + esc(names.get(u)) + '</h4><small>' + diverse[i][1] + ' กองทุน · ' + num(total(u).times) + ' ครั้ง</small></div><div class="v"><b>' + v[0] + '</b> <small>' + v[1] + '</small><small class="d">' + (d == null ? '' : fmtDelta(d) + ' ' + esc(x.pairText)) + '</small></div></header>' +
        (m === 'rate' ? '' : '<div class="mix">' + x.cats.map(function (c) { var p = x.share(x.cu.cell(c, u), total(u)); return p > 0 ? '<span style="width:' + p.toFixed(2) + '%;background:' + catShade(c) + '" title="' + esc(c) + ' ' + pct(p) + '">' + (p >= 14 ? num(p) + '%' : '') + '</span>' : ''; }).join('') + '</div>') +
        '<ol>' + list.map(function (n) { var p = x.share(g.get(n), total(u)); return '<li><button type="button" data-fund="' + esc(n) + '">' + esc(n) + '</button><span class="n">' + fmtShort(val(g.get(n))) + (m === 'rate' ? '' : ' <em>' + pct(p) + '</em>') + '</span><span class="t"><i style="width:' + Math.min(100, p || 0).toFixed(1) + '%"></i></span></li>'; }).join('') + '</ol></article>';
    };
    view.innerHTML = hero('กองทุนย่อย รายโรงพยาบาล', METRICS[m], [
      fact(SHORT[m] + 'สูงสุด', lead ? val(total(lead)) : null, m, lead ? names.get(lead) : 'N/A', 'fa-trophy', 0),
      { label: 'ใช้กองทุนหลากหลายที่สุด', value: most ? num(most[1]) : 'N/A', unit: 'กองทุน', note: most ? names.get(most[0]) : '', icon: 'fa-cubes', color: 4 },
      { label: 'ยอดคำนวณเฉลี่ยต่อครั้งสูงสุด', value: avg.length ? num(perTime(total(avg[0]))) : 'N/A', unit: 'บาท/ครั้ง', note: avg.length ? names.get(avg[0]) : '', icon: 'fa-receipt', color: 2 },
      { label: 'โรงพยาบาลที่แสดง', value: num(ranked.length), unit: 'แห่ง', note: x.fy.a.size + ' กองทุน', icon: 'fa-hospital', color: 1 }
    ]) + x.nav + '<div class="main-grid">' +
      card('col-12 c-blue', 'โปรไฟล์กองทุนของแต่ละโรงพยาบาล: ' + METRICS[m], x.sub + (m === 'rate' ? ' · 5 กองทุนที่ยอดคำนวณสูงสุด' : ' · แถบสี = สัดส่วนหมวด · รายการ = 5 กองทุนแรก') + ' · กดชื่อกองทุนเพื่อเจาะรายละเอียด',
        (m === 'rate' ? '' : '<div class="tmap-key">' + x.cats.map(function (c) { return '<span><i style="background:' + catShade(c) + '"></i>' + esc(c) + '</span>'; }).join('') + '</div>') + '<div class="fp-grid">' + ranked.map(profile).join('') + '</div>' + analysis([
          most && 'ใช้กองทุนหลากหลายที่สุด: ' + esc(names.get(most[0])) + ' ' + most[1] + ' กองทุน',
          lead && esc(names.get(lead)) + ' สูงสุด ' + say(val(total(lead))) + (m === 'rate' ? '' : ' คิดเป็น ' + pct(x.share(total(lead), x.total)) + ' ของทั้งหมด'),
          topPer(ranked, total, function (u) { return names.get(u); })
        ]) + table('โปรไฟล์โรงพยาบาล', [{ h: 'หน่วยบริการ' }, { h: 'จำนวนกองทุน', num: 1, f: num }, { h: 'ครั้ง', num: 1, f: num }, { h: METRICS[m], num: 1, f: fmtFull }].concat(x.cats.map(function (c) { return { h: (m === 'rate' ? 'ร้อยละออก ' : 'สัดส่วน ') + c, num: 1, f: pct }; }), x.pair.length < 2 ? [] : [{ h: x.pairText, num: 1, f: fmtDelta }]),
          ranked.map(function (u, i) { return [names.get(u), diverse[i][1], total(u).times, val(total(u))].concat(x.cats.map(function (c) { return x.share(x.cu.cell(c, u), total(u)); }), x.pair.length < 2 ? [] : [chg(u)]); }))) +
      card('col-6 c-orange', (m === 'rate' ? 'ร้อยละออกตามหมวด' : 'โครงสร้างหมวดกองทุน (100%)') + ' รายโรงพยาบาล', x.sub, canvas('c1', 420)) +
      card('col-6 c-green', 'โรงพยาบาลเทียบรายปี: ' + METRICS[m], x.sub, canvas('c2', 420)) +
      card('col-6 c-purple', 'ยอดคำนวณเฉลี่ยต่อครั้ง รายโรงพยาบาล', x.sub, canvas('c3', 380)) +
      card('col-6 c-pink', (m === 'rate' ? '5 กองทุนยอดคำนวณสูงสุด' : '5 กองทุนแรก') + ' เทียบรายโรงพยาบาล: ' + METRICS[m], x.sub, canvas('c4', 380)) +
      card('col-12 c-blue', 'ความเข้มกองทุน × โรงพยาบาล: ' + METRICS[m], x.sub + (m === 'rate' ? ' · สีเข้ม = ร้อยละออกสูง' : ' · ตัวเล็ก = สัดส่วนในโรงพยาบาลนั้น · สีเข้ม = สัดส่วนสูง') + x.countText(),
        analysis(x.units.map(function (u) {
          var k = topFunds.filter(function (n) { return val(x.fu.cell(n, u[0])) != null; }).sort(function (a, b) { return val(x.fu.cell(b, u[0])) - val(x.fu.cell(a, u[0])); });
          if (!k.length) return null;
          return m === 'rate' ? esc(u[1]) + ': ร้อยละออก 100% ' + k.filter(function (n) { return val(x.fu.cell(n, u[0])) >= 99.95; }).length + ' จาก ' + k.length + ' กองทุนที่มีข้อมูล' : esc(u[1]) + ': ' + esc(k[0]) + ' สูงสุด ' + say(val(x.fu.cell(k[0], u[0]))) + ' คิดเป็น ' + pct(x.share(x.fu.cell(k[0], u[0]), total(u[0]))) + ' ของโรงพยาบาลนี้';
        })) + table('ทุกกองทุน×โรงพยาบาล', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(x.units.map(function (u) {
          var part = function (v) { return m === 'rate' ? v : val(total(u[0])) ? v / val(total(u[0])) * 100 : 0; };
          return { h: u[1], num: 1, html: 1, f: function (v) { return '<b>' + fmtShort(v) + '</b>' + (m === 'rate' ? '' : '<small class="hp">' + pct(part(v)) + '</small>'); }, tint: function (v) { return [unitColor(u[0]), Math.sqrt(Math.min(1, part(v) / (m === 'rate' ? 100 : 60)))]; } };
        }), [{ h: 'รวม', num: 1, f: fmtShort }]), topFunds.map(function (n) { return [n].concat(x.units.map(function (u) { return val(x.fu.cell(n, u[0])); }), [val(x.fy.a.get(n))]); }))) + '</div>';
    var everyFund = topFunds; topFunds = topFunds.filter(function (n) { return x.fy.a.has(n); });
    var labels = ranked.map(function (u) { return names.get(u); }), rate = m === 'rate';
    chart('c1', 'bar', labels, x.cats.map(function (c) { return Object.assign(bar(c, ranked.map(function (u) { return x.share(x.cu.cell(c, u), total(u)); }), catShade(c)), rate ? {} : { borderRadius: 0 }); }), {
      horizontal: true, stacked: !rate, max: 100, fmt: pct, full: pct
    });
    chart('c2', 'bar', labels, x.ys.map(function (y) { return bar('ปี ' + y, ranked.map(function (u) { return val(x.uy.cell(u, y)); }), yearColor(y)); }), { log: isLog() });
    perTimeChart('c3', avg, total, names, x.total);
    chart('c4', 'bar', topFunds.slice(0, 5), x.units.map(function (u) { return bar(u[1], topFunds.slice(0, 5).map(function (n) { return val(x.fu.cell(n, u[0])); }), unitColor(u[0])); }), { cut: 22, log: isLog(), data: grid('กองทุนย่อย', everyFund, x.units.map(function (u) { return [u[1], fmtFull, function (n) { return val(x.fu.cell(n, u[0])); }]; })) });
  }
  function perTimeChart(id, list, get, names, whole) {
    var f = function (v) { return num(v); }, mean = perTime(whole);
    chart(id, 'bar', list.map(function (u) { return names.get(u); }), [bar('บาท/ครั้ง', list.map(function (u) { return perTime(get(u)); }), list.map(unitColor))].concat(mean == null || list.length < 2 ? [] : [{ label: 'ค่าเฉลี่ยรวม ' + num(mean) + ' บาท/ครั้ง', type: 'line', data: list.map(function () { return mean; }), borderColor: '#0F172A', backgroundColor: '#0F172A', borderDash: [6, 5], borderWidth: 2, pointRadius: 0, numbers: false }]), { fmt: f, full: function (v) { return baht(v) + ' บาท/ครั้ง'; }, tweak: function (cfg) {
      cfg.options.plugins.legend.labels = { generateLabels: function (c) { return Chart.defaults.plugins.legend.labels.generateLabels(c).slice(1).map(function (l) { l.lineDash = []; return l; }); }, boxHeight: 3 };
    } });
  }

  /* ---------- กองทุนย่อย: เจาะรายกองทุน ---------- */
  function fundOne(x) {
    var m = x.m, n = O.fund, names = new Map(units2()), rows = x.rows.filter(function (r) { return r[3] === n; }), t = x.fy.a.get(n), uy = C.pivot(rows, x.by.unit, x.by.year, C.addF), ranked = C.rank(uy.a, m);
    var pos = x.names.indexOf(n) + 1, d = x.change(x.fy.cell(n, x.pair[1]), x.fy.cell(n, x.pair[0])), codes = C.uniq(rows.map(function (r) { return r[4]; })), rate = m === 'rate';
    var avg = ranked.filter(function (u) { return perTime(uy.a.get(u)) != null; }).sort(function (a, b) { return perTime(uy.a.get(b)) - perTime(uy.a.get(a)); });
    var list = Array.from(x.fy.a.keys()).sort(function (a, b) { return (val(x.fy.a.get(b)) || 0) - (val(x.fy.a.get(a)) || 0); });
    var none = x.units.filter(function (u) { return !uy.a.has(u[0]); });
    view.innerHTML = hero('เจาะรายกองทุน', n, [
      fact(METRICS[m], val(t), m, 'อันดับ ' + (pos || 'N/A') + ' จาก ' + x.fy.a.size + ' กองทุน' + (rate ? '' : ' · ' + pct(x.share(t, x.total)) + ' ของทั้งหมด'), 'fa-sack-dollar', 0),
      fact('จำนวนครั้งบริการ', t.times, 'times', 'หมวด' + x.catName(n) + ' · รหัส ' + codes.slice(0, 3).join(', ') + (codes.length > 3 ? '…' : ''), 'fa-hospital-user', 2),
      claim() ? perTimeBox(t, 'เฉลี่ยทุกกองทุน ' + num(perTime(x.total)) + ' บาท/ครั้ง') : { label: 'ร้อยละออก Statement', value: C.rate(t) == null ? 'N/A' : num(C.rate(t), 1), unit: '%', note: 'ไม่ออก ' + short(t.pending) + ' บาท', icon: 'fa-circle-check', color: 4 },
      { label: 'เปลี่ยนแปลง', value: d == null ? 'N/A' : fmtDelta(d), unit: '', note: x.pairText, icon: 'fa-scale-balanced', color: 3 }
    ]) + x.nav + '<div class="filterbar pick"><label><i class="fa-solid fa-magnifying-glass-chart"></i> เลือกกองทุน <select id="oFund">' + options(list.map(function (k, i) { return [k, (i + 1) + '. ' + k]; }), n) + '</select></label><button type="button" class="btn btn-soft" id="oPrev"' + (list.indexOf(n) < 1 ? ' disabled' : '') + '><i class="fa-solid fa-chevron-left"></i> ก่อนหน้า</button><button type="button" class="btn btn-soft" id="oNext"' + (list.indexOf(n) >= list.length - 1 ? ' disabled' : '') + '>ถัดไป <i class="fa-solid fa-chevron-right"></i></button></div><div class="main-grid">' +
      card('col-6 c-blue', 'รายโรงพยาบาล: ' + METRICS[m], n + ' · ' + x.sub, canvas('c1', 360) + analysis([
        ranked.length > 0 && esc(names.get(ranked[0])) + ' สูงสุด ' + say(val(uy.a.get(ranked[0]))) + (rate || !val(t) ? '' : ' คิดเป็น ' + pct(x.share(uy.a.get(ranked[0]), t)) + ' ของกองทุนนี้'),
        none.length > 0 && 'ไม่มีข้อมูลกองทุนนี้: ' + esc(none.map(function (u) { return u[1]; }).join(', '))
      ])) +
      card('col-6 c-orange', rate ? 'ร้อยละออกรายปี' : 'รายปี แยกโรงพยาบาล: ' + METRICS[m], n + ' · ' + x.sub, canvas('c2', 360) + analysis(x.ys.slice(1).map(function (y) {
        var w = prevYear(x.ys, y), a = x.fy.cell(n, y), b = x.fy.cell(n, w), miss = [w, y].filter(function (k) { return haveMonths(k) < 12; }); if (miss.length) return miss.map(function (k) { return 'ปี ' + k + ' มีข้อมูล ' + haveMonths(k) + ' เดือน'; }).join(' · ') + ' จึงไม่เทียบทั้งปี ' + y + ' กับ ' + w;
        var c = C.delta(val(a), val(b), m); return c == null ? null : 'ปี ' + y + ' เทียบ ' + w + ': ' + fmtDelta(c);
      }))) +
      card('col-6 c-pink', rate ? 'ยอดคำนวณรายโรงพยาบาล' : 'สัดส่วนรายโรงพยาบาล: ' + METRICS[m], n + ' · ' + x.sub, canvas('c3', 360)) +
      card('col-6 c-purple', 'ยอดคำนวณเฉลี่ยต่อครั้ง รายโรงพยาบาล', n + ' · ' + x.sub, canvas('c4', 360)) +
      card('col-12 c-green', 'ตารางกองทุน: ' + n, x.sub, analysis([
        'รวม ' + say(val(t)) + ' จาก ' + num(t.times) + ' ครั้ง ใน ' + ranked.length + ' หน่วยบริการ', topPer(ranked, function (u) { return uy.a.get(u); }, function (u) { return names.get(u); }), topTimes(ranked, function (u) { return uy.a.get(u); }, function (u) { return names.get(u); })
      ]) + table('รายกองทุน', [{ h: 'หน่วยบริการ' }].concat(x.ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; }), [{ h: 'ครั้ง', num: 1, f: num }, { h: 'เฉลี่ย/ครั้ง', num: 1, f: baht }], moneyCols()),
        ranked.map(function (u) { var a = uy.a.get(u); return [names.get(u)].concat(x.ys.map(function (y) { return val(uy.cell(u, y)); }), [a.times, perTime(a)], money(a, t)); }),
        ['รวม'].concat(x.ys.map(function (y) { return val(x.fy.cell(n, y)); }), [t.times, perTime(t)], money(t, t)))) + '</div>';
    var labels = ranked.map(function (u) { return names.get(u); });
    chart('c1', 'bar', labels, [bar(METRICS[m], ranked.map(function (u) { return val(uy.a.get(u)); }), ranked.map(unitColor))], { horizontal: true, log: isLog() });
    if (rate) chart('c2', 'bar', x.ys.map(String), [bar(METRICS[m], x.ys.map(function (y) { return val(x.fy.cell(n, y)); }), x.ys.map(yearColor))], { max: 100 });
    else chart('c2', 'bar', x.ys.map(String), ranked.map(function (u) { return Object.assign(bar(names.get(u), x.ys.map(function (y) { return val(uy.cell(u, y)); }), unitColor(u)), { borderRadius: 0 }); }), { stacked: true });
    if (rate) chart('c3', 'bar', labels, [bar('ยอดคำนวณ', ranked.map(function (u) { return uy.a.get(u).calc; }), ranked.map(unitColor))], { fmt: short, full: baht });
    else doughnut('c3', new Map(ranked.map(function (u) { return [names.get(u), uy.a.get(u)]; })), labels, function (i) { return unitColor(ranked[i]); });
    perTimeChart('c4', avg, function (u) { return uy.a.get(u); }, names, t);
    var go = function (k) { O.fund = k; render(); };
    $('oFund').onchange = function () { go(this.value); };
    $('oPrev').onclick = function () { go(list[list.indexOf(n) - 1]); }; $('oNext').onclick = function () { go(list[list.indexOf(n) + 1]); };
  }

  /* ---------- กองทุนย่อย: เปรียบเทียบกองทุน ---------- */
  var CMP_AUTO = 'all', MANY = 10;
  /* สีผูกกับกองทุนที่เลือกอยู่ เพิ่มหรือถอดกองทุนอื่นแล้วสีไม่เปลี่ยน */
  function cmpColors(list) {
    var old = O.slot, used = {}; O.slot = {};
    list.forEach(function (n) { if (old[n] != null) { O.slot[n] = old[n]; used[old[n]] = 1; } });
    list.forEach(function (n) { if (O.slot[n] == null) { var i = 0; while (used[i]) i++; O.slot[n] = i; used[i] = 1; } });
    return function (n) { return COLORS[O.slot[n]]; };
  }
  function fundCompare(x) {
    var m = x.m, rate = m === 'rate', ys = x.ys, all = Array.from(x.fy.a.keys()).sort(function (a, b) { return (val(x.fy.a.get(b)) || 0) - (val(x.fy.a.get(a)) || 0); });
    var chosen = all.filter(function (n) { return O.cmp.indexOf(n) >= 0; }), whole100 = O.cmpN === 'all';
    if (!whole100 && !O.cmpN && !chosen.length) O.cmpN = CMP_AUTO;
    var list = whole100 ? all : O.cmpN ? all.slice(0, O.cmpN) : chosen, rowsOf = whole100 ? x.every(list) : list, many = list.length > MANY, lead10 = list.slice(0, MANY), slotColor = cmpColors(lead10), shades = {};
    /* เกิน 10 กองทุนสีจะซ้ำจนแยกไม่ออก จึงใช้สีตามหมวดกองทุนแทน */
    var color = function (n) { return !many ? slotColor(n) : shades[n] || (shades[n] = catShade(x.catName(n))); }, hue = many ? ' · สีตามหมวดกองทุน' : '';
    var allYears = C.years(D), names = new Map(units2()), months = {}, rank = {}, count = {};
    ys.forEach(function (y) {
      months[y] = haveMonths(y);
      var order = all.filter(function (n) { return val(x.fy.cell(n, y)) != null; }).sort(function (a, b) { return val(x.fy.cell(b, y)) - val(x.fy.cell(a, y)); });
      rank[y] = new Map(order.map(function (n, i) { return [n, i + 1]; })); count[y] = order.length;
    });
    var v = function (n, y) { return val(x.fy.cell(n, y)); }, whole = function (y) { return x.fy.b.get(y); };
    var perMonth = function (n, y) { var a = v(n, y); return a == null ? null : rate ? a : months[y] ? a / months[y] : null; };
    var share = function (n, y) { var a = v(n, y); return a == null || rate || !val(whole(y)) ? null : a / val(whole(y)) * 100; };
    /* ปีที่ใช้เทียบ: ก. เทียบกองทุนกันเองในปีเดียว · ข. เทียบกองทุนเดิมระหว่างสองปี */
    var full = fullYears(ys), Y = ys.indexOf(O.cy) >= 0 ? O.cy : full.slice(-1)[0] || ys[ys.length - 1];
    /* ปีฐานหนึ่งปี เทียบกับทุกปีที่เหลือ · yt = ปีที่ใช้สรุปในการ์ด (ปีล่าสุดที่ข้อมูลครบ) */
    var base = ys.indexOf(O.base) >= 0 ? O.base : ys[0], others = ys.filter(function (y) { return y !== base; });
    var yt = others.filter(function (y) { return months[y] === months[base]; }).pop() || others[others.length - 1] || 0;
    var against = function (y) { return 'ปี ' + y + ' เทียบ ' + base; }, pairText = !yt ? 'ต้องเลือกตั้งแต่ 2 ปี' : against(yt);
    var uneven = rate ? [] : others.filter(function (y) { return months[y] !== months[base]; });
    var perNote = uneven.indexOf(yt) < 0 ? '' : ' (เฉลี่ยต่อเดือน)';
    var move = function (n, y) { return y ? C.delta(perMonth(n, y), perMonth(n, base), m) : null; };
    var chg = list.map(function (n) { return [n, move(n, yt)]; }).filter(function (d) { return d[1] != null; }).sort(function (a, b) { return b[1] - a[1]; });
    var drawn = !yt ? [] : chg.map(function (d) { return d[0]; }).concat(list.filter(function (n) { return move(n, yt) == null && others.some(function (y) { return move(n, y) != null; }); }));
    var up = chg[0] && chg[0][1] > 0 ? chg[0] : null, down = chg.length && chg[chg.length - 1][1] < 0 ? chg[chg.length - 1] : null;
    var picked = C.sum(x.rows.filter(function (r) { return list.indexOf(r[3]) >= 0; }), C.addF), byAvg = list.filter(function (n) { return perTime(x.fy.a.get(n)) != null; }).sort(function (a, b) { return perTime(x.fy.a.get(b)) - perTime(x.fy.a.get(a)); });
    var partial = ys.filter(function (y) { return months[y] < 12; }).map(function (y) { return 'ปี ' + y + ' มีข้อมูล ' + months[y] + ' เดือน'; }).join(' · ');
    var yl = function (y) { return 'ปี ' + y + (months[y] < 12 ? ' (' + months[y] + ' เดือน)' : ''); };
    var inY = list.filter(function (n) { return v(n, Y) != null; }).sort(function (a, b) { return v(b, Y) - v(a, Y); }), cellY = function (n) { return x.fy.cell(n, Y); }, uY = C.pivot(x.rows.filter(function (r) { return r[0] === Y; }), x.by.name, x.by.unit, C.addF);
    var avgY = inY.filter(function (n) { return perTime(cellY(n)) != null; }).sort(function (a, b) { return perTime(cellY(b)) - perTime(cellY(a)); }), one = Math.max(320, 90 + inY.length * (many ? 30 : 36)), yo = ys.map(function (y) { return [y, yl(y)]; });
    var head = function (k, title, note, ctl) { return '<div class="cmp-head col-12"><b>' + k + '</b><div><h3>' + title + '</h3><span>' + note + '</span></div><div class="cmp-ctl">' + ctl + '</div></div>'; };
    var tall = Math.max(340, 90 + list.length * (many ? Math.max(34, 10 + ys.length * 15) : 14 + ys.length * 20)), sub = x.sub + (partial ? ' · ' + partial : ''), first = list[0];
    var tallU = Math.max(340, 90 + list.length * (many ? Math.max(34, 10 + x.units.length * 14) : 14 + x.units.length * 19)), hu = C.pivot(x.rows.filter(function (r) { return list.indexOf(r[3]) >= 0; }), x.by.unit, x.by.year, C.addF);
    var bestUnit = function (n) { var u = x.units.filter(function (k) { return val(x.fu.cell(n, k[0])) != null; }).sort(function (p, q) { return val(x.fu.cell(n, q[0])) - val(x.fu.cell(n, p[0])); })[0]; return u && val(x.fu.cell(n, u[0])) > 0 ? u[0] : null; };
    var hm = rate ? 'calc' : m, hv = function (t) { return C.value(t, hm); };
    var moved = function (y1, y0) { return list.filter(function (n) { return rank[y1].has(n) && rank[y0].has(n) && rank[y1].get(n) !== rank[y0].get(n); }).sort(function (a, b) { return Math.abs(rank[y1].get(b) - rank[y0].get(b)) - Math.abs(rank[y1].get(a) - rank[y0].get(a)); }).map(function (n) { return esc(n) + ' อันดับ ' + rank[y0].get(n) + ' → ' + rank[y1].get(n); }); };
    var moves = !yt ? [] : moved(yt, base);
    /* ส่วนอ่านง่าย: ตาราง 3 ปี · ตารางระหว่างโรงพยาบาล · เจาะทีละกองทุน (สีและแถบเทียบกันภายในแถว) */
    var HY = ys.indexOf(O.hy) >= 0 ? O.hy : 0, hyText = HY ? yl(HY) : 'รวม ' + ys.length + ' ปี', hRows = HY ? x.rows.filter(function (r) { return r[0] === HY; }) : x.rows;
    var fuH = C.pivot(hRows, x.by.name, x.by.unit, C.addF), uAll = C.group(hRows.filter(function (r) { return list.indexOf(r[3]) >= 0; }), x.by.unit, C.addF);
    var hf = list.indexOf(O.hf) >= 0 ? O.hf : list[0], one1 = C.pivot(x.rows.filter(function (r) { return r[3] === hf; }), x.by.unit, x.by.year, C.addF), oneU = x.units.filter(function (u) { return one1.a.has(u[0]); });
    var rowMax = function (r, from, to) { return Math.max.apply(null, r.slice(from, to).map(function (a) { return a || 0; })); };
    var cellBar = function (from, to, colorAt) { return function (a, r) { var top = rowMax(r, from, to); return '<span class="cb' + (top > 0 && a === top ? ' hi' : '') + '"><b>' + fmtShort(a) + '</b><i style="width:' + (top > 0 && a > 0 ? Math.max(2, a / top * 100) : 0).toFixed(0) + '%;background:' + colorAt + '"></i></span>'; }; };
    var pill = function (a) { var word = a > 0 ? 'เพิ่ม' : a < 0 ? 'ลด' : 'เท่าเดิม', c = a > 0 ? 'up' : a < 0 ? 'dn' : ''; return '<span class="pill ' + c + '">' + (a > 0 ? '▲ ' : a < 0 ? '▼ ' : '') + word + (a ? ' ' + num(Math.abs(a), 1) + (rate ? ' จุด' : '%') : '') + '</span>'; };
    var upN = chg.filter(function (d) { return d[1] > 0; }).length, dnN = chg.filter(function (d) { return d[1] < 0; }).length;
    var winner = function (n) { var best = null; x.units.forEach(function (u) { var a = val(fuH.cell(n, u[0])); if (a > 0 && (!best || a > best[1])) best = [u[0], a]; }); return best && best[0]; };
    var wins = x.units.map(function (u) { return [u[0], list.filter(function (n) { return winner(n) === u[0]; }).length]; }).filter(function (d) { return d[1]; }).sort(function (a, b) { return b[1] - a[1]; });
    var hosps = C.rank(hu.a, m), hTop = C.rank(uAll, m), yearSum = function (y) { return hu.b.get(y); };
    var hList = rowsOf.slice().sort(function (a, b) { var p = val(fuH.a.get(a)), k = val(fuH.a.get(b)); return (k == null ? -1 : k) - (p == null ? -1 : p); });
    var oneTop = oneU.filter(function (u) { return val(one1.a.get(u[0])) != null; }).sort(function (a, b) { return val(one1.a.get(b[0])) - val(one1.a.get(a[0])); });
    /* มุมมองผู้บริหาร: ยอดเทียบเป็นเฉลี่ยต่อเดือนเมื่อสองปีมีจำนวนเดือนไม่เท่ากัน */
    var perM = function (t, y) { var a = val(t); return a == null ? null : rate || !perNote ? a : a / months[y]; }, exec = O.who === 'exec';
    var gap = function (n) { var a = perM(x.fy.cell(n, base), base), c = perM(x.fy.cell(n, yt), yt); return !yt || (a == null && c == null) || (rate && (a == null || c == null)) ? null : (c || 0) - (a || 0); };
    var gaps = list.map(function (n) { return [n, gap(n)]; }).filter(function (d) { return d[1]; }).sort(function (a, b) { return b[1] - a[1]; }), gUp = gaps.filter(function (d) { return d[1] > 0; }).slice(0, 5), gDn = gaps.filter(function (d) { return d[1] < 0; }).slice(-5), gAll = gUp.concat(gDn);
    var signedText = function (a) { return (a > 0 ? '+' : '') + (rate ? num(a, 1) + ' จุด' : fmtShort(a)); }, perWord = perNote ? 'ต่อเดือน' : '', signedFull = function (a) { return (a > 0 ? '+' : '') + (rate ? num(a, 1) + ' จุดร้อยละ' : say(a)); };
    var unitMove = function (u) { return !yt ? null : C.delta(perM(hu.cell(u, yt), yt), perM(hu.cell(u, base), base), m); }, sumMove = !yt ? null : C.delta(perM(yearSum(yt), yt), perM(yearSum(base), base), m);
    var restOf = list.slice(10), restBy = C.group(x.rows.filter(function (r) { return restOf.indexOf(r[3]) >= 0; }), x.by.year, C.addF), topTen = C.sum(x.rows.filter(function (r) { return lead10.indexOf(r[3]) >= 0; }), C.addF);
    var gapBox = function (label, d, icon, color) { var q = d ? parts(Math.abs(d[1]), m) : ['N/A', '']; return { label: label, value: (d ? d[1] > 0 ? '+' : '-' : '') + q[0], unit: q[1] + (d ? perWord : ''), note: d ? d[0] + ' · ' + pairText : pairText, icon: icon, color: color }; };
    var fact1 = function (icon, title, text) { return text && '<li><i class="fa-solid ' + icon + '"></i><div><b>' + title + '</b><span>' + text + '</span></div></li>'; };
    var boss = !exec ? '' : card('col-12 c-blue boss-card', 'สรุปสำคัญสำหรับผู้บริหาร', sub, '<ul class="boss">' + [
        fact1('fa-sack-dollar', 'ยอดรวม', ys.map(function (y) { return yl(y) + ' <strong>' + say(val(yearSum(y))) + '</strong>'; }).join(' · ') + (sumMove == null ? '' : '<br>' + pairText + perNote + ' ' + pill(sumMove)) + (!yt || !chg.length ? '' : '<br>เพิ่มขึ้น ' + upN + ' กองทุน · ลดลง ' + dnN + ' กองทุน')),
        fact1('fa-hospital', 'โรงพยาบาล', hu.a.size > 1 && esc(names.get(hosps[0])) + ' สูงสุด <strong>' + say(val(hu.a.get(hosps[0]))) + '</strong><br>' + esc(names.get(hosps[hosps.length - 1])) + ' ต่ำสุด <strong>' + say(val(hu.a.get(hosps[hosps.length - 1]))) + '</strong>'),
        fact1('fa-trophy', 'กองทุนใหญ่ที่สุด', first && esc(first) + ' <strong>' + say(val(x.fy.a.get(first))) + '</strong>' + (rate ? '' : ' คิดเป็น ' + pct(x.share(x.fy.a.get(first), picked))) + (rate || list.length <= 10 ? '' : '<br>10 กองทุนแรกรวมกัน ' + pct(x.share(topTen, picked)) + ' จาก ' + list.length + ' กองทุน'))
      ].filter(Boolean).join('') + '</ul>') +
      card('col-12 c-green', 'โรงพยาบาล เทียบ ' + ys.length + ' ปี: ' + METRICS[m], sub, canvas('m1', 380) + analysis([
        hosps.length > 1 && yt > 0 && 'ทั้งหมด ' + hosps.length + ' แห่ง ' + pairText + perNote + ': เพิ่มขึ้น ' + hosps.filter(function (u) { return unitMove(u) > 0; }).length + ' แห่ง · ลดลง ' + hosps.filter(function (u) { return unitMove(u) < 0; }).length + ' แห่ง',
        ys.map(function (y) { var k = topBy(hosps, function (u) { return val(hu.cell(u, y)); }); return k && yl(y) + ' สูงสุด ' + esc(names.get(k)) + ' ' + say(val(hu.cell(k, y))); }).filter(Boolean).join(' · ')
      ]) + table('โรงพยาบาลเทียบรายปี', [{ h: 'หน่วยบริการ' }].concat(ys.map(function (y) { return { h: yl(y), num: 1, html: 1, row: cellBar(1, 1 + ys.length, yearColor(y)) }; }), !yt ? [] : [{ h: against(yt) + perNote, num: 1, html: 1, f: pill }], rate ? [] : [{ h: 'สัดส่วนรวม', num: 1, f: pct }]),
        hosps.map(function (u) { return [names.get(u)].concat(ys.map(function (y) { return val(hu.cell(u, y)); }), !yt ? [] : [unitMove(u)], rate ? [] : [x.share(hu.a.get(u), picked)]); }))) +
      card('col-6 c-orange', rate ? 'ร้อยละออก Statement รวม แต่ละปี' : 'เฉลี่ยต่อเดือน แต่ละปี: ' + METRICS[m], x.sub + (rate ? '' : ' · ยอดของปีหารด้วยจำนวนเดือนที่มีข้อมูล จึงเทียบกันได้'), canvas('m2', 340)) +
      card('col-6 c-pink', '5 กองทุนที่เพิ่มและลดมากที่สุด', !yt ? pairText : pairText + (perNote ? ' (เฉลี่ยต่อเดือน)' : '') + (rate ? '' : ' · ปีที่ไม่มีข้อมูลคิดเป็น 0'), gAll.length ? canvas('m3', 340) + analysis([
        gUp.length > 0 && 'เพิ่มขึ้นมากที่สุด: ' + esc(gUp[0][0]) + ' ' + signedFull(gUp[0][1]) + perWord, gDn.length > 0 && 'ลดลงมากที่สุด: ' + esc(gDn[gDn.length - 1][0]) + ' ' + signedFull(gDn[gDn.length - 1][1]) + perWord
      ]) : '<div class="state-box">N/A ' + (!yt ? pairText : 'ไม่มีข้อมูลให้เทียบ') + '</div>') +
      card('col-12 c-purple', (list.length > 10 ? '10 กองทุนแรก' : list.length + ' กองทุน') + ' เทียบ ' + ys.length + ' ปี: ' + METRICS[m], sub, analysis([
        list.length > 10 && !rate && '10 กองทุนแรกคิดเป็น ' + pct(x.share(topTen, picked)) + ' ของยอดที่เทียบ อีก ' + restOf.length + ' กองทุนรวมกัน ' + pct(100 - x.share(topTen, picked)),
        'ดูครบทุกกองทุนได้ที่มุมมองผู้ปฏิบัติงาน'
      ]) + table('กองทุนหลักเทียบรายปี', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(ys.map(function (y) { return { h: yl(y), num: 1, html: 1, row: cellBar(1, 1 + ys.length, yearColor(y)) }; }), !yt ? [] : [{ h: against(yt) + perNote, num: 1, html: 1, f: pill }]),
        lead10.map(function (n) { return [n].concat(ys.map(function (y) { return v(n, y); }), !yt ? [] : [move(n, yt)]); }).concat(!restOf.length ? [] : [['กองทุนอื่นรวมกัน (' + restOf.length + ' กองทุน)'].concat(ys.map(function (y) { return val(restBy.get(y)); }), !yt ? [] : [C.delta(perM(restBy.get(yt), yt), perM(restBy.get(base), base), m)])])));
    var easy = exec ? boss : head('1', 'แต่ละกองทุน เทียบ ' + ys.length + ' ปี', 'อ่านตามแถว: แถบยาวกว่า = มากกว่า · ตัวหนา = ปีที่มากที่สุดของกองทุนนั้น', !yt ? '' : '<label>เทียบกับปี <select id="oBase1">' + options(yo, base) + '</select></label>') +
      card('col-12 c-blue', METRICS[m] + ' ' + rowsOf.length + ' กองทุน เทียบ ' + ys.length + ' ปี', sub, analysis([
        ys.map(function (y) { return yl(y) + ' ' + say(val(yearSum(y))); }).join(' · '),
        yt > 0 && pairText + perNote + ': เพิ่มขึ้น ' + upN + ' กองทุน · ลดลง ' + dnN + ' กองทุน' + (list.length > chg.length ? ' · เทียบไม่ได้เพราะไม่มีข้อมูลครบสองปี ' + (list.length - chg.length) + ' กองทุน' : ''),
        up && 'เพิ่มขึ้นมากที่สุด: ' + esc(up[0]) + ' ' + fmtDelta(up[1]), down && 'ลดลงมากที่สุด: ' + esc(down[0]) + ' ' + fmtDelta(down[1])
      ]) + table('เทียบกองทุนรายปี', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(ys.map(function (y) { return { h: yl(y), num: 1, html: 1, row: cellBar(1, 1 + ys.length, yearColor(y)) }; }), !yt ? [] : [{ h: against(yt) + perNote, num: 1, html: 1, f: pill }]),
        rowsOf.map(function (n) { return [n].concat(ys.map(function (y) { return v(n, y); }), !yt ? [] : [move(n, yt)]); }))) +
      head('2', 'แต่ละกองทุน เทียบระหว่างโรงพยาบาล', 'อ่านตามแถว: ช่องสีเข้ม = โรงพยาบาลที่มากที่สุดของกองทุนนั้น', '<label>เลือกปี <select id="oHy">' + options([[0, 'รวมทุกปีที่เลือก']].concat(yo), HY) + '</select></label>') +
      card('col-12 c-green', METRICS[m] + ' ' + rowsOf.length + ' กองทุน เทียบ ' + x.units.length + ' โรงพยาบาล ' + hyText, unitText() + fundText(), analysis([
        hTop.length > 0 && 'รวมทุกกองทุนที่เทียบ: ' + esc(names.get(hTop[0])) + ' สูงสุด ' + say(val(uAll.get(hTop[0]))) + (hTop.length > 1 ? ' · ' + esc(names.get(hTop[hTop.length - 1])) + ' ต่ำสุด ' + say(val(uAll.get(hTop[hTop.length - 1]))) : ''),
        !rate && x.units.length > 1 && wins.length > 0 && 'จำนวนกองทุนที่แต่ละแห่งสูงสุด: ' + wins.map(function (d) { return esc(names.get(d[0])) + ' ' + d[1] + ' กองทุน'; }).join(' · '),
        x.units.length > 1 && 'มีข้อมูลเพียงโรงพยาบาลเดียว ' + list.filter(function (n) { return x.units.filter(function (u) { return fuH.cell(n, u[0]); }).length === 1; }).length + ' กองทุน'
      ]) + table('เทียบกองทุนรายโรงพยาบาล', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(x.units.map(function (u) { return { h: names.get(u[0]), num: 1, html: 1, row: function (a, r) { var top = rowMax(r, 1, 1 + x.units.length); return '<span class="cw' + (x.units.length > 1 && top > 0 && a === top ? ' hi' : '') + '">' + fmtShort(a) + '</span>'; } }; }), [{ h: 'รวม', num: 1, f: fmtShort }]),
        hList.map(function (n) { return [n].concat(x.units.map(function (u) { return val(fuH.cell(n, u[0])); }), [val(fuH.a.get(n))]); }),
        ['รวมกองทุนที่เทียบ'].concat(x.units.map(function (u) { return val(uAll.get(u[0])); }), [val(C.sum(hRows.filter(function (r) { return list.indexOf(r[3]) >= 0; }), C.addF))]))) +
      head('3', 'เจาะทีละกองทุน เทียบโรงพยาบาลและปี', 'เลือกกองทุนที่อยากดู', '<label>กองทุน <select id="oHf">' + options(list.map(function (n, i) { return [n, (i + 1) + '. ' + n]; }), hf) + '</select></label>') +
      card('col-6 c-orange', METRICS[m] + ': ' + hf, sub, canvas('e1', 400) + analysis([
        oneTop.length > 0 && esc(names.get(oneTop[0][0])) + ' สูงสุด ' + say(val(one1.a.get(oneTop[0][0]))) + (rate ? '' : ' คิดเป็น ' + pct(x.share(one1.a.get(oneTop[0][0]), x.fy.a.get(hf))) + ' ของกองทุนนี้') + ' (รวมปีที่เลือก)',
        oneU.length < x.units.length && 'ไม่มีข้อมูลกองทุนนี้: ' + esc(x.units.filter(function (u) { return !one1.a.has(u[0]); }).map(function (u) { return names.get(u[0]); }).join(', ')),
        yt > 0 && move(hf, yt) != null && pairText + perNote + ' รวมทุกแห่ง: ' + fmtDelta(move(hf, yt))
      ])) +
      card('col-6 c-purple', 'ยอดคำนวณเฉลี่ยต่อครั้ง: ' + hf, sub, canvas('e2', 400)) +
      '<div class="col-12 more"><button type="button" class="btn btn-soft" id="oMore" aria-expanded="' + !!O.more + '"><i class="fa-solid fa-chevron-' + (O.more ? 'up' : 'down') + '"></i> ' + (O.more ? 'ซ่อนกราฟละเอียด' : 'ดูกราฟละเอียดทุกมิติ') + '</button></div>';
    view.innerHTML = hero('เปรียบเทียบกองทุนย่อย', METRICS[m], [
      fact(list.length + ' กองทุนที่เปรียบเทียบ', val(picked), m, rate ? 'ทุกกองทุน ' + pct(C.rate(x.total)) : 'คิดเป็น ' + pct(x.share(picked, x.total)) + ' ของทุกกองทุน', 'fa-code-compare', 0),
      fact(SHORT[m] + 'สูงสุด', first ? val(x.fy.a.get(first)) : null, m, first || 'N/A', 'fa-trophy', 1),
      exec ? gapBox('เพิ่มขึ้นมากที่สุด', gUp[0], 'fa-arrow-trend-up', 2) : { label: 'เพิ่มขึ้นมากที่สุด', value: up ? fmtDelta(up[1]) : 'N/A', unit: '', note: up ? up[0] + ' · ' + pairText + perNote : !yt ? pairText : 'ไม่มีกองทุนที่เพิ่มขึ้น', icon: 'fa-arrow-trend-up', color: 2 },
      exec ? gapBox('ลดลงมากที่สุด', gDn[gDn.length - 1], 'fa-arrow-trend-down', 3) : { label: 'ลดลงมากที่สุด', value: down ? fmtDelta(down[1]) : 'N/A', unit: '', note: down ? down[0] + ' · ' + pairText + perNote : !yt ? pairText : 'ไม่มีกองทุนที่ลดลง', icon: 'fa-arrow-trend-down', color: 3 }
    ]) + x.nav + '<div class="who" role="group" aria-label="มุมมอง">' + [['exec', 'fa-user-tie', 'ผู้บริหาร', 'สรุปสั้น ดูภาพรวมเร็ว'], ['ops', 'fa-list-check', 'ผู้ปฏิบัติงาน', 'ครบทุกกองทุน ทุกโรงพยาบาล']].map(function (w) { var on = O.who === w[0]; return '<button type="button" data-who="' + w[0] + '" aria-pressed="' + on + '"' + (on ? ' class="active"' : '') + '><i class="fa-solid ' + w[1] + '"></i><span><b>' + w[2] + '</b><small>' + w[3] + '</small></span></button>'; }).join('') + '</div><div class="filterbar pick cmp"><label>เทียบครั้งละ <select id="oN">' + options(allYears.map(function (y, i) { return [i + 1, (i + 1) + ' ปี']; }), ys.length) + '</select></label><div class="yr" role="group" aria-label="ปีที่เปรียบเทียบ">' +
      allYears.map(function (y) { var on = inYears().indexOf(y) >= 0; return '<button type="button" data-yr="' + y + '" aria-pressed="' + on + '"' + (on ? ' class="active"' : '') + '>' + y + (haveMonths(y) < 12 ? ' (' + haveMonths(y) + ' เดือน)' : '') + '</button>'; }).join('') + '</div><div id="oUnits"></div><div class="yr" role="group" aria-label="จำนวนกองทุนที่เปรียบเทียบ">' + [[5, '5 กองทุนแรก'], [10, '10 กองทุนแรก'], ['all', 'ทุกกองทุน (' + all.length + ')']].map(function (q) { var on = O.cmpN === q[0]; return '<button type="button" data-top="' + q[0] + '" aria-pressed="' + on + '"' + (on ? ' class="active"' : '') + '>' + q[1] + '</button>'; }).join('') + '</div><div id="oCmp"></div><span class="cmp-note">' +
      (whole100 ? 'เปรียบเทียบทุกกองทุน ' + list.length + ' กองทุน' : 'เปรียบเทียบ ' + list.length + ' จาก ' + all.length + ' กองทุน') + ' · กดปีเพื่อเพิ่มหรือถอด</span></div><div class="main-grid">' + easy + (exec || !O.more ? '' :
      head('ก', 'เทียบกองทุนย่อยกันเอง ในปีที่เลือก', 'ดูว่าในปีเดียวกันกองทุนใดมากหรือน้อยกว่ากัน', '<label>ปีงบประมาณ <select id="oCy">' + options(yo, Y) + '</select></label>') +
      (!inY.length ? '<div class="state-box col-12">N/A ไม่มีข้อมูลกองทุนที่เลือกในปี ' + Y + '</div>' :
      card('col-6 c-blue', METRICS[m] + ' ' + yl(Y), unitText() + ' · เรียงจากมากไปน้อย' + hue, canvas('a1', one) + analysis([
        inY.length > 1 && !rate && v(inY[inY.length - 1], Y) > 0 && esc(inY[0]) + ' สูงสุด เป็น ' + num(v(inY[0], Y) / v(inY[1], Y), 1) + ' เท่าของอันดับสอง (' + esc(inY[1]) + ')',
        inY.length > 1 && rate && esc(inY[0]) + ' สูงกว่า ' + esc(inY[inY.length - 1]) + ' ' + num(v(inY[0], Y) - v(inY[inY.length - 1], Y), 1) + ' จุด'
      ])) +
      card('col-6 c-orange', (rate ? 'ยอดคำนวณ ' : 'สัดส่วนต่อยอดทุกกองทุน ') + yl(Y), unitText() + hue, canvas('a2', one)) +
      card('col-6 c-purple', 'ยอดคำนวณเฉลี่ยต่อครั้ง ' + yl(Y), unitText() + ' · เรียงจากมากไปน้อย' + hue, canvas('a3', one)) +
      card('col-6 c-pink', 'สัดส่วนโรงพยาบาลในแต่ละกองทุน ' + yl(Y) + ': ' + METRICS[hm], unitText(), canvas('a4', Math.max(360, 130 + inY.length * (many ? 38 : 46))))) +
      head('ข', 'เทียบกองทุนย่อยเดิม แต่ละปี', 'ดูว่ากองทุนเดียวกันเปลี่ยนไปอย่างไร กำลังเทียบ ' + ys.length + ' ปี: ' + ys.join(', ') + '', !yt ? '' : '<label>ปีฐานที่ใช้เทียบ <select id="oBase">' + options(yo, base) + '</select></label>') +
      card('col-6 c-blue', METRICS[m] + ' แต่ละกองทุน แยกตามปี', sub, canvas('c1', tall) + analysis(ys.map(function (y) {
        var a = list.filter(function (n) { return v(n, y) != null; }).sort(function (p, q) { return v(q, y) - v(p, y); })[0]; return a && yl(y) + ': ' + esc(a) + ' สูงสุด ' + say(v(a, y));
      }))) +
      card('col-6 c-orange', rate ? 'แนวโน้มร้อยละออก Statement' : 'แนวโน้มเฉลี่ยต่อเดือน: ' + METRICS[m], x.sub + (rate ? '' : ' · ยอดของปีหารด้วยจำนวนเดือนที่มีข้อมูล') + (many ? ' · แสดง 10 กองทุนแรก ตารางแสดงครบ' : ''), canvas('c2', many ? 560 : tall)) +
      (rate ? '' : card('col-6 c-purple', 'สัดส่วนต่อยอดทุกกองทุน แยกตามปี', x.sub + (many ? ' · แสดง 10 กองทุนแรก ที่เหลือรวมเป็นกองทุนอื่น' : ''), canvas('c3', Math.max(340, 130 + ys.length * 74)) + analysis(ys.map(function (y) {
        return yl(y) + (many ? ': 10 กองทุนแรกรวมกัน ' : ': กองทุนที่เลือกรวมกัน ') + pct(lead10.reduce(function (a, n) { return a + (share(n, y) || 0); }, 0));
      })))) +
      card(rate ? 'col-12 c-green' : 'col-6 c-green', 'การเปลี่ยนแปลง' + (rate ? ' (จุดร้อยละ)' : ' (ร้อยละ)') + ': ' + METRICS[m], (!yt ? pairText : 'เทียบกับปีฐาน ' + base + (uneven.length ? ' · ปี ' + uneven.join(', ') + ' ใช้ยอดเฉลี่ยต่อเดือนเพราะจำนวนเดือนไม่เท่ากัน' : '')) + ' · ' + unitText(), (drawn.length ? canvas('c4', Math.max(340, 100 + drawn.length * (many ? Math.max(34, 10 + others.length * 15) : 16 + others.length * 20))) : '<div class="state-box">N/A ' + (!yt ? pairText : 'ไม่มีข้อมูลให้เทียบ') + '</div>') + analysis([
        moves.length > 0 && 'อันดับที่เปลี่ยน' + (moves.length > MANY ? 'มากที่สุด ' : ' ') + pairText + ': ' + (moves.length > MANY ? moves.slice(0, 5).join(', ') + ' และอีก ' + (moves.length - 5) + ' กองทุน' : moves.join(', ')), yt > 0 && !moves.length && 'อันดับของกองทุนที่เลือกไม่เปลี่ยน ' + pairText
      ])) +
      (m === 'times' ? '' : card('col-6 c-pink', 'จำนวนครั้งบริการ แยกตามปี', sub, canvas('c5', tall))) +
      card((m === 'times' ? 'col-12' : 'col-6') + ' c-purple', 'ยอดคำนวณเฉลี่ยต่อครั้ง แยกตามปี', sub, canvas('c6', tall) + analysis([
        byAvg.length > 1 && esc(byAvg[0]) + ' สูงสุด ' + num(perTime(x.fy.a.get(byAvg[0]))) + ' บาท/ครั้ง · ' + esc(byAvg[byAvg.length - 1]) + ' ต่ำสุด ' + num(perTime(x.fy.a.get(byAvg[byAvg.length - 1]))) + ' บาท/ครั้ง (รวมทุกปีที่เลือก)'
      ])) +
      head('ค', 'เทียบกองทุนย่อย ระหว่างหน่วยบริการ', 'กำลังเทียบ ' + x.units.length + ' หน่วยบริการ · ' + yearText(), '') +
      card('col-6 c-blue', METRICS[m] + ' แต่ละกองทุน แยกหน่วยบริการ', sub, canvas('h1', tallU) + analysis(x.units.length < 2 ? [] : many ? Array.from(x.units.map(function (u) { return [u[0], list.filter(function (n) { return bestUnit(n) === u[0]; }).length]; }).filter(function (d) { return d[1]; }).sort(function (a, b) { return b[1] - a[1]; }), function (d) {
        return esc(names.get(d[0])) + ' สูงสุดใน ' + d[1] + ' กองทุน';
      }) : list.map(function (n) {
        var u = bestUnit(n); return u && esc(n) + ': ' + esc(names.get(u)) + ' สูงสุด ' + say(val(x.fu.cell(n, u)));
      }))) +
      card('col-6 c-pink', 'ยอดคำนวณเฉลี่ยต่อครั้ง แยกหน่วยบริการ', sub, canvas('h2', tallU)) +
      card('col-12 c-orange', 'รวมกองทุนที่เลือก แต่ละหน่วยบริการ แยกตามปี: ' + METRICS[m], sub, canvas('h3', 400) +
        table('กองทุนแยกหน่วยบริการ', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(x.units.map(function (u) { return { h: names.get(u[0]), num: 1, f: fmtFull, heat: 1 }; }), [{ h: 'รวม', num: 1, f: fmtFull }]),
          rowsOf.map(function (n) { return [n].concat(x.units.map(function (u) { return val(x.fu.cell(n, u[0])); }), [val(x.fy.a.get(n))]); }),
          ['รวมกองทุนที่เลือก'].concat(x.units.map(function (u) { return val(hu.a.get(u[0])); }), [val(picked)]))) +
      head('ง', 'ตารางสรุป', 'ทุกกองทุน ปี และหน่วยบริการที่เลือก' + (whole100 ? x.countText() : ''), '') +
      card('col-12 c-green', 'ตารางเทียบรายปี: ' + METRICS[m], sub + ' · อันดับนับจากทุกกองทุนในปีนั้น', analysis(ys.map(function (y) { var k = list.filter(function (n) { return rank[y].get(n) === 1; })[0]; return yl(y) + ': ' + (k ? 'อันดับ 1 ' + esc(k) + ' ' + say(v(k, y)) + ' · ' : '') + 'มีข้อมูล ' + count[y] + ' กองทุน'; })) + table('เปรียบเทียบกองทุน', [{ h: 'กองทุนย่อย', wrap: 1 }].concat(
        ys.map(function (y) { return { h: yl(y), num: 1, f: fmtFull, heat: 1 }; }), ys.map(function (y) { return { h: 'อันดับปี ' + y, num: 1, f: num }; }), others.map(function (y) { return { h: against(y) + (uneven.indexOf(y) < 0 ? '' : ' (ต่อเดือน)'), num: 1, f: fmtDelta }; })),
        rowsOf.map(function (n) { return [n].concat(ys.map(function (y) { return v(n, y); }), ys.map(function (y) { return rank[y].has(n) ? rank[y].get(n) : null; }), others.map(function (y) { return move(n, y); })); }))) +
      card('col-12 c-orange', 'ตารางทุกมิติ รายกองทุนรายปี', sub, analysis(ys.map(function (y) { var t = yearSum(y); return t && yl(y) + ': ' + num(t.times) + ' ครั้ง เฉลี่ย ' + num(perTime(t)) + ' บาท/ครั้ง (รวมกองทุนที่เทียบ)'; })) + table('เปรียบเทียบทุกมิติ', [{ h: 'กองทุนย่อย', wrap: 1 }, { h: 'ปีงบประมาณ' }, { h: 'เดือนที่มีข้อมูล', num: 1, f: num }].concat(rate ? [] : [{ h: 'เฉลี่ยต่อเดือน', num: 1, f: m === 'times' ? function (a) { return num(a, 1); } : baht }, { h: 'สัดส่วนในปี', num: 1, f: pct }], [{ h: 'อันดับ', num: 1, f: num }, { h: 'ครั้ง', num: 1, f: num }, { h: 'เฉลี่ย/ครั้ง', num: 1, f: baht }], claim() ? [{ h: 'ยอดคำนวณ', num: 1, f: baht }] : moneyCols()),
        [].concat.apply([], rowsOf.map(function (n) {
          return ys.map(function (y) {
            var t = x.fy.cell(n, y);
            return [n, y, months[y]].concat(rate ? [] : [perMonth(n, y), share(n, y)], [rank[y].has(n) ? rank[y].get(n) : null, t ? t.times : null, perTime(t)], !t ? (claim() ? [null] : [null, null, null, null]) : claim() ? [t.calc] : money(t));
          });
        }))))) + '</div>';
    var yCols = function (get, f) { return ys.map(function (y) { return [yl(y), f, function (n) { return get(n, y); }]; }); }, uCols = function (get, f) { return x.units.map(function (u) { return [names.get(u[0]), f, function (n) { return get(n, u[0]); }]; }); };
    var fund = function (cols) { return grid('กองทุนย่อย', rowsOf, cols); }, inYear = rowsOf.slice().sort(function (a, b) { var p = v(a, Y), q = v(b, Y); return (q == null ? -1 : q) - (p == null ? -1 : p); });
    var fundY = function (cols) { return grid('กองทุนย่อย', inYear, cols); };
    var byYear = function (get) { return ys.map(function (y) { return bar(yl(y), list.map(function (n) { return get(n, y); }), yearColor(y)); }); };
    if (exec) {
      chart('m1', 'bar', hosps.map(function (u) { return names.get(u); }), ys.map(function (y) { return bar(yl(y), hosps.map(function (u) { return val(hu.cell(u, y)); }), yearColor(y)); }), { log: isLog(), max: rate ? 100 : undefined });
      chart('m2', 'bar', ys.map(yl), [bar(rate ? METRICS[m] : 'เฉลี่ยต่อเดือน', ys.map(function (y) { var a = val(yearSum(y)); return a == null ? null : rate ? a : a / months[y]; }), ys.map(yearColor))], { max: rate ? 100 : undefined });
      if (gAll.length) chart('m3', 'bar', gAll.map(function (d) { return d[0]; }), [bar('ส่วนต่าง' + perWord, gAll.map(function (d) { return d[1]; }), gAll.map(function (d) { return d[1] > 0 ? '#10B981' : '#E11D48'; }))], { horizontal: true, wrap: 26, fmt: signedText, full: signedFull, tweak: signed });
    } else {
    chart('e1', 'bar', oneU.map(function (u) { return names.get(u[0]); }), ys.map(function (y) { return bar(yl(y), oneU.map(function (u) { return val(one1.cell(u[0], y)); }), yearColor(y)); }), { log: isLog(), max: rate ? 100 : undefined });
    chart('e2', 'bar', oneU.map(function (u) { return names.get(u[0]); }), ys.map(function (y) { return bar(yl(y), oneU.map(function (u) { return perTime(one1.cell(u[0], y)); }), yearColor(y)); }), { log: isLog(), fmt: function (a) { return num(a); }, full: function (a) { return baht(a) + ' บาท/ครั้ง'; } });
    }
    if (!exec && O.more) detail();
    function detail() {
    chart('c1', 'bar', list, byYear(v), { data: fund(yCols(v, fmtFull)), horizontal: true, wrap: 26, log: isLog(), max: rate ? 100 : undefined });
    chart('c2', ys.length > 1 ? 'line' : 'bar', ys.map(yl), lead10.map(function (n) { return (ys.length > 1 ? line : bar)(n, ys.map(function (y) { return perMonth(n, y); }), slotColor(n)); }), { data: fund(yCols(perMonth, rate ? pct : m === 'times' ? function (a) { return num(a, 1); } : baht)), cut: 60, log: isLog(), full: rate ? pct : function (a) { return (m === 'times' ? num(a, 1) + ' ครั้ง' : baht(a) + ' บาท') + '/เดือน'; } });
    if (!rate) {
      var parts100 = lead10.map(function (n) { return Object.assign(bar(n, ys.map(function (y) { return share(n, y); }), slotColor(n)), { borderRadius: 0 }); });
      if (all.length > lead10.length) parts100.push(Object.assign(bar('กองทุนอื่นรวมกัน', ys.map(function (y) { return Math.max(0, 100 - lead10.reduce(function (a, n) { return a + (share(n, y) || 0); }, 0)); }), '#94A3B8'), { borderRadius: 0 }));
      chart('c3', 'bar', ys.map(yl), parts100, { data: fund(yCols(share, pct)), cut: 60, horizontal: true, stacked: true, max: 100, fmt: pct, full: pct });
    }
    if (drawn.length) chart('c4', 'bar', drawn, others.map(function (y) {
      var d = drawn.map(function (n) { return move(n, y); }); return bar(against(y), d, others.length > 1 ? yearColor(y) : d.map(function (a) { return a >= 0 ? '#10B981' : '#E11D48'; }));
    }), { data: fund(others.map(function (y) { return [against(y), fmtDelta, function (n) { return move(n, y); }]; })), horizontal: true, wrap: 26, fmt: function (a) { return (a > 0 ? '+' : '') + num(a, 1) + (rate ? ' จุด' : '%'); }, full: fmtDelta, tweak: signed });
    if (m !== 'times') chart('c5', 'bar', list, byYear(function (n, y) { var t = x.fy.cell(n, y); return t ? t.times : null; }), { data: fund(yCols(function (n, y) { var t = x.fy.cell(n, y); return t ? t.times : null; }, num)), horizontal: true, wrap: 26, log: isLog(), fmt: function (a) { return num(a); }, full: function (a) { return num(a) + ' ครั้ง'; } });
    chart('c6', 'bar', list, byYear(function (n, y) { return perTime(x.fy.cell(n, y)); }), { data: fund(yCols(function (n, y) { return perTime(x.fy.cell(n, y)); }, baht)), horizontal: true, wrap: 26, log: isLog(), fmt: function (a) { return num(a); }, full: function (a) { return baht(a) + ' บาท/ครั้ง'; } });
    var byUnit = function (get) { return x.units.map(function (u) { return bar(names.get(u[0]), list.map(function (n) { return get(x.fu.cell(n, u[0])); }), unitColor(u[0])); }); };
    chart('h1', 'bar', list, byUnit(val), { data: fund(uCols(function (n, u) { return val(x.fu.cell(n, u)); }, fmtFull)), horizontal: true, wrap: 26, log: isLog(), max: rate ? 100 : undefined });
    chart('h2', 'bar', list, byUnit(perTime), { data: fund(uCols(function (n, u) { return perTime(x.fu.cell(n, u)); }, baht)), horizontal: true, wrap: 26, log: isLog(), fmt: function (a) { return num(a); }, full: function (a) { return baht(a) + ' บาท/ครั้ง'; } });
    chart('h3', 'bar', x.units.map(function (u) { return names.get(u[0]); }), ys.map(function (y) { return bar(yl(y), x.units.map(function (u) { return val(hu.cell(u[0], y)); }), yearColor(y)); }), { log: isLog(), data: grid('หน่วยบริการ', x.units.map(function (u) { return u[0]; }), ys.map(function (y) { return [yl(y), fmtFull, function (u) { return val(hu.cell(u, y)); }]; }), function (u) { return names.get(u); }) });
    if (inY.length) {
      chart('a1', 'bar', inY, [bar(METRICS[m], inY.map(function (n) { return v(n, Y); }), inY.map(color))], { data: fundY([[METRICS[m], fmtFull, function (n) { return v(n, Y); }]]), horizontal: true, wrap: 26, log: isLog(), max: rate ? 100 : undefined });
      if (rate) chart('a2', 'bar', inY, [bar('ยอดคำนวณ', inY.map(function (n) { return cellY(n).calc; }), inY.map(color))], { data: fundY([['ยอดคำนวณ', baht, function (n) { var t = cellY(n); return t ? t.calc : null; }]]), horizontal: true, wrap: 26, fmt: short, full: baht });
      else chart('a2', 'bar', inY, [bar('สัดส่วน', inY.map(function (n) { return share(n, Y); }), inY.map(color))], { data: fundY([['สัดส่วน', pct, function (n) { return share(n, Y); }]]), horizontal: true, wrap: 26, fmt: pct, full: pct });
      chart('a3', 'bar', avgY, [bar('บาท/ครั้ง', avgY.map(function (n) { return perTime(cellY(n)); }), avgY.map(color))], { data: grid('กองทุนย่อย', avgY.concat(inYear.filter(function (n) { return avgY.indexOf(n) < 0; })), [['บาท/ครั้ง', baht, function (n) { return perTime(cellY(n)); }]]), horizontal: true, wrap: 26, fmt: function (a) { return num(a); }, full: function (a) { return baht(a) + ' บาท/ครั้ง'; } });
      chart('a4', 'bar', inY, x.units.map(function (u) { return Object.assign(bar(names.get(u[0]), inY.map(function (n) { var a = hv(uY.cell(n, u[0])), b = hv(cellY(n)); return a == null || !b ? null : a / b * 100; }), unitColor(u[0])), { borderRadius: 0 }); }), { data: fundY(uCols(function (n, u) { var a = hv(uY.cell(n, u)), b = hv(cellY(n)); return a == null || !b ? null : a / b * 100; }, pct)), horizontal: true, stacked: true, max: 100, wrap: 26, fmt: pct, full: pct });
    }
    }
    view.querySelectorAll('[data-who]').forEach(function (b) { b.onclick = function () { O.who = b.dataset.who; render(); }; });
    if (!exec) {
    $('oHy').onchange = function () { O.hy = Number(this.value); render(); };
    $('oHf').onchange = function () { O.hf = this.value; render(); };
    $('oMore').onclick = function () { O.more = !O.more; render(); };
    }
    if ($('oBase1')) $('oBase1').onchange = function () { O.base = Number(this.value); render(); };
    if ($('oCy')) $('oCy').onchange = function () { O.cy = Number(this.value); render(); };
    if ($('oBase')) $('oBase').onchange = function () { O.base = Number(this.value); render(); };
    /* จำนวนปี = นับจากปีล่าสุด · ใช้ตัวกรองปีชุดเดียวกับด้านบน ทุกแท็บจึงตรงกัน */
    $('oN').onchange = function () { setYears(lastYears(Number(this.value))); };
    view.querySelectorAll('[data-yr]').forEach(function (b) {
      b.onclick = function () {
        var y = Number(b.dataset.yr), now = inYears(), next = now.indexOf(y) >= 0 ? now.filter(function (k) { return k !== y; }) : now.concat([y]).sort();
        if (next.length) setYears(next);
      };
    });

    view.querySelectorAll('[data-top]').forEach(function (b) { b.onclick = function () { O.cmpN = b.dataset.top === 'all' ? 'all' : Number(b.dataset.top); O.cmp = []; render(); }; });
    var codes = fundNames(), top = function (n) { return [n + ' กองทุนแรก', all.slice(0, n)]; };
    stayOpen('oUnits', { label: 'หน่วยบริการ', all: 'ทุกหน่วยบริการ', show: 2, value: F.units, options: units2() }, setUnits);
    stayOpen('oCmp', { label: 'กองทุน', all: 'ทุกกองทุน (' + all.length + ')', search: true, show: 2, value: O.cmpN === CMP_AUTO ? [] : list, quick: [top(3), top(10)], options: all.map(function (n, i) { return [n, (i + 1) + '. ' + n, Array.from(codes.get(n) || []).join(' ')]; }) }, function (value) { O.cmpN = !value.length ? CMP_AUTO : value.length === all.length ? 'all' : 0; O.cmp = value; render(); });
    O.ui = null;
  }
  /* เลือกทีละหลายรายการได้โดยรายการไม่ปิดหลังวาดหน้าใหม่ */
  function stayOpen(id, o, done) {
    var el = $(id), ui = O.ui && O.ui.id === id ? O.ui : null, find = function () { return el.querySelector('input[type=search]'); };
    MultiSelect(el, o, function (value) {
      O.ui = el.classList.contains('open') ? { id: id, top: el.querySelector('.ms-list').scrollTop, q: find() ? find().value : '' } : null;
      done(value);
    });
    if (!ui) return;
    el.querySelector('.ms-btn').click();
    if (find()) { find().value = ui.q; find().oninput(); }
    el.querySelector('.ms-list').scrollTop = ui.top;
  }

  /* ---------- กองทุนย่อย: ตาราง ---------- */
  function fundTable(x) {
    var m = x.m, q = O.q.trim().toLowerCase(), codes = fundNames(), pair = x.pair;
    var shown = x.every(Array.from(x.fy.a.keys()).sort(function (a, b) { return (val(x.fy.a.get(b)) || 0) - (val(x.fy.a.get(a)) || 0); }))
      .filter(function (n) { return !q || (n + ' ' + Array.from(codes.get(n) || []).join(' ')).toLowerCase().indexOf(q) >= 0; });
    var detail = Array.from(C.group(x.rows, function (r) { return JSON.stringify([r[3], r[4]]); }, C.addF))
      .map(function (e) { var k = JSON.parse(e[0]); return [k[0], k[1], C.catOf(D, k[1]), e[1].times, perTime(e[1])].concat(money(e[1], x.total)); })
      .filter(function (r) { return shown.indexOf(r[0]) >= 0; }).sort(function (a, b) { return b[5] - a[5]; });
    /* กองทุนที่ไม่มีข้อมูลในตัวกรองนี้: ค่าตัวเลขเป็น N/A */
    var blank = moneyCols().map(function () { return null; });
    shown.forEach(function (n) { if (!x.fy.a.has(n)) x.codes.get(n).forEach(function (c) { detail.push([n, c, C.catOf(D, c), null, null].concat(blank)); }); });
    var wide = { h: 'กองทุนย่อย', wrap: 1 };
    var live = shown.filter(function (n) { return x.fy.a.has(n); }), moved = pair.length < 2 ? [] : live.map(function (n) { return C.delta(val(x.fy.cell(n, pair[1])), val(x.fy.cell(n, pair[0])), m); }).filter(function (d) { return d != null; });
    var everyUnit = live.filter(function (n) { return x.units.every(function (u) { return x.fu.cell(n, u[0]); }); }).length, oneUnit = live.filter(function (n) { return x.units.filter(function (u) { return x.fu.cell(n, u[0]); }).length === 1; }).length;
    view.innerHTML = x.nav + '<div class="filterbar"><label>ค้นหาในตาราง <input type="search" id="oQ" placeholder="ชื่อหรือรหัสกองทุน" value="' + esc(O.q) + '"></label></div><div class="main-grid">' +
      card('col-12 c-green', 'กองทุน × ปี: ' + METRICS[m], x.sub + x.countText() + (pair.length === 2 ? ' · คอลัมน์ท้าย = ปี ' + pair[1] + ' เทียบปี ' + pair[0] : ''),
        analysis([
          x.ys.map(function (y) { return 'ปี ' + y + ' มีข้อมูล ' + live.filter(function (n) { return x.fy.cell(n, y); }).length + ' กองทุน'; }).join(' · '),
          moved.length > 0 && x.pairText + ' (' + METRICS[m] + '): เพิ่มขึ้น ' + moved.filter(function (d) { return d > 0; }).length + ' กองทุน · ลดลง ' + moved.filter(function (d) { return d < 0; }).length + ' กองทุน · เท่าเดิม ' + moved.filter(function (d) { return d === 0; }).length + ' กองทุน'
        ]) + table('กองทุนรายปี', [wide].concat(x.ys.map(function (y) { return { h: 'ปี ' + y, num: 1, f: fmtFull, heat: 1 }; }), pair.length === 2 ? [{ h: 'เปลี่ยนแปลง', num: 1, f: fmtDelta }] : []),
          shown.map(function (n) { return [n].concat(x.ys.map(function (y) { return val(x.fy.cell(n, y)); }), pair.length === 2 ? [C.delta(val(x.fy.cell(n, pair[1])), val(x.fy.cell(n, pair[0])), m)] : []); }))) +
      card('col-12 c-orange', 'กองทุน × โรงพยาบาล: ' + METRICS[m], x.sub + x.countText(),
        analysis([
          x.units.length > 1 && 'มีข้อมูลครบทั้ง ' + x.units.length + ' หน่วยบริการ ' + everyUnit + ' กองทุน · มีเพียงหน่วยบริการเดียว ' + oneUnit + ' กองทุน',
          x.units.map(function (u) { return esc(u[1]) + ' ' + live.filter(function (n) { return x.fu.cell(n, u[0]); }).length + ' กองทุน'; }).join(' · ')
        ]) + table('กองทุนรายโรงพยาบาล', [wide].concat(x.units.map(function (u) { return { h: u[1], num: 1, f: fmtFull, heat: 1 }; }), [{ h: 'รวม', num: 1, f: fmtFull }]),
          shown.map(function (n) { return [n].concat(x.units.map(function (u) { return val(x.fu.cell(n, u[0])); }), [val(x.fu.a.get(n))]); }))) +
      card('col-12 c-blue', 'รายละเอียดกองทุนย่อย', x.sub + x.countText(), analysis([topPer(live, function (n) { return x.fy.a.get(n); }), topTimes(live, function (n) { return x.fy.a.get(n); })]) + table('กองทุนย่อย', [wide, { h: 'รหัส' }, { h: 'หมวด' }, { h: 'ครั้ง', num: 1, f: num }, { h: 'เฉลี่ย/ครั้ง', num: 1, f: baht }].concat(moneyCols()), detail)) + '</div>';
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
    /* ตารางที่ใช้กองทุนเป็นแกน แสดงครบทุกกองทุน ไม่มีข้อมูล = N/A */
    var every = function (dim, keys) { return dim === 'fund' ? everyFund(keys, fundNames({ cats: F.cats, funds: F.funds })) : keys; };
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
        canvas('c1', style === 'line' || style === 'radar' ? 460 : Math.max(380, 90 + xs.length * (style === 'group' ? Math.max(30, 18 * ss.length) : ss.length > 6 ? 62 : ss.length > 1 ? 46 : 30))) + analysis([
          C.rank(p.a, m).length > 0 && esc(text(X, C.rank(p.a, m)[0])) + ' สูงสุด ' + say(val(p.a.get(C.rank(p.a, m)[0]))),
          allS.length > ss.length && 'กราฟแยกสีเฉพาะ 10 ' + DIMS[S] + 'แรก' + (m === 'rate' ? '' : ' ที่เหลือรวมเป็น “' + OTHER + '”')
        ]) + table('ตารางไขว้', [{ h: DIMS[X], wrap: 1 }].concat(S ? allS.map(function (k) { return { h: text(S, k), num: 1, f: fmtFull, heat: 1 }; }) : [], [{ h: S ? 'รวม' : METRICS[m], num: 1, f: fmtFull }]),
          every(X, Array.from(p.a.keys()).sort(function (a, b) { return X === 'year' || X === 'unit' ? (a < b ? -1 : 1) : (val(p.a.get(b)) || 0) - (val(p.a.get(a)) || 0); }))
            .map(function (k) { return [text(X, k)].concat(S ? allS.map(function (s) { return val(p.cell(k, s)); }) : [], [val(p.a.get(k))]); }))) +
      (m === 'rate' ? '' : card('col-6 c-orange', 'สัดส่วนตาม' + DIMS[X] + ': ' + METRICS[m], sub, canvas('c2', 420))) +
      card((m === 'rate' ? 'col-12' : 'col-6') + ' c-purple', claim() ? 'จำนวนครั้ง × เฉลี่ยต่อครั้ง × ยอดคำนวณ' : 'ยอดคำนวณ × ร้อยละออก × จำนวนครั้ง', sub + (claim() ? ' · ขนาดวงกลม = ยอดคำนวณ · ทั้งสองแกนเป็นลอการิทึม' : ' · ขนาดวงกลม = จำนวนครั้ง · แกนนอนเป็นลอการิทึม'), canvas('c3', 420)) +
      '</div>' + (ys.length < 2 ? '' : '<div class="filterbar"><label>เทียบปี <select id="oY2">' + options(ys.map(function (y) { return [y, y]; }), O.y2) + '</select></label><label>กับปี <select id="oY1">' + options(ys.map(function (y) { return [y, y]; }), O.y1) + '</select></label></div>') + '<div class="main-grid cont">' +
      (diff.length ? card('col-12 c-green', DIMS[cx] + 'ที่เพิ่มและลดมากที่สุด: ' + METRICS[m], 'ปี ' + O.y2 + ' เทียบปี ' + O.y1 + ' · ' + unitText() + fundText(), canvas('c4', 90 + bars.length * 27) + analysis([
        uneven.length && 'ปีงบ ' + uneven.join(', ') + ' มีข้อมูลไม่ครบ 12 เดือน ส่วนต่างจึงเทียบกันโดยตรงไม่ได้',
        ups.length && 'เพิ่มมากที่สุด: ' + esc(text(cx, ups[0][0])) + ' ' + diffUnit(ups[0][3]), downs.length && 'ลดมากที่สุด: ' + esc(text(cx, downs[0][0])) + ' ' + diffUnit(downs[0][3])
      ]) + table('เปลี่ยนแปลงรายปี', [{ h: DIMS[cx], wrap: 1 }, { h: 'ปี ' + O.y1, num: 1, f: fmtFull }, { h: 'ปี ' + O.y2, num: 1, f: fmtFull }, { h: 'ส่วนต่าง', num: 1, f: diffUnit }].concat(m === 'rate' ? [] : [{ h: 'เปลี่ยนแปลง', num: 1, f: change }]),
        diff.concat(every(cx, diff.map(function (d) { return d[0]; })).slice(diff.length).map(function (k) {
          var a = val(cp.cell(k, O.y1)), b = val(cp.cell(k, O.y2)); return [k, a, b, a == null || b == null ? null : b - a, C.delta(b, a, m)];
        })).map(function (d) { return [text(cx, d[0]), d[1], d[2], d[3]].concat(m === 'rate' ? [] : [d[4]]); }))) : '') +
      (px.length > 1 && sum ? card('col-12 c-pink', 'การกระจุกตัว (Pareto) ตาม' + DIMS[cx] + ': ' + METRICS[m], sub + (pareto.length > px.length ? ' · แสดง ' + px.length + ' อันดับแรก' : ''), canvas('c5', 440) + analysis([
        n80 > 0 && n80 + ' จาก ' + pareto.length + ' ' + DIMS[cx] + ' แรก รวมกันเกินร้อยละ 80 ของทั้งหมด'
      ]) + table('Pareto', [{ h: 'อันดับ', num: 1 }, { h: DIMS[cx], wrap: 1 }, { h: METRICS[m], num: 1, f: fmtFull }, { h: 'สัดส่วน', num: 1, f: pct }, { h: 'สะสม', num: 1, f: pct }],
        every(cx, pareto).map(function (k, i) { var v = val(cp.a.get(k)); return i < pareto.length ? [i + 1, text(cx, k), v, v / sum * 100, cum[i]] : [null, text(cx, k), null, null, null]; }))) : '') + '</div>';

    /* กราฟหลัก */
    var series = ss.map(function (s, i) { return { label: S ? text(S, s) : METRICS[m], color: S ? colorOf(s, i) : '#2563EB', data: xs.map(function (x) { return val(p.cell(x, s)); }) }; });
    if (allS.length > ss.length && m !== 'rate') series.push({ label: OTHER, color: '#94A3B8', data: xs.map(function (x, i) { return (val(p.a.get(x)) || 0) - series.reduce(function (a, d) { return a + (d.data[i] || 0); }, 0); }) });
    if (style === 'share') { var sums = xs.map(function (_, i) { return series.reduce(function (a, d) { return a + (d.data[i] || 0); }, 0); }); series.forEach(function (d) { d.raw = d.data; d.data = d.data.map(function (v, i) { return sums[i] ? (v || 0) / sums[i] * 100 : null; }); }); }
    var labels = xs.map(function (x) { return text(X, x); }), lineLike = style === 'line' || style === 'radar';
    chart('c1', style === 'radar' ? 'radar' : style === 'line' ? 'line' : 'bar', labels, series.map(function (d) {
      if (!lineLike) return Object.assign(bar(d.label, d.data, d.color), style === 'group' ? {} : { borderRadius: 0 });
      var l = line(d.label, d.data, d.color); if (style === 'radar') l.backgroundColor = d.color + '22'; return l;
    }), Object.assign({ horizontal: !lineLike, stacked: style === 'stack' || style === 'share', log: isLog() && (style === 'group' || style === 'line') }, style === 'share' ? { fmt: function (v) { return num(v, 0) + '%'; }, max: 100, tip: function (c) { return series[c.datasetIndex].label + ': ' + pct(c.raw) + ' (' + fmtFull(series[c.datasetIndex].raw[c.dataIndex]) + ')'; } } : {}));
    if (m !== 'rate') { var best = C.rank(p.a, m).slice(0, 8), byText = new Map(Array.from(p.a).map(function (e) { return [text(X, e[0]), e[1]]; })); doughnut('c2', byText, best.map(function (k) { return text(X, k); }), function (i) { return xColor(best[i], i); }); }
    var size = claim() ? 'calc' : 'times', most = Math.max.apply(null, bub.map(function (k) { return p.a.get(k)[size]; }).concat([1]));
    chart('c3', 'bubble', [], bub.map(function (k, i) { var t = p.a.get(k); return { label: text(X, k), clip: false, data: [{ x: claim() ? t.times : t.calc, y: claim() ? perTime(t) : C.rate(t), r: 5 + Math.sqrt(t[size] / most) * 24 }], backgroundColor: xColor(k, i) + 'AA', borderColor: xColor(k, i) }; }), {
      data: grid(DIMS[X], every(X, C.rank(p.a, 'calc')), [['จำนวนครั้ง', num, function (k) { var t = p.a.get(k); return t ? t.times : null; }], ['เฉลี่ย/ครั้ง', baht, function (k) { return perTime(p.a.get(k)); }], ['ยอดคำนวณ', baht, function (k) { var t = p.a.get(k); return t ? t.calc : null; }]].concat(claim() ? [] : [['ร้อยละออก', pct, function (k) { return C.rate(p.a.get(k)); }]]), function (k) { return text(X, k); }),
      labelText: function (v, di) { var t = p.a.get(bub[di]); return claim() ? short(t.calc) : pct(C.rate(t)); }, tip: function (c) { var t = p.a.get(bub[c.datasetIndex]); return [text(X, bub[c.datasetIndex]), 'ยอดคำนวณ ' + baht(t.calc), claim() ? 'เฉลี่ยต่อครั้ง ' + baht(perTime(t)) : 'ร้อยละออก ' + pct(C.rate(t)), 'จำนวนครั้ง ' + num(t.times)]; },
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
      horizontal: true, full: diffUnit, tweak: signed
    });
    if (px.length > 1 && sum) chart('c5', 'bar', px.map(function (k) { return text(cx, k); }), [
      Object.assign(line('ร้อยละสะสม', cum.slice(0, 20), '#F97316'), { type: 'line', yAxisID: 'y2', order: 0 }), Object.assign(bar(METRICS[m], px.map(function (k) { return val(cp.a.get(k)); }), '#2563EB'), { order: 1 })
    ], { cut: 26, labelText: function (v, di) { return di ? fmtShort(v) : pct(v); }, tip: function (c) { return c.dataset.label + ': ' + (c.datasetIndex ? fmtFull(c.raw) : pct(c.raw)); }, tweak: function (cfg) { cfg.options.scales.y2 = { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { callback: function (v) { return v + '%'; } } }; } });

    [['oX', 'x'], ['oS', 's'], ['oStyle', 'style'], ['oTop', 'top'], ['oY1', 'y1'], ['oY2', 'y2']].forEach(function (b) {
      if ($(b[0])) $(b[0]).onchange = function () { O[b[1]] = b[1] === 'top' || b[1][0] === 'y' ? Number(this.value) : this.value; render(); };
    });
  }

  /* ---------- ตรวจสอบและส่งออก ---------- */
  function quality() {
    var rec = C.reconcile(D).filter(function (r) { return inYears().indexOf(r.year) >= 0 && (!F.units.length || F.units.indexOf(r.code) >= 0); });
    var picked = C.filterM(D, { years: F.years, units: F.units, from: 1, to: 12 }), pickedF = C.filterF(D, { years: F.years, units: F.units });
    if (!picked.length) return empty();
    var months = C.group(picked, function (r) { return r[0]; }, C.addM), ys = Array.from(months.keys()).sort();
    var have = haveMonths;
    var jumps = ys.slice(1).map(function (y) {
      var b = prevYear(ys, y); if (have(y) < 12 || have(b) < 12 || !months.get(b).calc) return null;
      var p = (months.get(y).calc - months.get(b).calc) / months.get(b).calc * 100;
      return Math.abs(p) >= 50 ? 'ยอดคำนวณรวมปีงบ ' + y + ' ต่างจากปี ' + b + ' ' + change(p) + ' ควรตรวจสอบกับรายงานต้นทาง' : null;
    });
    var bad = rec.filter(function (r) { return !r.ok; }).length;
    var end = ys[ys.length - 1];
    view.innerHTML = hero('ตรวจสอบคุณภาพข้อมูล', 'รายเดือนเทียบกองทุนย่อย', [
      { label: 'ยอดตรงกัน', value: num(rec.length - bad), unit: 'รายการ', note: 'จาก ' + rec.length + ' รายการ (ปี × โรงพยาบาล)', icon: 'fa-circle-check', color: 2, ring: rec.length ? [(rec.length - bad) / rec.length * 100, pct((rec.length - bad) / rec.length * 100)] : null },
      { label: 'ยอดไม่ตรงกัน', value: num(bad), unit: 'รายการ', note: 'ส่วนต่างเกิน 1 บาท', icon: 'fa-triangle-exclamation', color: 1 },
      { label: 'ปีงบ ' + end, value: have(end) + '/12', unit: 'เดือน', note: 'เดือนที่มีข้อมูลในปีล่าสุดที่เลือก', icon: 'fa-calendar-days', color: 0 },
      { label: 'แถวข้อมูล', value: num(picked.length + pickedF.length), unit: 'แถว', note: 'รายเดือน ' + num(picked.length) + ' · กองทุนย่อย ' + num(pickedF.length), icon: 'fa-database', color: 4 }
    ]) + '<div class="main-grid">' +
      card('col-12 c-orange', 'ข้อสังเกตคุณภาพข้อมูล', yearText() + ' · ' + unitText(), analysis(jumps.concat(
        ys.filter(function (y) { return have(y) < 12; }).map(function (y) { return 'ปีงบ ' + y + ' มีข้อมูล ' + have(y) + ' เดือน ห้ามเทียบยอดทั้งปีกับปีอื่นโดยตรง'; }),
        [bad ? 'ยอดรายเดือนกับกองทุนย่อยไม่ตรงกัน ' + bad + ' รายการ' : 'ยอดรายเดือนกับกองทุนย่อยตรงกันทุกรายการ (' + rec.length + ' รายการ)']))) +
      card('col-12 c-green', 'ตรวจสอบยอดรายเดือนกับกองทุนย่อย', yearText() + ' · ' + unitText() + ' · ส่วนต่างไม่เกิน 1 บาทถือว่าตรงกัน',
        analysis([rec.length > 0 && 'ส่วนต่างมากที่สุด ' + baht(Math.max.apply(null, rec.map(function (r) { return Math.abs(r.diff); }))) + ' บาท จาก ' + rec.length + ' รายการ', 'ตรงกัน ' + (rec.length - bad) + ' รายการ · ไม่ตรงกัน ' + bad + ' รายการ']) + table('ตรวจสอบยอด', [{ h: 'ปีงบประมาณ' }, { h: 'หน่วยบริการ' }, { h: 'ผลรวมรายเดือน', num: 1, f: baht }, { h: 'ผลรวมกองทุนย่อย', num: 1, f: baht }, { h: 'ส่วนต่าง', num: 1, f: baht }, { h: 'ผล', html: 1, f: function (v) { return v === 'ตรงกัน' ? '<span class="tag ok">ตรงกัน</span>' : '<span class="tag bad">ไม่ตรง</span>'; } }],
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
    if (parts.length) exportView(kind, parts, tab === 'fund' ? tab + '-' + O.fv : tab);
  }

  /* ---------- โครงหน้า ---------- */
  var RENDER = { overview: overview, trend: trend, compare: compare, fund: fund, multi: multi, quality: quality };
  /* รหัสแท็บในระบบเปิด-ปิด: 'claim/fund' = แท็บย่อยในแท็บหลัก · 'claim' = ทั้งแท็บหลัก */
  var GROUP_IDS = ['claim', 'statement'];
  function hidden(id, g) { return !!(gate && gate.has((g || group) + '/' + id)); }
  function groupOff(g) { return TABS.every(function (t) { return hidden(t, g); }); }
  function render() {
    if (!D) return;
    charts.forEach(function (c) { c.destroy(); }); charts = []; makers = {}; sheets = [];
    if (GROUP_IDS.every(groupOff)) { document.querySelectorAll('#groups button,#tabs button').forEach(function (b) { b.hidden = true; }); view.innerHTML = '<div class="state-box">ผู้ดูแลปิดทุกแท็บอยู่</div>'; return; }
    if (groupOff(group)) group = GROUP_IDS.filter(function (g) { return !groupOff(g); })[0];
    document.querySelectorAll('#groups button').forEach(function (b) { b.hidden = groupOff(b.dataset.group); b.classList.toggle('active', b.dataset.group === group); });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.hidden = hidden(b.dataset.tab); b.classList.toggle('active', b.dataset.tab === tab); });
    if (hidden(tab)) { tab = TABS.filter(function (t) { return !hidden(t); })[0]; return render(); }
    $('fundFilters').hidden = !isFund();
    $('mMetric').parentNode.hidden = tab === 'quality' || metrics().length < 2;
    fill('mMetric', metrics().map(function (k) { return [k, METRICS[k]]; }), metric());
    $('mLog').checked = isLog(); $('mLog').disabled = metric() === 'rate'; $('mLog').parentNode.hidden = tab === 'quality' || tab === 'overview';
    ['fFrom', 'fTo'].forEach(function (id) { $(id).parentNode.hidden = !useMonths(); });
    status();
    RENDER[tab]();
  }
  /* หัวเว็บและหมายเหตุเปลี่ยนตามปี โรงพยาบาล และเดือนที่เลือก */
  function status() {
    var y = inYears(), all = C.units(D).length, n = inUnits().length, want = wantMonths();
    $('yearSpan').textContent = yearText().replace('ปีงบ ', '');
    $('unitCount').textContent = n === all ? all + ' แห่ง' : n + ' จาก ' + all + ' แห่ง';
    var miss = y.filter(function (k) { return haveMonths(k) < want; });
    $('note').hidden = !miss.length;
    $('note').textContent = miss.map(function (k) { return 'ปีงบประมาณ ' + k + ' มีข้อมูล ' + haveMonths(k) + (want < 12 ? ' จาก ' + want : '') + ' เดือน'; }).join(' · ') + (y.length > 1 ? ' จึงเทียบยอดรวมกับปีอื่นโดยตรงไม่ได้' : '');
  }
  function setYears(v) { F.years = v; yearPicker(); fundPicker(); render(); }
  function fill(id, options, value) {
    $(id).innerHTML = options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    $(id).value = String(value);
  }
  function yearPicker() {
    var ys = C.years(D);
    MultiSelect($('fYear'), { label: 'ปีงบประมาณ', all: 'ทุกปี', show: 5, options: ys.map(function (y) { return [y, String(y)]; }), value: F.years, quick: [5, 3, 2].filter(function (n) { return n < ys.length; }).map(function (n) { return [n + ' ปีล่าสุด', lastYears(n)]; }) }, function (v) { F.years = v; fundPicker(); render(); });
  }
  function unitPicker() {
    MultiSelect($('fUnit'), { label: 'โรงพยาบาล', all: 'ทุกโรงพยาบาล', options: units2(), value: F.units }, function (v) { F.units = v; fundPicker(); render(); });
  }
  function setUnits(v) { F.units = v; unitPicker(); fundPicker(); render(); }
  function filters() {
    yearPicker();
    unitPicker();
    var m = C.MONTHS.map(function (n, i) { return [i + 1, n]; });
    fill('fFrom', m, F.from); fill('fTo', m, F.to);
    var cats = C.uniq(D.funds.map(function (r) { return C.catOf(D, r[4]); })).sort();
    MultiSelect($('fCat'), { label: 'หมวดกองทุน', all: 'ทุกหมวด', options: cats.map(function (c) { return [c, c]; }), value: F.cats }, function (v) {
      F.cats = v; var ok = fundNames(); F.funds = F.funds.filter(function (n) { return ok.has(n); }); fundPicker(); render();
    });
    fundPicker();
    $('filters').hidden = false;
  }
  /** กองทุนที่มีข้อมูลตามเงื่อนไข f → รหัสกองทุน (ใช้ค้นหา) */
  function fundNames(f) {
    var m = new Map();
    C.filterF(D, f || { cats: F.cats }).forEach(function (r) { if (!m.has(r[3])) m.set(r[3], new Set()); m.get(r[3]).add(r[4]); });
    return m;
  }
  function fundPicker() {
    /* รายชื่อและลำดับตามปีและโรงพยาบาลที่เลือก · กองทุนที่เลือกค้างไว้ยังอยู่ในรายการให้ถอดได้ */
    var f = { cats: F.cats, years: F.years, units: F.units }, total = C.group(C.filterF(D, f), function (r) { return r[3]; }, C.addF), have = fundNames(f);
    var calc = function (n) { return total.has(n) ? total.get(n).calc : -1; };
    fundNames().forEach(function (codes, n) { if (!have.has(n) && F.funds.indexOf(n) >= 0) have.set(n, codes); });
    var list = Array.from(have).sort(function (a, b) { return calc(b[0]) - calc(a[0]); });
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
      filters(); render();
    } catch (e) { console.error(e); fail('โหลดข้อมูลไม่สำเร็จ กรุณากดโหลดใหม่'); }
  }

  $('groups').onclick = function (e) { var b = e.target.closest('button'); if (b) { group = b.dataset.group; render(); } };
  $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } };
  ['fFrom', 'fTo'].forEach(function (id) { $(id).onchange = onMonth; });
  $('mMetric').onchange = function () { picked[group] = this.value; render(); };
  $('mLog').onchange = function () { O.log = this.checked; render(); };
  $('fReset').onclick = function () { F = defaults(); picked = {}; O.q = ''; O.cmp = []; O.cmpN = CMP_AUTO; O.cy = O.base = O.hy = 0; O.hf = ''; O.more = false; O.log = false; filters(); render(); };
  view.onclick = function (e) {
    if (e.target.closest('[data-poster]')) return exportView('poster', [{ el: view.querySelector('.ig'), mode: 'all' }], 'infographic');
    var f = e.target.closest('[data-fv],[data-fund]');
    if (f) { if (f.dataset.fund) { O.fund = f.dataset.fund; O.fv = 'one'; } else O.fv = f.dataset.fv; render(); $('groups').parentNode.scrollIntoView(); return; }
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
  if (cfg.credit) { $('foot').appendChild(document.createTextNode(' · ' + cfg.credit)); $('credit').textContent = cfg.credit; }
  Chart.defaults.font.family = '"Noto Sans Thai",sans-serif';
  Chart.defaults.color = '#475569';
  load();
})();
