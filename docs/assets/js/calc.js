/* สูตรรวมยอด (ไม่แตะหน้าจอ ทดสอบด้วย node ได้)
 * monthly: [ปีงบ, รหัส, ชื่อ, ลำดับเดือนงบ 1-12, คำนวณ, ออกแล้ว, ยังไม่ออก]
 * funds:   [ปีงบ, รหัส, ชื่อ, กองทุนย่อย, รหัสกองทุน, ครั้ง, คำนวณ, ออกแล้ว, ยังไม่ออก] */
(function (root) {
  'use strict';
  var MONTHS = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
  function zero() { return { calc: 0, paid: 0, pending: 0, times: 0 }; }
  function addM(t, r) { t.calc += r[4]; t.paid += r[5]; t.pending += r[6]; return t; }
  function addF(t, r) { t.times += r[5]; t.calc += r[6]; t.paid += r[7]; t.pending += r[8]; return t; }
  function rate(t) { return t && t.calc ? t.paid / t.calc * 100 : null; }
  function group(rows, key, add) {
    var m = new Map();
    rows.forEach(function (r) { var k = key(r); if (!m.has(k)) m.set(k, zero()); add(m.get(k), r); });
    return m;
  }
  function sum(rows, add) { return rows.length ? rows.reduce(add, zero()) : null; }
  function uniq(a) { return Array.from(new Set(a)); }
  function years(d) { return uniq(d.monthly.map(function (r) { return r[0]; })).sort(); }
  function units(d) {
    var m = new Map(); d.monthly.forEach(function (r) { m.set(r[1], r[2]); });
    return Array.from(m).sort(function (a, b) { return a[0].localeCompare(b[0]); });
  }
  /** ตัวกรอง: years/units/funds/cats เป็นอาร์เรย์ (ว่าง = ทั้งหมด) · year/unit เดี่ยวใช้ร่วมได้ */
  function has(list, v) { return !list || !list.length || list.indexOf(v) >= 0; }
  function base(r, f) { return (!f.year || r[0] === f.year) && (!f.unit || r[1] === f.unit) && has(f.years, r[0]) && has(f.units, r[1]); }
  function filterM(d, f) { return d.monthly.filter(function (r) { return base(r, f) && r[3] >= f.from && r[3] <= f.to; }); }
  function catOf(d, code) { return (d.categories || {})[code] || 'ไม่ระบุหมวด'; }
  function filterF(d, f) { return d.funds.filter(function (r) { return base(r, f) && has(f.funds, r[3]) && (!f.cats || !f.cats.length || f.cats.indexOf(catOf(d, r[4])) >= 0); }); }
  /** ค่าของตัวชี้วัด: calc / paid / pending / times / rate */
  function value(t, metric) { return !t ? null : metric === 'rate' ? rate(t) : t[metric]; }
  /** ตารางไขว้: key1, key2 คืนค่ากลุ่มของแถว · cells ใช้คีย์ JSON กันชื่อชนกัน */
  function pivot(rows, key1, key2, add) {
    var cells = group(rows, function (r) { return JSON.stringify([key1(r), key2(r)]); }, add);
    return { a: group(rows, key1, add), b: group(rows, key2, add), cell: function (x, y) { return cells.get(JSON.stringify([x, y])); } };
  }
  /** n อันดับแรกตามตัวชี้วัด ค่า null ไม่นำมาจัด */
  function rank(map, metric, n) {
    var list = Array.from(map.keys()).filter(function (k) { return value(map.get(k), metric) != null; })
      .sort(function (x, y) { return value(map.get(y), metric) - value(map.get(x), metric); });
    return n ? list.slice(0, n) : list;
  }
  function monthsOf(d, y) { return uniq(d.monthly.filter(function (r) { return r[0] === y; }).map(function (r) { return r[3]; })).length; }
  /** เปลี่ยนแปลง: ร้อยละ (ยอด) หรือจุดร้อยละ (rate) */
  function delta(now, before, metric) { return now == null || before == null ? null : metric === 'rate' ? now - before : before ? (now - before) / before * 100 : null; }
  /** เทียบปีก่อน (หรือปี before) ด้วยเดือนชุดเดียวกับที่ปีนั้นมีข้อมูล */
  function yoy(d, f, year, metric, before) {
    metric = metric || 'calc';
    var cur = filterM(d, Object.assign({}, f, { years: [], year: year }));
    var months = new Set(cur.map(function (r) { return r[3]; }));
    var prev = filterM(d, Object.assign({}, f, { years: [], year: before === undefined ? year - 1 : before || -1 })).filter(function (r) { return months.has(r[3]); });
    var a = sum(cur, addM), b = sum(prev, addM);
    return { cur: a, prev: b, months: months.size, pct: delta(value(a, metric), value(b, metric), metric) };
  }
  /** ผลรวมรายเดือนต้องตรงกับผลรวมกองทุนย่อย รายปีรายหน่วย (คลาดได้ไม่เกิน 1 บาท) */
  function reconcile(d) {
    var key = function (r) { return r[0] + '|' + r[1]; };
    var m = group(d.monthly, key, addM), f = group(d.funds, key, addF);
    var names = new Map(units(d));
    return uniq(Array.from(m.keys()).concat(Array.from(f.keys()))).sort().map(function (k) {
      var a = m.get(k) || zero(), b = f.get(k) || zero(), p = k.split('|');
      var diff = Math.max(Math.abs(a.calc - b.calc), Math.abs(a.paid - b.paid), Math.abs(a.pending - b.pending));
      return { year: Number(p[0]), code: p[1], name: names.get(p[1]) || p[1], monthly: a.calc, fund: b.calc, diff: diff, ok: diff <= 1 };
    });
  }
  var api = { MONTHS: MONTHS, addM: addM, addF: addF, rate: rate, group: group, sum: sum, uniq: uniq, years: years, units: units, filterM: filterM, filterF: filterF, value: value, pivot: pivot, rank: rank, monthsOf: monthsOf, delta: delta, catOf: catOf, yoy: yoy, reconcile: reconcile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(this);
