/* ตัวกรองแบบเลือกได้หลายค่า: MultiSelect(el, {label, all, options:[[ค่า, ข้อความ, คำค้นเพิ่ม]], value:[], quick:[[ข้อความ, อาร์เรย์ค่า]], search}, onChange)
 * ไม่เลือกเลย = ไม่กรอง (ทั้งหมด) */
(function () {
  'use strict';
  var opened = null;
  function close() { if (opened) { opened.classList.remove('open'); opened.querySelector('.ms-btn').setAttribute('aria-expanded', 'false'); opened = null; } }
  document.addEventListener('click', function (e) { if (opened && !opened.contains(e.target)) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && opened) { var b = opened.querySelector('.ms-btn'); close(); b.focus(); } });
  function node(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; }

  window.MultiSelect = function (el, o, onChange) {
    var value = o.value.slice(), timer;
    el.className = 'ms'; el.textContent = '';
    var btn = node('button', 'ms-btn'), panel = node('div', 'ms-panel'), quick = node('div', 'ms-quick'), list = node('div', 'ms-list');
    btn.setAttribute('aria-expanded', 'false');
    el.appendChild(node('span', 'ms-label', o.label)); el.appendChild(btn); el.appendChild(panel);
    [[o.all, []]].concat(o.quick || []).forEach(function (q) {
      var b = node('button', '', q[0]); b.onclick = function () { set(q[1]); }; quick.appendChild(b);
    });
    panel.appendChild(quick);
    if (o.search) {
      var s = node('input'); s.type = 'search'; s.placeholder = 'ค้นหาชื่อหรือรหัส'; s.setAttribute('aria-label', 'ค้นหา' + o.label);
      s.oninput = function () { var q = s.value.trim().toLowerCase(); Array.from(list.children).forEach(function (l) { l.hidden = !!q && l.dataset.q.indexOf(q) < 0; }); };
      panel.appendChild(s);
    }
    panel.appendChild(list);
    o.options.forEach(function (x) {
      var l = node('label'), c = node('input'); c.type = 'checkbox'; c.value = x[0];
      l.dataset.q = (x[1] + ' ' + (x[2] || '')).toLowerCase();
      c.onchange = function () { set(o.options.map(function (y) { return y[0]; }).filter(function (v) { return v === x[0] ? c.checked : value.indexOf(v) >= 0; })); };
      l.appendChild(c); l.appendChild(node('span', '', x[1])); list.appendChild(l);
    });
    function paint() {
      Array.from(list.children).forEach(function (l, i) { l.firstChild.checked = value.indexOf(o.options[i][0]) >= 0; });
      var names = o.options.filter(function (x) { return value.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; });
      btn.textContent = !names.length ? o.all : names.length <= (o.show || 1) ? names.join(', ') : 'เลือก ' + names.length + ' รายการ';
      btn.title = names.join(', ');
    }
    function set(v) { value = v.slice(); paint(); clearTimeout(timer); timer = setTimeout(function () { onChange(value.slice()); }, 200); }
    btn.onclick = function () { var was = opened === el; close(); if (!was) { el.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); opened = el; } };
    paint();
  };
})();
