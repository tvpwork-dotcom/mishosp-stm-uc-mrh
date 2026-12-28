/* จำลองบริการของ Apps Script ในหน่วยความจำ สำหรับทดสอบด้วย node */
const fs = require('fs'), vm = require('vm'), path = require('path');
module.exports = function (opts = {}) {
  const sheets = new Map(), props = new Map(Object.entries({ SPREADSHEET_ID: 'id', ADMIN_EMAILS: 'admin@test.local', AUTH_URL: 'x' })), cache = new Map();
  const state = { user: 'admin@test.local', reply: { ok: true, site: 'statement' }, failWrite: '' };
  function sheet(name, data) {
    const sh = {
      data, getName: () => sh.name, name,
      getLastRow: () => { let n = sh.data.length; while (n && sh.data[n - 1].every((v) => v === '')) n--; return n; },
      getMaxRows: () => 100000, insertRowsAfter() {}, setFrozenRows() {}, hideSheet() { return sh; },
      clearContents() { sh.data = []; },
      setName(n) { sheets.delete(sh.name); sh.name = n; sheets.set(n, sh); return sh; },
      copyTo: () => sheet('copy of ' + sh.name, sh.data.map((r) => r.slice())),
      getDataRange: () => sh.getRange(1, 1, sh.getLastRow() || 1, (sh.data[0] || ['']).length),
      getRange(r, c, nr, nc) {
        const range = {
          setNumberFormat: () => range,
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (sh.data[r - 1 + i] || [])[c - 1 + j] ?? '')),
          getDisplayValues: () => range.getValues().map((x) => x.map(String)),
          setValues(v) { if (state.failWrite === sh.name) { state.failWrite = ''; throw new Error('write failed'); } v.forEach((row, i) => { const t = (sh.data[r - 1 + i] ||= []); row.forEach((x, j) => { t[c - 1 + j] = x; }); }); return range; },
          clearContent() { for (let i = 0; i < nr; i++) if (sh.data[r - 1 + i]) sh.data[r - 1 + i] = sh.data[r - 1 + i].map(() => ''); return range; }
        };
        return range;
      }
    };
    sheets.set(name, sh);
    return sh;
  }
  const ss = { getSheetByName: (n) => sheets.get(n) || null, insertSheet: (n) => sheet(n, []), deleteSheet: (s) => sheets.delete(s.name), getSheets: () => [...sheets.values()], getUrl: () => 'url', getId: () => 'id' };
  let uuid = 0;
  const ctx = vm.createContext({
    console, Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) || null, setProperty: (k, v) => props.set(k, v), deleteProperty: (k) => props.delete(k) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])), putAll: (o) => Object.entries(o).forEach(([k, v]) => cache.set(k, v)), put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    SpreadsheetApp: { openById: () => ss, create: () => ss },
    Session: { getActiveUser: () => ({ getEmail: () => state.user }), getEffectiveUser: () => ({ getEmail: () => 'admin@test.local' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: () => opts.now || '2026-12-29 02:00:00', getUuid: () => 'u' + ++uuid + 'xxxx' },
    UrlFetchApp: { fetch: () => ({ getContentText: () => JSON.stringify(state.reply) }) },
    ContentService: { MimeType: { JSON: 'j' }, createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }) }
  });
  const dir = path.join(__dirname, '..', 'gas');
  fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx));
  ctx.setup();
  const ask = (extra) => ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ action: 'data', session: 's' }, extra)) } });
  return { ctx, sheets, state, ask };
};
