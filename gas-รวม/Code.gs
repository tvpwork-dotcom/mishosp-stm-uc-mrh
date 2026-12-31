// ไฟล์รวมสำหรับวางครั้งเดียว สร้างจากโฟลเดอร์ gas/ (แก้โค้ดที่ gas/ แล้วสร้างใหม่)
/** ค่าคงที่และโครงสร้างชีต (ค่าลับและ ID อยู่ใน Script Properties เท่านั้น) */
var SITE = 'statement';
var SOURCE_URL = 'https://mishos.nhso.go.th/mis_hos/#/reports/statement';
var YEAR_FIRST = 2566;
var MONTHS = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
var HOSPITALS = [['10719', 'รพ.ศรีสังวาลย์'], ['11203', 'รพ.ขุนยวม'], ['11204', 'รพ.ปาย'], ['11205', 'รพ.แม่สะเรียง'], ['11206', 'รพ.แม่ลาน้อย'], ['11207', 'รพ.สบเมย'], ['11208', 'รพ.ปางมะผ้า']];
var SCHEMA = {
  HOSPITAL_MASTER: ['รหัสหน่วยบริการ', 'ชื่อหน่วยบริการ', 'จังหวัด', 'สถานะใช้งาน'],
  STATEMENT_YEARLY: ['ปีงบประมาณ', 'รหัสหน่วยบริการ', 'ชื่อหน่วยบริการ', 'จำนวนเดือนที่มีข้อมูล', 'จำนวนรายการกองทุนย่อย', 'จำนวนครั้ง', 'ยอดคำนวณ', 'ยอดออก Statement แล้ว', 'ยอดยังไม่ออก Statement', 'ร้อยละออก Statement', 'วันที่และเวลาดึงข้อมูล'],
  STATEMENT_MONTHLY: ['ปีงบประมาณ', 'ปีปฏิทิน พ.ศ.', 'เดือน', 'ลำดับเดือนปีงบประมาณ', 'รหัสหน่วยบริการ', 'ชื่อหน่วยบริการ', 'ยอดคำนวณ', 'ยอดออก Statement แล้ว', 'ยอดยังไม่ออก Statement', 'ร้อยละออก Statement', 'วันที่และเวลาดึงข้อมูล'],
  STATEMENT_FUND: ['ปีงบประมาณ', 'รหัสหน่วยบริการ', 'ชื่อหน่วยบริการ', 'ลำดับรายการต้นฉบับ', 'รหัสกองทุนย่อย', 'ชื่อกองทุนย่อย', 'จำนวนครั้ง', 'ยอดคำนวณ', 'ยอดออก Statement แล้ว', 'ยอดยังไม่ออก Statement', 'ร้อยละออก Statement', 'วันที่และเวลาดึงข้อมูล'],
  FUND_MASTER: ['รหัสกองทุนย่อย', 'ชื่อกองทุน', 'หมวดหมู่กองทุน', 'สถานะใช้งาน'],
  DATA_VALIDATION: ['ปีงบประมาณ', 'รหัสหน่วยบริการ', 'ชื่อหน่วยบริการ', 'ยอดรวมจากเว็บไซต์', 'ยอดรวมจากข้อมูลรายเดือน', 'ยอดรวมจากกองทุนย่อย', 'ผลต่าง', 'สถานะการตรวจสอบ'],
  UPDATE_LOG: ['Batch ID', 'วันที่และเวลา', 'ปีงบประมาณ', 'รหัสหน่วยบริการ', 'จำนวนรายการที่ดึงได้', 'สถานะ', 'รายละเอียดข้อผิดพลาด', 'ระยะเวลาประมวลผล (วินาที)'],
  CONFIG: ['รายการ', 'ค่า']
};
var DATA_SHEETS = ['STATEMENT_YEARLY', 'STATEMENT_MONTHLY', 'STATEMENT_FUND', 'DATA_VALIDATION'];
/** หมวดเริ่มต้นของกองทุน แก้ได้ในชีต FUND_MASTER (ระบบไม่ทับค่าที่แก้) */
function category_(code) {
  if (/(CS|LG)$/.test(code)) return 'ข้าราชการ/ท้องถิ่น';
  if (/^IP/.test(code)) return 'ผู้ป่วยใน';
  if (/^(OP|WALKIN)/.test(code)) return 'ผู้ป่วยนอก';
  return 'บริการเฉพาะและอื่นๆ';
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss'); }

/** อ่านเขียน Google Sheet */
var TEXT_COLUMNS = /รหัส|เดือน$|Batch|วันที่|^ค่า$/;
function ss_() { return SpreadsheetApp.openById(prop_('SPREADSHEET_ID')); }
/** สร้างชีตใหม่ (ถ้ายังไม่มี SPREADSHEET_ID) และเติมแท็บที่ขาด รันจากตัวแก้ไขได้ซ้ำโดยข้อมูลไม่หาย */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!prop_('SPREADSHEET_ID')) props.setProperty('SPREADSHEET_ID', SpreadsheetApp.create('NHSO Statement-UC แม่ฮ่องสอน').getId());
  if (!prop_('ADMIN_EMAILS')) props.setProperty('ADMIN_EMAILS', Session.getEffectiveUser().getEmail());
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) { if (!ss.getSheetByName(name)) writeRows_(name, []); });
  if (!readRows_('HOSPITAL_MASTER').length) writeRows_('HOSPITAL_MASTER', HOSPITALS.map(function (h) { return [h[0], h[1], 'แม่ฮ่องสอน', 'ใช้งาน']; }));
  Logger.log(ss.getUrl());
}
function readRows_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, SCHEMA[name].length).getValues().filter(function (r) { return r.join('') !== ''; });
}
function writeRows_(name, rows) {
  var ss = ss_(), head = SCHEMA[name], sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var all = [head].concat(rows);
  if (sh.getMaxRows() < all.length) sh.insertRowsAfter(sh.getMaxRows(), all.length - sh.getMaxRows());
  head.forEach(function (h, i) { if (TEXT_COLUMNS.test(h)) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
  sh.getRange(1, 1, all.length, head.length).setValues(all);
  if (sh.getLastRow() > all.length) sh.getRange(all.length + 1, 1, sh.getLastRow() - all.length, head.length).clearContent();
  sh.setFrozenRows(1);
}
function backup_() {
  var ss = ss_();
  DATA_SHEETS.forEach(function (name) {
    var old = ss.getSheetByName('BK_' + name);
    if (old) ss.deleteSheet(old);
    ss.getSheetByName(name).copyTo(ss).setName('BK_' + name).hideSheet();
  });
}
function restore_() {
  var ss = ss_();
  DATA_SHEETS.forEach(function (name) {
    var bk = ss.getSheetByName('BK_' + name);
    if (!bk) throw new Error('ยังไม่มีข้อมูลสำรอง');
    var rows = bk.getLastRow() < 2 ? [] : bk.getRange(2, 1, bk.getLastRow() - 1, SCHEMA[name].length).getValues();
    writeRows_(name, rows);
  });
}

/** กติกาตรวจสอบหนึ่งชุด (ปีงบ + หน่วยบริการ); errors = ห้ามบันทึกชุดนั้น */
function round2_(n) { return Math.round(n * 100) / 100; }
function rate_(calc, paid) { return calc ? round2_(paid / calc * 100) : 'N/A'; }
function total_(rows, k) { return round2_(rows.reduce(function (s, r) { return s + r[k]; }, 0)); }

function validateSet_(set, hospitals, thisYear) {
  var errors = [], warnings = [], m = set.monthly, f = set.funds;
  if (!hospitals[set.hcode]) errors.push('ไม่พบรหัสหน่วยบริการใน HOSPITAL_MASTER');
  if (!(set.year >= YEAR_FIRST && set.year <= thisYear)) errors.push('ปีงบประมาณไม่ถูกต้อง');
  if (!m.length) errors.push('ไม่มีตารางสรุปรายเดือน');
  if (!f.length) errors.push('ไม่มีตารางกองทุนย่อย');
  var seen = {};
  m.forEach(function (r) { if (seen[r.order]) errors.push('เดือน ' + MONTHS[r.order - 1] + ' ซ้ำ'); seen[r.order] = true; });
  var split = m.concat(f).filter(function (r) { return Math.abs(r.calc - r.paid - r.pending) > 1; }).length;
  if (split) errors.push('ยอดคำนวณไม่เท่ากับ ออกแล้ว + ยังไม่ออก จำนวน ' + split + ' แถว');
  var mt = total_(m, 'calc'), ft = total_(f, 'calc');
  if (m.length && f.length && (Math.abs(mt - ft) > 1 || Math.abs(total_(m, 'paid') - total_(f, 'paid')) > 1)) {
    errors.push('ผลรวมรายเดือน (' + mt + ') ไม่ตรงกับกองทุนย่อย (' + ft + ') ตรวจว่าแสดงกองทุนครบทุกรายการแล้ว');
  }
  if (set.web.count && set.web.count !== f.length) errors.push('หน้าเว็บระบุกองทุน ' + set.web.count + ' รายการ แต่อ่านได้ ' + f.length + ' กรุณากด “ดูทั้งหมด” ก่อนคัดลอก');
  [['monthly', mt], ['fund', ft]].forEach(function (p) {
    var web = set.web[p[0]];
    if (web !== undefined && Math.abs(web - p[1]) > 1) errors.push('ยอดแถว "รวม" (' + web + ') ไม่ตรงกับผลบวกรายการ (' + p[1] + ')');
  });
  return { errors: errors, warnings: warnings, monthlyTotal: mt, fundTotal: ft };
}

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

/**
 * หลังบ้านข้อมูล Statement-UC (โปรเจกต์ Apps Script แยกใหม่ ไม่แตะระบบเดิม)
 * Deploy 2 ชุดจากโค้ดเดียวกัน (Execute as Me)
 *   1) อ่านข้อมูลให้เว็บ: Anyone (ตรวจสิทธิ์กับระบบสมาชิกกลางทุกครั้ง)
 *   2) ผู้ดูแลนำเข้าข้อมูล: Only myself (แนะนำ) และอีเมลต้องอยู่ใน ADMIN_EMAILS
 */
function admins_() { return prop_('ADMIN_EMAILS').toLowerCase().split(/[,;\s]+/).filter(String); }
function requireAdmin_() {
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email || admins_().indexOf(email) < 0) throw new Error('ไม่มีสิทธิ์');
  return email;
}
function doGet() {
  try { requireAdmin_(); } catch (e) {
    return HtmlService.createHtmlOutput('<meta charset="utf-8"><p>ไม่มีสิทธิ์เข้าหน้าผู้ดูแล กรุณาใช้บัญชี Google ที่ได้รับสิทธิ์</p>');
  }
  return HtmlService.createTemplateFromFile('Admin').evaluate().setTitle('ผู้ดูแลข้อมูล Statement-UC จังหวัดแม่ฮ่องสอน').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

function hospitals_() {
  var out = {};
  readRows_('HOSPITAL_MASTER').forEach(function (r) { if (r[3] !== 'ปิด') out[String(r[0])] = r[1]; });
  return out;
}
function thisFiscalYear_() { var p = now_().split('-'); return Number(p[0]) + 543 + (Number(p[1]) >= 10 ? 1 : 0); }

function apiAdminState() {
  requireAdmin_();
  var last = {};
  readRows_('STATEMENT_YEARLY').forEach(function (r) { last[r[0] + '|' + r[1]] = { total: r[6], at: String(r[10]) }; });
  return {
    hospitals: hospitals_(), thisYear: thisFiscalYear_(), first: YEAR_FIRST, sets: last, source: SOURCE_URL, sheet: ss_().getUrl(),
    log: readRows_('UPDATE_LOG').slice(-40).reverse().map(function (r) { return r.map(String); })
  };
}
function apiFetch(url) { requireAdmin_(); return fetchLink_(url); }

/** อ่านและตรวจ แล้วพักไว้ (staging) ยังไม่เขียนข้อมูลจริง */
function apiPreview(tables, context) {
  requireAdmin_();
  var parsed = parseTables_(tables || [], context || {}), hospitals = hospitals_(), current = {};
  readRows_('STATEMENT_YEARLY').forEach(function (r) { current[r[0] + '|' + r[1]] = Number(r[6]); });
  var batch = now_().replace(/\D/g, '') + '-' + Utilities.getUuid().slice(0, 4);
  var report = parsed.sets.map(function (s) {
    var v = validateSet_(s, hospitals, thisFiscalYear_()), old = current[s.year + '|' + s.hcode];
    if (old && Math.abs(v.monthlyTotal - old) / old > 0.5) v.warnings.push('ยอดต่างจากข้อมูลเดิมเกินร้อยละ 50 (เดิม ' + old + ')');
    s.check = v;
    return { year: s.year, hcode: s.hcode, name: hospitals[s.hcode] || '', months: s.monthly.length, funds: s.funds.length, total: v.monthlyTotal, fundTotal: v.fundTotal, exists: old !== undefined, errors: v.errors, warnings: v.warnings };
  });
  var text = JSON.stringify(parsed.sets), rows = [];
  for (var i = 0; i * 40000 < text.length; i++) rows.push([text.substr(i * 40000, 40000)]);
  var ss = ss_(), sh = ss.getSheetByName('STAGING') || ss.insertSheet('STAGING').hideSheet();
  sh.clearContents();
  if (rows.length) sh.getRange(1, 1, rows.length, 1).setNumberFormat('@').setValues(rows);
  PropertiesService.getScriptProperties().setProperty('STAGED', batch);
  return { batch: batch, sets: report, notes: parsed.notes };
}
/** บันทึกเฉพาะชุดที่ผ่านการตรวจ: แทนที่ตามปีงบ+หน่วยบริการ (กดซ้ำข้อมูลไม่ซ้ำ) */
function apiCommit(batch) {
  requireAdmin_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีการบันทึกอื่นกำลังทำงาน กรุณาลองใหม่');
  try {
    if (!batch || batch !== prop_('STAGED')) throw new Error('ข้อมูลพักหมดอายุ กรุณาตรวจสอบไฟล์ใหม่');
    var sh = ss_().getSheetByName('STAGING');
    var sets = JSON.parse(sh.getDataRange().getValues().map(function (r) { return r[0]; }).join(''));
    var started = Date.now(), result = commitSets_(sets, batch, started);
    PropertiesService.getScriptProperties().deleteProperty('STAGED');
    return result;
  } finally { lock.releaseLock(); }
}
function commitSets_(sets, batch, started) {
  var hospitals = hospitals_(), at = now_(), good = [], bad = [];
  sets.forEach(function (s) { s.check = validateSet_(s, hospitals, thisFiscalYear_()); (s.check.errors.length ? bad : good).push(s); });
  if (good.length) {
    backup_();
    try {
      var replaced = {};
      good.forEach(function (s) { replaced[s.year + '|' + s.hcode] = true; });
      var keep = function (name, y, h) { return readRows_(name).filter(function (r) { return !replaced[r[y] + '|' + r[h]]; }); };
      var monthly = keep('STATEMENT_MONTHLY', 0, 4), funds = keep('STATEMENT_FUND', 0, 1), yearly = keep('STATEMENT_YEARLY', 0, 1), checks = keep('DATA_VALIDATION', 0, 1);
      var master = readRows_('FUND_MASTER'), known = {};
      master.forEach(function (r) { known[r[0]] = true; });
      good.forEach(function (s) {
        var name = hospitals[s.hcode];
        s.monthly.forEach(function (r) { monthly.push([s.year, r.order <= 3 ? s.year - 1 : s.year, MONTHS[r.order - 1], r.order, s.hcode, name, r.calc, r.paid, r.pending, rate_(r.calc, r.paid), at]); });
        s.funds.forEach(function (r) {
          funds.push([s.year, s.hcode, name, r.seq, r.code, r.name, r.times, r.calc, r.paid, r.pending, rate_(r.calc, r.paid), at]);
          if (!known[r.code]) { known[r.code] = true; master.push([r.code, r.name, category_(r.code), 'ใช้งาน']); }
        });
        var calc = total_(s.monthly, 'calc'), paid = total_(s.monthly, 'paid');
        yearly.push([s.year, s.hcode, name, s.monthly.length, s.funds.length, total_(s.funds, 'times'), calc, paid, total_(s.monthly, 'pending'), rate_(calc, paid), at]);
        var web = s.web.monthly !== undefined ? s.web.monthly : s.web.fund;
        checks.push([s.year, s.hcode, name, web === undefined ? 'N/A' : web, s.check.monthlyTotal, s.check.fundTotal, round2_(s.check.monthlyTotal - s.check.fundTotal), 'ผ่าน']);
      });
      var order = function (cols) { return function (a, b) { for (var i = 0; i < cols.length; i++) { var x = a[cols[i]], y = b[cols[i]]; if (String(x) !== String(y)) return Number(x) - Number(y); } return 0; }; };
      writeRows_('STATEMENT_MONTHLY', monthly.sort(order([0, 4, 3])));
      writeRows_('STATEMENT_FUND', funds.sort(order([0, 1, 3])));
      writeRows_('STATEMENT_YEARLY', yearly.sort(order([0, 1])));
      writeRows_('DATA_VALIDATION', checks.sort(order([0, 1])));
      writeRows_('FUND_MASTER', master);
      writeRows_('CONFIG', [['Source URL', SOURCE_URL], ['Spreadsheet ID', prop_('SPREADSHEET_ID')], ['ปีงบประมาณเริ่มต้น', YEAR_FIRST], ['ปีงบประมาณสิ้นสุด', thisFiscalYear_()],
        ['รายชื่อหน่วยบริการ', Object.keys(hospitals).join(',')], ['วันที่อัปเดตล่าสุด', at], ['รูปแบบการอัปเดตข้อมูล', 'นำเข้าไฟล์ แทนที่ตามปีงบและหน่วยบริการ']]);
    } catch (e) { restore_(); throw e; }
    clearCache_();
  }
  var seconds = (Date.now() - started) / 1000;
  var log = readRows_('UPDATE_LOG').concat(good.concat(bad).map(function (s) {
    return [batch, at, s.year, s.hcode, s.monthly.length + s.funds.length, s.check.errors.length ? 'ไม่สำเร็จ' : 'สำเร็จ', s.check.errors.join(' · '), seconds];
  }));
  writeRows_('UPDATE_LOG', log.slice(-2000));
  return { saved: good.length, failed: bad.length };
}
function apiRestore() {
  var email = requireAdmin_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีการบันทึกอื่นกำลังทำงาน กรุณาลองใหม่');
  try {
    restore_(); clearCache_();
    writeRows_('UPDATE_LOG', readRows_('UPDATE_LOG').concat([['RESTORE', now_(), '', '', 0, 'สำเร็จ', 'ย้อนกลับชุดก่อนหน้าโดย ' + email, 0]]));
    return true;
  } finally { lock.releaseLock(); }
}
/** ส่งออก CSV ของแท็บข้อมูล */
function apiExport(name) {
  requireAdmin_();
  if (!SCHEMA[name]) throw new Error('ไม่รู้จักแท็บ');
  return [SCHEMA[name]].concat(readRows_(name)).map(function (r) { return r.map(function (v) {
    var t = String(v); if (/^[=+\-@]/.test(t) && isNaN(Number(t))) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  }).join(','); }).join('\r\n');
}
function apiClearCache() { requireAdmin_(); clearCache_(); return true; }

/** API อ่านอย่างเดียว: POST {action:'data', session, year?, month?, hcode?, fund?, type?} */
var CACHE_KEY = 'data-v2', CACHE_SECONDS = 300, PART = 30000;

function doPost(e) {
  var out;
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body || body.length > 2000) throw new Error('bad request');
    var q = JSON.parse(body);
    if (q.action !== 'data') throw new Error('bad action');
    var user = member_(q.session);
    out = user.ok ? { ok: true, admin: user.admin, data: filter_(dataset_(), q) } : user;
  } catch (err) {
    console.error(err && err.message);
    out = { ok: false, message: 'ระบบข้อมูลขัดข้อง กรุณาแจ้งผู้ดูแล' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function member_(session) {
  if (typeof session !== 'string' || !session) return { ok: false, auth: false };
  var res = UrlFetchApp.fetch(prop_('AUTH_URL'), {
    method: 'post', contentType: 'text/plain;charset=utf-8', muteHttpExceptions: true,
    payload: JSON.stringify({ action: 'whoami', session: session, site: SITE })
  });
  var r = JSON.parse(res.getContentText());
  if (r.ok && (r.admin === true || r.site === SITE)) return { ok: true, admin: r.admin === true };
  if (r.auth === false) return { ok: false, auth: false };
  return { ok: false, message: 'บัญชีนี้ไม่ได้รับสิทธิ์ใช้เว็บไซต์นี้ กรุณาติดต่อผู้ดูแลระบบ' };
}
function filter_(d, q) {
  var pass = function (r, fundRow) {
    return (!q.year || r[0] === Number(q.year)) && (!q.hcode || r[1] === String(q.hcode)) &&
      (fundRow ? !q.fund || r[4] === String(q.fund) : !q.month || r[3] === Number(q.month));
  };
  return {
    asOf: d.asOf, categories: d.categories,
    monthly: q.type === 'fund' ? [] : d.monthly.filter(function (r) { return pass(r, false); }),
    funds: q.type === 'monthly' ? [] : d.funds.filter(function (r) { return pass(r, true); })
  };
}
function clearCache_() { CacheService.getScriptCache().remove(CACHE_KEY); }
function read_() {
  var num = function (v) { return Number(v) || 0; };
  var categories = {};
  readRows_('FUND_MASTER').forEach(function (r) { categories[String(r[0])] = String(r[2]); });
  var at = readRows_('CONFIG').filter(function (r) { return r[0] === 'วันที่อัปเดตล่าสุด'; })[0];
  return {
    monthly: readRows_('STATEMENT_MONTHLY').map(function (r) { return [num(r[0]), String(r[4]), String(r[5]), num(r[3]), num(r[6]), num(r[7]), num(r[8])]; }),
    funds: readRows_('STATEMENT_FUND').map(function (r) { return [num(r[0]), String(r[1]), String(r[2]), String(r[5]), String(r[4]), num(r[6]), num(r[7]), num(r[8]), num(r[9])]; }),
    categories: categories, asOf: at ? String(at[1]) : ''
  };
}
function dataset_() {
  var cache = CacheService.getScriptCache(), n = Number(cache.get(CACHE_KEY) || 0);
  if (n) {
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(CACHE_KEY + ':' + i);
    var got = cache.getAll(keys);
    if (keys.every(function (k) { return got[k]; })) return JSON.parse(keys.map(function (k) { return got[k]; }).join(''));
  }
  var data = read_(), text = JSON.stringify(data), parts = {}, count = 0;
  for (var p = 0; p * PART < text.length; p++, count++) parts[CACHE_KEY + ':' + p] = text.substr(p * PART, PART);
  cache.putAll(parts, CACHE_SECONDS);
  cache.put(CACHE_KEY, String(count), CACHE_SECONDS);
  return data;
}
