/* ส่งออกการ์ดเป็น PNG / PDF (A4 แนวนอน) วาดเป็นภาพทั้งหน้าเพื่อให้ตัวอักษรไทยตรงกับหน้าจอ
 * Exporter.run({ kind:'png'|'pdf'|'poster' (รูปเดียว 16:9), parts:[{el, mode:'all'|'chart'|'table'}], drawChart(id, canvas), title, scope, foot, name }) */
(function () {
  'use strict';
  var LIBS = { html2canvas: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js' };
  var WIDTH = 1300, PAD = 24, HEAD = 62, FOOT = 30, GAP = 14, FONT = '"Noto Sans Thai",sans-serif';
  var PAGE_W = WIDTH + PAD * 2, PDF_H = Math.floor(PAGE_W * 210 / 297), PNG_H = 7600;
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var MAX_AREA = IOS ? 16e6 : 1e8, busy = false;

  function lib(name) {
    if (window[name]) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = LIBS[name]; s.onload = ok;
      s.onerror = function () { s.remove(); no(new Error('โหลดตัวส่งออกไม่สำเร็จ')); };
      document.head.appendChild(s);
    });
  }
  function drop(root, sel) { root.querySelectorAll(sel).forEach(function (n) { n.remove(); }); }

  /** วาดหนึ่งส่วนเป็น canvas พร้อมตำแหน่งที่ตัดหน้าได้ (ไม่ตัดกลางแถวหรือกลางกราฟ) */
  async function shoot(part, drawChart) {
    var holder = document.createElement('div'), n = part.el.cloneNode(true), made = [];
    holder.className = 'export-holder'; holder.style.width = WIDTH + 'px';
    drop(n, '.tools,.card-exp,.ig-save');
    if (part.mode === 'chart') drop(n, '.table-wrap');
    /* ทั้งแท็บ: ตารางยาวใต้กราฟซ้ำกับตารางสรุปของแท็บ จึงไม่ใส่ (ส่งออกแยกได้จากปุ่มของตารางนั้น) */
    if (part.mode === 'all') n.querySelectorAll('.chart-table').forEach(function (t) { if (t.querySelectorAll('tbody tr').length > 15) t.remove(); });
    if (part.mode === 'table') drop(n, '.chart-box,.analysis,.rank,.tmap,.tmap-key,.fp-grid');
    holder.appendChild(n); document.body.appendChild(holder);
    try {
      var wide = Array.from(n.querySelectorAll('table')).reduce(function (m, t) { return Math.max(m, t.offsetWidth + 40); }, WIDTH);
      if (n.classList.contains('ig')) wide = fit(n, holder);
      holder.style.width = wide + 'px';
      n.querySelectorAll('canvas').forEach(function (c) { var id = c.id; c.removeAttribute('id'); made.push(drawChart(id, c)); });
      var top = n.getBoundingClientRect().top, h = Math.ceil(n.getBoundingClientRect().height);
      var bottom = function (e) { return e.getBoundingClientRect().bottom - top; };
      var breaks = Array.from(n.querySelectorAll('tbody tr,.chart-box,.analysis,.rank li,.tmap,.fp')).map(bottom).sort(function (a, b) { return a - b; });
      /* กราฟยาวตัดหน้าได้ระหว่างรายการ ไม่ตัดกลางแท่ง */
      made.forEach(function (c) {
        if (!c || !c.canvas || !c.canvas.closest('.long')) return;
        var y = c.canvas.getBoundingClientRect().top - top, ax = c.scales.y, step = ax.height / c.data.labels.length;
        c.data.labels.forEach(function (_, i) { breaks.push(y + ax.top + step * (i + 1)); });
      });
      breaks.sort(function (a, b) { return a - b; });
      var tables = Array.from(n.querySelectorAll('table')).map(function (t) { var r = t.tHead.getBoundingClientRect(); return { y: r.top - top, h: r.height, end: bottom(t) }; });
      var scale = Math.min(2, 16000 / h, Math.sqrt(MAX_AREA / (wide * h)));
      var canvas = await html2canvas(n, { scale: scale, backgroundColor: '#ffffff', logging: false });
      return { canvas: canvas, scale: scale, w: wide, h: h, breaks: breaks, tables: tables };
    } finally { made.forEach(function (c) { if (c) c.destroy(); }); holder.remove(); }
  }

  /** จัดอินโฟกราฟิกเป็นแนวนอนสองคอลัมน์ ขยายความกว้างจนได้สัดส่วน 16:9 */
  function fit(n, holder) {
    var w = 1920;
    n.classList.add('ig-export');
    for (var i = 0; i < 10; i++) {
      holder.style.width = w + 'px';
      var next = Math.ceil(n.offsetHeight * 16 / 9);
      if (next <= w + 2) break;
      w = Math.ceil((w + next) / 2) + 2;
    }
    n.style.minHeight = Math.round(w * 9 / 16) + 'px';
    return w;
  }
  function poster(s) {
    var out = document.createElement('canvas'), W = 3840, H = 2160, k = Math.min(W / s.canvas.width, H / s.canvas.height), c = out.getContext('2d');
    out.width = W; out.height = H; c.fillStyle = '#EFF8FF'; c.fillRect(0, 0, W, H); c.imageSmoothingQuality = 'high';
    c.drawImage(s.canvas, (W - s.canvas.width * k) / 2, (H - s.canvas.height * k) / 2, s.canvas.width * k, s.canvas.height * k);
    return new Promise(function (ok, no) { out.toBlob(function (b) { if (b) ok(b); else no(new Error('ภาพใหญ่เกินไป')); }, 'image/png'); });
  }

  function pager(o, limit, emit) {
    var k = IOS ? 1 : 2, page = null, y = 0, no = 0;
    function start() {
      page = document.createElement('canvas'); page.width = PAGE_W * k; page.height = limit * k;
      var c = page.getContext('2d'); c.scale(k, k); c.fillStyle = '#fff'; c.fillRect(0, 0, PAGE_W, limit);
      c.textBaseline = 'middle'; c.fillStyle = '#1D4ED8'; c.font = '700 19px ' + FONT; c.fillText(o.title, PAD, 22, WIDTH);
      c.fillStyle = '#475569'; c.font = '500 13px ' + FONT; c.fillText(o.scope, PAD, 45, WIDTH);
      y = HEAD; no++;
    }
    function end() {
      if (!page) return;
      var h = o.kind === 'png' ? y + FOOT : limit, out = page;
      if (h < limit) { out = document.createElement('canvas'); out.width = page.width; out.height = Math.ceil(h * k); out.getContext('2d').drawImage(page, 0, 0); }
      var c = out.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.textBaseline = 'middle'; c.fillStyle = '#64748B'; c.font = '400 11px ' + FONT;
      c.textAlign = 'left'; c.fillText(o.foot, PAD, h - 14, WIDTH - 70); c.textAlign = 'right'; c.fillText('หน้า ' + no, PAD + WIDTH, h - 14);
      page = null; return emit(out);
    }
    function paste(s, from, height) {
      var f = WIDTH / s.w;
      page.getContext('2d').drawImage(s.canvas, 0, from * s.scale, s.canvas.width, height * s.scale, PAD, y, WIDTH, height * f);
      y += height * f;
    }
    return {
      add: async function (s) {
        var f = WIDTH / s.w, room = function () { return (limit - FOOT - y) / f; };
        /* เกินหน้าเล็กน้อย: ย่อให้พอดี (ไม่ต่ำกว่า 75%) ไม่พอจริงจึงขึ้นหน้าใหม่ */
        if (page && s.h > room()) {
          var shrink = room() / s.h;
          if (shrink >= .75) { var w = WIDTH * shrink; page.getContext('2d').drawImage(s.canvas, PAD + (WIDTH - w) / 2, y, w, s.h * f * shrink); y += s.h * f * shrink + GAP; return; }
          await end();
        }
        if (!page) start();
        var pos = 0;
        while (pos < s.h - 1) {
          var head = pos && s.tables.filter(function (t) { return pos >= t.y + t.h && pos < t.end - 1; })[0];
          if (head) paste(s, head.y, head.h);
          var max = pos + room(), cut = s.h;
          if (max < s.h) { var fit = s.breaks.filter(function (b) { return b > pos + 1 && b <= max; }); cut = fit.length ? fit[fit.length - 1] : max; }
          paste(s, pos, cut - pos); pos = cut;
          if (pos < s.h - 1) { await end(); start(); }
        }
        y += GAP;
      }, end: end
    };
  }
  function download(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }

  async function run(o) {
    if (busy) return; busy = true;
    var box = document.createElement('div'); box.className = 'export-busy'; box.setAttribute('role', 'status'); document.body.appendChild(box);
    var say = function (t) { box.textContent = t; };
    try {
      say('กำลังเตรียมไฟล์…');
      await lib('html2canvas'); if (o.kind === 'pdf') await lib('jspdf');
      if (document.fonts) await document.fonts.ready;
      if (o.kind === 'poster') {
        say('กำลังสร้างรูป 16:9…'); await new Promise(function (r) { setTimeout(r, 30); });
        download(await poster(await shoot(o.parts[0], o.drawChart)), o.name + '.png'); box.remove(); return;
      }
      var pdf = o.kind === 'pdf' ? new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true }) : null, count = 0, pngs = [];
      var p = pager(o, pdf ? PDF_H : PNG_H, async function (canvas) {
        count++;
        if (pdf) { if (count > 1) pdf.addPage(); pdf.addImage(canvas.toDataURL('image/jpeg', .85), 'JPEG', 0, 0, 297, 210); }
        else pngs.push(await new Promise(function (ok, no) { canvas.toBlob(function (b) { if (b) ok(b); else no(new Error('ภาพใหญ่เกินไป')); }, 'image/png'); }));
      });
      for (var i = 0; i < o.parts.length; i++) {
        say('กำลังสร้าง ' + o.kind.toUpperCase() + ' ' + (i + 1) + '/' + o.parts.length + '…');
        await new Promise(function (r) { setTimeout(r, 30); });
        await p.add(await shoot(o.parts[i], o.drawChart));
      }
      await p.end();
      if (pdf) download(pdf.output('blob'), o.name + '.pdf');
      else for (var j = 0; j < pngs.length; j++) { download(pngs[j], o.name + (pngs.length > 1 ? '_' + (j + 1) : '') + '.png'); await new Promise(function (r) { setTimeout(r, 300); }); }
      box.remove();
    } catch (e) {
      console.error(e); say('ส่งออกไม่สำเร็จ กรุณาลองใหม่'); setTimeout(function () { box.remove(); }, 4000);
    } finally { busy = false; }
  }
  window.Exporter = { run: run };
})();
