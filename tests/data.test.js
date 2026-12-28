/* ทดสอบการนำเข้า การตรวจสอบ และสิทธิ์ ด้วยไฟล์ข้อมูลจริงใน data/ (npm install && npm test) */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const XLSX = require('xlsx'), C = require('../docs/assets/js/calc.js'), fake = require('./fake-gas.js');
const dir = path.join(__dirname, '..', 'data');
const wb = XLSX.read(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith('Statement_UC') && f.endsWith('.xlsx')))));
const tables = wb.SheetNames.map((n) => ({ name: n, values: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', range: 'A1:' + wb.Sheets[n]['!ref'].split(':')[1] }) }));
const plain = (v) => JSON.parse(JSON.stringify(v));
function loaded() { const g = fake(), p = g.ctx.apiPreview(tables, {}); return { g, p, r: g.ctx.apiCommit(p.batch) }; }

/** ตารางแบบหน้า สปสช. (ไม่มีคอลัมน์ปีและรหัส มีแถวรวม) สร้างจากข้อมูลจริงชุดเดียว */
function webTables(year, hcode, limit) {
  const rows = (name) => tables.find((t) => t.name === name + ' ' + year).values.filter((r) => String(r[2]) === hcode);
  const sum = (a, i) => Math.round(a.reduce((s, r) => s + r[i], 0) * 100) / 100;
  const m = rows('รายเดือน'), f = rows('กองทุนย่อย');
  return [
    { name: 'm', values: [['เดือน', 'ยอดคำนวณ (บาท)', 'ออก Statement แล้ว (บาท)', 'ยังไม่ออก (บาท)']].concat(m.map((r) => [r[6], r[7].toLocaleString('en-US'), r[8], r[9]]), [['รวม', sum(m, 7), sum(m, 8), sum(m, 9)]]) },
    { name: 'f', values: [['ลำดับ', 'กองทุนย่อย', 'รหัส', 'จำนวนครั้ง', 'ยอดคำนวณ (บาท)', 'ออก Statement แล้ว (บาท)']].concat(f.slice(0, limit || f.length).map((r) => [r[4], r[5], r[6], r[7], r[8], r[9]]), [['รวม', '', '', sum(f, 7), sum(f, 8), sum(f, 9)]]) }
  ];
}

test('นำเข้าไฟล์รวม: 35 ชุดผ่าน ชีตครบ ยอดตรง', () => {
  const { g, p, r } = loaded();
  assert.strictEqual(p.sets.length, 35);
  assert.deepStrictEqual(plain(r), { saved: 35, failed: 0 }, JSON.stringify(p.sets.filter((s) => s.errors.length).slice(0, 3)));
  const d = g.ask().data;
  assert.strictEqual(d.monthly.length, 357);
  assert.strictEqual(d.funds.length, 2540);
  assert.strictEqual(C.reconcile(d).filter((x) => !x.ok).length, 0);
  assert.strictEqual(Math.round(C.sum(d.monthly, C.addM).calc * 100), 818093334894);
  assert.strictEqual(g.sheets.get('STATEMENT_YEARLY').getLastRow(), 36);
  assert.strictEqual(g.ask({ year: 2570, hcode: '11205', type: 'monthly' }).data.monthly.length, 3);
});
test('นำเข้าซ้ำไม่เกิดข้อมูลซ้ำ', () => {
  const { g } = loaded();
  g.ctx.apiCommit(g.ctx.apiPreview(tables, {}).batch);
  assert.strictEqual(g.ask().data.funds.length, 2540);
});
test('ตารางแบบหน้า สปสช. แทนที่เฉพาะชุดนั้น', () => {
  const { g } = loaded();
  const p = g.ctx.apiPreview(webTables(2570, '11205'), { year: 2570, hcode: '11205' });
  assert.deepStrictEqual(plain(p.sets[0].errors), []);
  assert.strictEqual(p.sets[0].total, 15423150.56);
  assert.strictEqual(g.ctx.apiCommit(p.batch).saved, 1);
  assert.strictEqual(g.ask().data.funds.length, 2540);
});
test('กองทุนไม่ครบ (แสดงแค่ 15 รายการ) = ไม่บันทึก ข้อมูลเดิมอยู่ครบ', () => {
  const { g } = loaded();
  const p = g.ctx.apiPreview(webTables(2570, '11205', 15), { year: 2570, hcode: '11205' });
  assert.ok(p.sets[0].errors.length);
  assert.deepStrictEqual(plain(g.ctx.apiCommit(p.batch)), { saved: 0, failed: 1 });
  assert.strictEqual(g.ask().data.funds.length, 2540);
});
test('เขียนชีตล้มเหลว = คืนข้อมูลเดิม และย้อนกลับได้', () => {
  const { g } = loaded();
  const p = g.ctx.apiPreview(webTables(2570, '11205'), { year: 2570, hcode: '11205' });
  g.state.failWrite = 'STATEMENT_FUND';
  assert.throws(() => g.ctx.apiCommit(p.batch), /write failed/);
  assert.strictEqual(g.ask().data.monthly.length, 357);
  assert.strictEqual(g.ask().data.funds.length, 2540);
  g.ctx.apiRestore();
  assert.strictEqual(g.ask().data.funds.length, 2540);
});
test('สิทธิ์: อ่านต้องผ่านสมาชิกกลาง เขียนต้องเป็นผู้ดูแล', () => {
  const { g } = loaded();
  for (const reply of [{ ok: false, auth: false }, { ok: false }, { ok: true }, { ok: true, site: 'v2' }]) {
    g.state.reply = reply;
    assert.strictEqual(g.ask().data, undefined);
  }
  g.state.reply = { ok: true, admin: true };
  assert.strictEqual(g.ask().admin, true);
  for (const user of ['', 'x@test.local']) {
    g.state.user = user;
    for (const call of [() => g.ctx.apiAdminState(), () => g.ctx.apiPreview(tables, {}), () => g.ctx.apiCommit('x'), () => g.ctx.apiRestore(), () => g.ctx.apiFetch('https://a'), () => g.ctx.apiExport('CONFIG')]) assert.throws(call, /ไม่มีสิทธิ์/);
  }
});

test('วางทั้งหน้าเว็บ: อ่านปีและรหัสเอง และปฏิเสธเมื่อแสดงกองทุนไม่ครบ', () => {
  const [monthly, funds] = webTables(2570, '11205');
  const text = (t) => t.values.map((r) => r.join('\t'));
  const count = funds.values.filter((r) => /^\d+$/.test(String(r[0]))).length;
  const page = (fundLines) => [{ name: 'หน้า', values: ['1 ต.ค. 2569 ถึง 30 ก.ย. 2570', 'ระดับหน่วยบริการ', '', 'หน่วยบริการ', '11205', 'รพ.แม่สะเรียง', ...text(monthly), 'แยกตามกองทุนย่อย', count + ' รายการ', ...fundLines].map((l) => (l + '\\').split('\t')) }];
  const ok = fake().ctx.apiPreview(page(text(funds)), {}).sets;
  assert.deepStrictEqual(plain(ok.map((s) => [s.year, s.hcode, s.total, s.errors.length])), [[2570, '11205', 15423150.56, 0]]);
  assert.ok(fake().ctx.apiPreview(page(text(funds).slice(0, 16)), {}).sets[0].errors.some((e) => e.includes('ดูทั้งหมด')));
  assert.strictEqual(fake().ctx.apiPreview(page(text(funds)), { hcode: '10719' }).sets.length, 0);
});
test('ตัวกรองหลายปี หลายโรงพยาบาล หลายกองทุน และตารางไขว้: ยอดตรงกับรวมตรงจากแถว', () => {
  const d = loaded().g.ask().data, cent = (v) => Math.round(v * 100);
  const f = { years: [2568, 2569], units: ['11205', '11204'], funds: ['IP ในเขต', 'IP ข้ามเขต'] };
  const want = d.funds.filter((r) => f.years.includes(r[0]) && f.units.includes(r[1]) && f.funds.includes(r[3]));
  const rows = C.filterF(d, f), p = C.pivot(rows, (r) => r[3], (r) => r[0], C.addF);
  assert.ok(want.length > 4);
  assert.strictEqual(rows.length, want.length);
  assert.strictEqual(cent(C.sum(rows, C.addF).paid), cent(want.reduce((a, r) => a + r[7], 0)));
  let cells = 0; f.funds.forEach((n) => f.years.forEach((y) => { cells += (p.cell(n, y) || { paid: 0 }).paid; }));
  assert.strictEqual(cent(cells), cent(C.sum(rows, C.addF).paid));
  assert.strictEqual(C.filterF(d, { years: [], units: [], funds: [], cats: [] }).length, d.funds.length);
  assert.strictEqual(C.filterM(d, { years: [2570], units: [], from: 1, to: 12 }).length, 21);
});
test('เทียบปีก่อนใช้เดือนชุดเดียวกัน แม้ไม่ได้เลือกปีก่อนไว้ และร้อยละต่างเป็นจุด', () => {
  const d = loaded().g.ask().data, c = C.yoy(d, { years: [2570], units: [], from: 1, to: 12 }, 2570, 'paid');
  assert.strictEqual(c.months, 3);
  const q = (y) => d.monthly.filter((r) => r[0] === y && r[3] <= 3).reduce((a, r) => a + r[5], 0);
  assert.ok(Math.abs(c.pct - (q(2570) - q(2569)) / q(2569) * 100) < 1e-6);
  assert.strictEqual(C.delta(60, 50, 'rate'), 10);
  assert.strictEqual(C.delta(1, 0, 'paid'), null);
});
