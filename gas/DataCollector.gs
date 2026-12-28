/**
 * แปลงตารางดิบ (อาร์เรย์ 2 มิติ) เป็นชุดข้อมูล รับได้ 2 แบบ
 *  1) ไฟล์รวม: มีคอลัมน์ ปีงบประมาณ และ รหัสหน่วยบริการ (เช่น รายเดือน 2566 / กองทุนย่อย 2566)
 *  2) ตารางจากหน้า สปสช. (ดาวน์โหลดหรือคัดลอกวาง): ไม่มีสองคอลัมน์นี้ จึงต้องเลือกปีและหน่วยบริการเอง
 * ไม่มีการดึงหน้า สปสช. อัตโนมัติ: การเชื่อม API กับ สปสช. ต้องขึ้นทะเบียนก่อน
 */
function cell_(v) { return String(v === null || v === undefined ? '' : v).trim(); }
function money_(v) {
  if (typeof v === 'number') return round2_(v);
  var t = cell_(v).replace(/,/g, '');
  if (t === '' || !isFinite(Number(t))) return null;
  return round2_(Number(t));
}
function column_(head, test) { for (var i = 0; i < head.length; i++) if (test.test(head[i])) return i; return -1; }

/** วางทั้งหน้า (Ctrl+A) จากเว็บ สปสช.: อ่านปี รหัสหน่วยบริการ และแยกเป็นสองตาราง */
function expandPage_(t, context, notes) {
  var v = (t.values || []).map(function (r) { return r.map(function (c) { return cell_(c).replace(/\\$/, '').trim(); }); });
  var text = v.map(function (r) { return r.join('\t'); }).join('\n');
  if (!/ระดับหน่วยบริการ|แยกตามกองทุนย่อย/.test(text) || !/1 ต\.ค\. \d{4} ถึง/.test(text)) return [t];
  var y = /1 ต\.ค\. \d{4} ถึง 30 ก\.ย\. (\d{4})/.exec(text), h = /ระดับหน่วยบริการ\s+หน่วยบริการ\s+(\d{5})\s/.exec(text);
  if (!y || !h) { notes.push(t.name + ': ต้องเป็นหน้า “ระดับหน่วยบริการ” ของโรงพยาบาลเดียว (อ่านปีหรือรหัสไม่ได้)'); return []; }
  var ctx = { year: Number(y[1]), hcode: h[1] };
  if ((context.year && Number(context.year) !== ctx.year) || (context.hcode && String(context.hcode) !== ctx.hcode)) {
    notes.push(t.name + ': หน้าที่วางเป็นปี ' + ctx.year + ' รหัส ' + ctx.hcode + ' ไม่ตรงกับที่เลือกไว้ กรุณาตรวจสอบ'); return [];
  }
  var cut = v.length, count = null;
  v.forEach(function (r, i) { if (r[0] === 'แยกตามกองทุนย่อย') cut = Math.min(cut, i); });
  v.slice(cut).forEach(function (r) { var n = /^(\d+) รายการ$/.exec(r[0] || ''); if (n && count === null) count = Number(n[1]); });
  return [{ name: t.name + ' › รายเดือน', values: v.slice(0, cut), context: ctx },
    { name: t.name + ' › กองทุนย่อย', values: v.slice(cut), context: ctx, count: count }];
}
function parseTables_(tables, context) {
  var sets = {}, notes = [];
  function setOf(year, hcode) {
    var k = year + '|' + hcode;
    if (!sets[k]) sets[k] = { year: year, hcode: hcode, monthly: [], funds: [], web: {} };
    return sets[k];
  }
  var list = [];
  tables.forEach(function (t) { list = list.concat(expandPage_(t, context, notes)); });
  list.forEach(function (t) {
    var v = t.values || [], h = -1, head, ctx = t.context || context;
    for (var i = 0; i < v.length && h < 0; i++) {
      head = v[i].map(cell_);
      if (column_(head, /^ยอดคำนวณ/) >= 0 && (head.indexOf('เดือน') >= 0 || column_(head, /^(ชื่อ)?กองทุนย่อย$/) >= 0)) h = i;
    }
    if (h < 0) return;
    var col = {
      year: column_(head, /^ปีงบประมาณ$/), hcode: column_(head, /^รหัสหน่วยบริการ$/), month: head.indexOf('เดือน'),
      fund: column_(head, /^(ชื่อ)?กองทุนย่อย$/), code: column_(head, /^รหัส(กองทุนย่อย)?$/), seq: column_(head, /^ลำดับ(รายการต้นฉบับ)?$/), times: column_(head, /^จำนวนครั้ง/),
      calc: column_(head, /^ยอดคำนวณ/), paid: column_(head, /^(ยอด)?ออก Statement/), pending: column_(head, /^(ยอด)?ยังไม่ออก/)
    };
    var isFund = col.fund >= 0;
    if (col.paid < 0 || (isFund && col.code < 0)) { notes.push(t.name + ': คอลัมน์ไม่ครบ'); return; }
    var own = col.year >= 0 && col.hcode >= 0;
    if (!own && !(ctx.year && ctx.hcode)) { notes.push(t.name + ': กรุณาเลือกปีงบประมาณและหน่วยบริการ'); return; }
    if (t.count) setOf(Number(ctx.year), String(ctx.hcode)).web.count = t.count;
    v.slice(h + 1).forEach(function (row, n) {
      var calc = money_(row[col.calc]), paid = money_(row[col.paid]);
      var year = own ? Number(row[col.year]) : Number(ctx.year), hcode = own ? cell_(row[col.hcode]) : String(ctx.hcode);
      if (row.some(function (c) { return cell_(c) === 'รวม'; })) {
        if (!own && calc !== null) setOf(year, hcode).web[isFund ? 'fund' : 'monthly'] = calc;
        return;
      }
      if (calc === null || paid === null) return; // แถวว่าง หรือเดือนที่ยังไม่มีข้อมูล ไม่เติมศูนย์
      var pending = col.pending >= 0 ? money_(row[col.pending]) : null;
      var item = { calc: calc, paid: paid, pending: pending === null ? round2_(calc - paid) : pending };
      if (isFund) {
        item.name = cell_(row[col.fund]); item.code = cell_(row[col.code]);
        item.seq = col.seq >= 0 ? Number(row[col.seq]) || n + 1 : n + 1;
        item.times = col.times >= 0 ? money_(row[col.times]) || 0 : 0;
        if (item.name) setOf(year, hcode).funds.push(item);
      } else {
        item.order = MONTHS.indexOf(cell_(row[col.month])) + 1;
        if (item.order) setOf(year, hcode).monthly.push(item);
      }
    });
  });
  return { sets: Object.keys(sets).sort().map(function (k) { return sets[k]; }), notes: notes };
}
/** ดึงจากลิงก์: Google ชีตอ่านค่าตรง, ไฟล์ .xlsx/.csv ส่งกลับให้หน้าเว็บแกะ */
function fetchLink_(url) {
  url = cell_(url);
  if (!/^https:\/\//.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
  var g = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(url);
  if (g) return { tables: SpreadsheetApp.openById(g[1]).getSheets().map(function (s) { return { name: s.getName(), values: s.getDataRange().getDisplayValues() }; }) };
  if (/^https:\/\/([\w-]+\.)*nhso\.go\.th\//.test(url)) throw new Error('ระบบไม่ดึงจากเว็บ สปสช. เอง กรุณาเปิดหน้านั้น กด “ดูทั้งหมด” คัดลอกทั้งหน้ามาวาง หรือกดปุ่ม Excel แล้วอัปโหลดไฟล์');
  var drive = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/.exec(url);
  var res = UrlFetchApp.fetch(drive ? 'https://drive.google.com/uc?export=download&id=' + drive[1] : url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('เปิดลิงก์ไม่ได้ (' + res.getResponseCode() + ')');
  var bytes = res.getContent();
  if (bytes.length > 5 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 5 MB');
  return { base64: Utilities.base64Encode(bytes) };
}
