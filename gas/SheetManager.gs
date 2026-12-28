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
