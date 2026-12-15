// ===== Firebase (Firestore) qua REST - FILE DÙNG CHUNG =====
// Dán NGUYÊN VĂN file này vào CẢ HAI dự án (Trang học sinh và Trang giáo viên). Hai bản phải giống hệt nhau.

// ----- Tiện ích dùng chung: họ tên, tên lớp -----
// Chuẩn hóa họ tên: bỏ khoảng trắng thừa, viết hoa chữ cái đầu mỗi từ
function normName(s) {
  return String(s || '').trim().split(/\s+/).filter(Boolean)
    .map(w => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1).toLocaleLowerCase('vi')).join(' ');
}
// Sắp xếp họ tên theo TÊN (từ cuối), rồi theo cả họ tên
function nameSort(a, b) {
  const last = w => w.split(' ').pop();
  return last(a).localeCompare(last(b), 'vi') || a.localeCompare(b, 'vi');
}
// Tên lớp hợp lệ: khối 3-5, dấu chấm, rồi tên lớp là số thứ tự (vd 4.6, 5.10) hoặc tên tự đặt cho lớp ghép (vd 4.G1). Chỉ chữ, số, gạch ngang (không dùng _ và / vì là ký tự phân cách trong mã tài liệu)
const LOP_RE = /^[345]\.[A-Za-z0-9-]{1,12}$/;
// Sắp xếp tên lớp theo khối, rồi số thứ tự (4.6 đứng trước 4.10), lớp tự đặt tên xếp sau các lớp số
function lopSort(a, b) {
  const x = a.split('.'), y = b.split('.'), nx = /^\d+$/.test(x[1]), ny = /^\d+$/.test(y[1]);
  return x[0] - y[0] || (nx && ny ? x[1] - y[1] : nx ? -1 : ny ? 1 : x[1].localeCompare(y[1], 'vi', { numeric: true }));
}

// Khóa dịch vụ nằm trong Thuộc tính tập lệnh (Script Properties), tên FB_KEY = nội dung file JSON. Mỗi dự án tự có FB_KEY của mình.
// appsscript.json cần quyền https://www.googleapis.com/auth/script.external_request

let FBK = null;
function fbKey() {
  if (FBK) return FBK;
  const raw = PropertiesService.getScriptProperties().getProperty('FB_KEY');
  if (!raw) throw new Error('Chưa có FB_KEY trong Script Properties');
  FBK = JSON.parse(raw);
  return FBK;
}
const fbRoot = () => 'projects/' + fbKey().project_id + '/databases/(default)/documents';

function fbToken() {
  const c = CacheService.getScriptCache(), h = c.get('fbtok');
  if (h) return h;
  const k = fbKey(), now = Math.floor(Date.now() / 1000);
  const b64 = s => Utilities.base64EncodeWebSafe(s).replace(/=+$/, '');
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(head + '.' + claim, k.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig }, muteHttpExceptions: true });
  let j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (!j.access_token) throw new Error('Không lấy được token Firebase (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
  try { c.put('fbtok', j.access_token, 3000); } catch (e) {}
  return j.access_token;
}

// Gọi Firestore REST, tự thử lại khi quá tải/hết hạn token. path: '/sd/abc' (đọc 1 tài liệu) hoặc ':commit', ':batchGet', ':runQuery', ':runAggregationQuery'
function fbCall(method, path, body) {
  const url = 'https://firestore.googleapis.com/v1/' + fbRoot() + path;
  for (let n = 0; n < 3; n++) {
    const opt = { method: method, headers: { Authorization: 'Bearer ' + fbToken() }, muteHttpExceptions: true };
    if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
    let r;
    try { r = UrlFetchApp.fetch(url, opt); } catch (e) { if (n === 2) throw e; Utilities.sleep(500); continue; }
    const code = r.getResponseCode();
    if (code === 401) { CacheService.getScriptCache().remove('fbtok'); continue; }
    if (code === 429 || code >= 500) { Utilities.sleep(500 * (n + 1)); continue; }
    return { code: code, body: r.getContentText() };
  }
  throw new Error('Firestore không phản hồi');
}

