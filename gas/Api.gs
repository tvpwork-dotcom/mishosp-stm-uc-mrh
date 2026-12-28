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
