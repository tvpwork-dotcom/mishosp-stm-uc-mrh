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