// ----- Mã hóa / giải mã giá trị Firestore -----
function fvEnc(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (x instanceof Date) return { timestampValue: x.toISOString() };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(fvEnc) } };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'object') return { mapValue: { fields: fvFields(x) } };
  return { stringValue: String(x) };
}
function fvFields(o) { const f = {}; Object.keys(o).forEach(k => f[k] = fvEnc(o[k])); return f; }
function fvDec(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return new Date(v.timestampValue).getTime();   // thời điểm: trả về mili-giây
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fvDec);
  if ('mapValue' in v) { const o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(k => o[k] = fvDec(f[k])); return o; }
  return null;
}
const fvDoc = d => fvDec({ mapValue: { fields: (d && d.fields) || {} } });

// 12 ký tự đầu của MD5 (dùng để tạo mã không có ký tự lạ từ họ tên)
function fbHash(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(s), Utilities.Charset.UTF_8).map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('').slice(0, 12);
}

// ----- Đọc -----
function fbGetDoc(path) {
  const r = fbCall('get', '/' + path);
  if (r.code === 404) return null;
  if (r.code !== 200) throw new Error('Firestore đọc lỗi ' + r.code + ': ' + r.body.slice(0, 200));
  return fvDoc(JSON.parse(r.body));
}

// Đọc nhiều tài liệu trong MỘT lần gọi. Trả {đường dẫn: tài liệu hoặc null nếu chưa có}
function fbBatchGet(paths) {
  const out = {};
  if (!paths.length) return out;
  const root = fbRoot(), r = fbCall('post', ':batchGet', { documents: paths.map(p => root + '/' + p) });
  if (r.code !== 200) throw new Error('Firestore đọc lỗi ' + r.code + ': ' + r.body.slice(0, 200));
  paths.forEach(p => out[p] = null);
  JSON.parse(r.body).forEach(x => { if (x.found) out[x.found.name.slice(root.length + 1)] = fvDoc(x.found); });
  return out;
}

// Truy vấn một nhóm tài liệu (collection) với điều kiện where (xem fbEq / fbHas / fbPrefix). Mỗi kết quả có thêm thuộc tính __id = mã tài liệu
function fbQuery(coll, where, limit) {
  const q = { from: [{ collectionId: coll }] };
  if (where) q.where = where;
  if (limit) q.limit = limit;
  const r = fbCall('post', ':runQuery', { structuredQuery: q });
  if (r.code !== 200) throw new Error('Firestore truy vấn lỗi ' + r.code + ': ' + r.body.slice(0, 200));
  return JSON.parse(r.body).filter(x => x.document).map(x => { const d = fvDoc(x.document); d.__id = x.document.name.split('/').pop(); return d; });
}
const fbEq = (field, v) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: fvEnc(v) } });
const fbHas = (field, v) => ({ fieldFilter: { field: { fieldPath: field }, op: 'ARRAY_CONTAINS', value: fvEnc(v) } });
// Các tài liệu có mã bắt đầu bằng prefix (vd mọi tài liệu của một ngày: '2026-10-16_')
function fbPrefix(coll, prefix) {
  const base = fbRoot() + '/' + coll + '/', f = (op, v) => ({ fieldFilter: { field: { fieldPath: '__name__' }, op: op, value: { referenceValue: base + v } } });
  return { compositeFilter: { op: 'AND', filters: [f('GREATER_THAN_OR_EQUAL', prefix), f('LESS_THAN', prefix + '\uffff')] } };
}

