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
