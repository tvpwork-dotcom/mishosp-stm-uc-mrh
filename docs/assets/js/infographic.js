/* ส่วนประกอบอินโฟกราฟิก: คืน HTML อย่างเดียว ไม่คำนวณยอดเอง (ตัวเลขมาจาก app.js/calc.js)
 * ข้อความที่ส่งเข้ามาเป็นข้อความธรรมดา ไฟล์นี้ escape ให้ทุกค่า */
(function () {
  'use strict';
  /* สีเข้ม–สดคู่กับ COLORS ใน app.js ลำดับเดียวกัน ตัวหนังสือขาวอ่านได้ */
  var GRAD = [['#1E40AF', '#2563EB'], ['#9A3412', '#DB4A0B'], ['#065F46', '#059669'], ['#9D174D', '#DB2777'], ['#5B21B6', '#8B5CF6'], ['#155E75', '#0891B2'], ['#713F12', '#A16207'], ['#991B1B', '#DC2626'], ['#3730A3', '#4F46E5'], ['#3F6212', '#4D7C0F'], ['#86198F', '#C026D3'], ['#115E59', '#0D9488']];
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n) { return '<i class="fa-solid ' + n + '" aria-hidden="true"></i>'; }
  function vars(i) { var g = GRAD[i % GRAD.length]; return '--g1:' + g[0] + ';--g2:' + g[1]; }
  function head(o) {
    return '<header class="ig-head"><p class="ig-net">' + esc(o.net) + '</p><h2>' + esc(o.title) + ' <em>' + esc(o.em) + '</em></h2><p class="ig-lead">' + esc(o.lead) + '</p><p class="ig-date">' + esc(o.date) + '</p></header>';
  }
  function title(t) { return '<h3 class="ig-title"><span>' + esc(t) + '</span></h3>'; }
  function ring(p, text, color, track) {
    return '<span class="ig-ring"><svg viewBox="0 0 78 78" width="78" height="78" aria-hidden="true"><circle cx="39" cy="39" r="33" fill="none" stroke="' + track + '" stroke-width="11"/><circle cx="39" cy="39" r="33" fill="none" stroke="' + color + '" stroke-width="11" stroke-dasharray="' + (Math.max(0, Math.min(100, p || 0)) * 2.0735).toFixed(1) + ' 400" transform="rotate(-90 39 39)"/></svg><b>' + esc(text) + '</b></span>';
  }
  function box(b) {
    return '<div class="ig-box" style="' + vars(b.color) + '">' + (b.ring ? ring(b.ring[0], b.ring[1], '#FDE047', 'rgba(255,255,255,.3)') : '<span class="ig-ico">' + icon(b.icon) + '</span>') +
      '<div><h4>' + esc(b.label) + '</h4><p class="ig-num"><b>' + esc(b.value) + '</b> <small>' + esc(b.unit) + '</small></p><p class="ig-note">' + esc(b.note) + '</p></div></div>';
  }
  function bar(share) { return '<span class="ig-bar"><span style="width:' + (share > 0 ? Math.max(1.5, Math.min(100, share)) : 0).toFixed(1) + '%"></span></span>'; }
  /** การ์ดรายการ: { label, icon, value, unit, note, bar(0-100), color, top } */
  function item(cls) {
    return function (x) {
      return '<div class="' + cls + (x.top ? ' top' : '') + '" style="' + vars(x.color) + '"><span class="ig-ico">' + icon(x.icon) + '</span><div><p><span>' + esc(x.label) + '</span><span class="v"><b>' + esc(x.value) + '</b> <small>' + esc(x.unit) + '</small></span></p>' + bar(x.bar) + '<p class="ig-note">' + esc(x.note) + '</p></div></div>';
    };
  }
  function coins(c) {
    var row = new Array(21).join(icon('fa-coins'));
    return '<div class="ig-coins"><p>จากยอดคำนวณทุก 100 บาท <b>ออก Statement แล้ว ' + esc(c.text) + ' บาท</b></p><div class="row"><div class="off">' + row + '</div><div class="on" style="width:' + Math.max(0, Math.min(100, c.pct)).toFixed(2) + '%"><div>' + row + '</div></div></div></div>';
  }
  /** หน้าสรุปทั้งหน้า จัดเป็นรูป 16:9 ได้ด้วย Exporter (kind 'poster') */
  function poster(o) {
    return '<section class="ig"><button type="button" class="btn ig-save" data-poster><i class="fa-solid fa-image"></i> บันทึกเป็นรูป 16:9</button>' + head(o) + '<div class="ig-body"><div class="ig-col">' +
      '<div class="ig-top">' + o.boxes.map(box).join('') + '</div>' + (o.coins ? coins(o.coins) : '') +
      title(o.years.title) + '<div class="ig-years">' + o.years.items.map(item('ig-item light')).join('') + '</div></div><div class="ig-col">' +
      title(o.units.title) + '<div class="ig-units">' + o.units.items.map(item('ig-item')).join('') + '</div>' +
      (o.cats ? title(o.cats.title) + '<div class="ig-cats">' + o.cats.items.map(function (x) {
        return '<div class="ig-cat" style="' + vars(x.color) + '">' + ring(x.ring, x.ringText, 'var(--g2)', '#E2E8F0') + '<div><h4>' + icon(x.icon) + ' ' + esc(x.label) + '</h4><p><b>' + esc(x.value) + '</b> <small>' + esc(x.unit) + '</small></p><p class="ig-note">' + esc(x.note) + '</p></div></div>';
      }).join('') + '</div>' : '') +
      '<div class="ig-points"><h3>' + icon('fa-lightbulb') + ' ประเด็นสำคัญ</h3><ol>' + o.points.map(function (t, i) { return '<li style="' + vars(i) + '"><b>' + (i + 1) + '</b><span>' + esc(t) + '</span></li>'; }).join('') + '</ol></div>' +
      '</div></div><footer class="ig-foot">' + esc(o.foot) + '</footer></section>';
  }
  /** แถบหัวของแท็บอื่น + การ์ดตัวเลขเด่น */
  function hero(o) {
    return '<section class="hero">' + head(o) + '<div class="ig-top four">' + o.boxes.map(box).join('') + '</div></section>';
  }
  window.Info = { poster: poster, hero: hero, GRAD: GRAD };
})();