// Gộp nhiều điều kiện (tất cả phải đúng). Nhiều điều kiện == trên các trường khác nhau chạy được mà không cần tạo chỉ mục
const fbAnd = (...fs) => ({ compositeFilter: { op: 'AND', filters: fs } });
// Trường có giá trị từ lo đến hi (cả hai đầu). Chỉ nên dùng khoảng trên MỘT trường (vd 'day'), điều kiện khác lọc trong code
const fbRange = (field, lo, hi) => fbAnd(
  { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN_OR_EQUAL', value: fvEnc(lo) } },
  { fieldFilter: { field: { fieldPath: field }, op: 'LESS_THAN_OR_EQUAL', value: fvEnc(hi) } });

// Đếm số tài liệu thỏa điều kiện where (tính phí rất ít lượt đọc)
function fbCountWhere(coll, where) {
  const r = fbCall('post', ':runAggregationQuery', { structuredAggregationQuery: { aggregations: [{ alias: 'n', count: {} }], structuredQuery: { from: [{ collectionId: coll }], where: where } } });
  if (r.code !== 200) throw new Error('Firestore đếm lỗi ' + r.code + ': ' + r.body.slice(0, 200));
  const x = JSON.parse(r.body).find(y => y.result);
  return x ? Number(fvDec(x.result.aggregateFields.n)) : 0;
}
const fbCount = (coll, field, v) => fbCountWhere(coll, fbEq(field, v));

// ----- Ghi: tạo các thao tác bằng fbW rồi gửi một lần bằng fbCommit([...]) (nhiều thao tác, một lần gọi, cùng thành công hoặc cùng thất bại) -----
const fbW = {
  set: (path, obj) => ({ update: { name: fbRoot() + '/' + path, fields: fvFields(obj) } }),   // thay cả tài liệu
  // chỉ đổi các trường trong mask (mặc định: các trường cấp 1 của obj); mask có thể là 'khóa.con' để đổi 1 trường lồng
  patch: (path, obj, mask) => ({ update: { name: fbRoot() + '/' + path, fields: fvFields(obj) }, updateMask: { fieldPaths: mask || Object.keys(obj) } }),
  // thêm các giá trị vào mảng `field` (chỉ thêm giá trị chưa có), đồng thời đặt các trường cấp 1 của obj
  append: (path, field, vals, obj) => ({ update: { name: fbRoot() + '/' + path, fields: fvFields(obj || {}) }, updateMask: { fieldPaths: Object.keys(obj || {}) },
    updateTransforms: [{ fieldPath: field, appendMissingElements: { values: vals.map(fvEnc) } }] }),
  // bỏ các giá trị khỏi mảng `field`
  remove: (path, field, vals) => ({ update: { name: fbRoot() + '/' + path, fields: {} }, updateMask: { fieldPaths: [] },
    updateTransforms: [{ fieldPath: field, removeAllFromArray: { values: vals.map(fvEnc) } }] }),
  del: path => ({ delete: fbRoot() + '/' + path })
};
function fbCommit(writes) {
  if (!writes.length) return;
  const r = fbCall('post', ':commit', { writes: writes });
  if (r.code !== 200) throw new Error('Firestore ghi lỗi ' + r.code + ': ' + r.body.slice(0, 300));
}

// CHẠY THỬ 1 LẦN sau khi dán FB_KEY: ghi rồi đọc lại một tài liệu thử (xem Nhật ký thực thi). Mong đợi dòng cuối: "OK"
function fbTest() {
  const t0 = Date.now(), id = 'ping';
  fbCommit([fbW.set('test/' + id, { at: new Date(), msg: 'xin chào' })]);
  const d = fbGetDoc('test/' + id), b = fbBatchGet(['test/' + id, 'test/khong-co']);
  Logger.log('Đọc lại: ' + JSON.stringify(d) + '  (' + (Date.now() - t0) + ' ms cho cả ghi và đọc)');
  Logger.log('Đọc nhiều: ' + (b['test/' + id] ? 'có' : 'THIẾU') + ' / ' + (b['test/khong-co'] === null ? 'null đúng' : 'SAI'));
  Logger.log('Đếm: ' + fbCount('test', 'msg', 'xin chào'));
  Logger.log(d && d.msg === 'xin chào' && b['test/' + id] && b['test/khong-co'] === null ? 'OK' : 'CHƯA ĐƯỢC');
}