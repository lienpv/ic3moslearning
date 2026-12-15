// ===== Trang giáo viên IC3 - dự án Apps Script RIÊNG =====
// Toàn bộ dữ liệu (lớp, học sinh, danh sách test, vùng bấm, giao bài, bài nộp, báo hoàn thành) nằm trên Firebase; không dùng Google Sheets. Cần thêm file Fb.gs và Quiz.gs (dùng chung), Att.gs (điểm danh, chỉ dự án này) và FB_KEY.
// Mật khẩu: Cài đặt dự án -> Thuộc tính tập lệnh -> thêm ADMIN_PASSWORD.
const TZ = 'Asia/Ho_Chi_Minh';   // múi giờ để tính ngày

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('IC3 Learning :: Quản trị')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function chk(pw) {
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real || String(pw) !== real) { Utilities.sleep(1500); throw new Error('Sai mật khẩu'); }
}

function login(pw) { chk(pw); return true; }

// Bài nộp của một ngày (yyyy-MM-dd) và lớp (rỗng = tất cả lớp), đọc từ Firebase sub/
function subOfDay(day, lop) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('Ngày không hợp lệ');
  lop = String(lop || '').trim();
  return fbQuery('sub', lop ? fbAnd(fbEq('day', day), fbEq('lop', lop)) : fbEq('day', day));
}

// Báo cáo theo ngày và lớp (rỗng = tất cả): mỗi học sinh, mỗi test, các lần làm
function report(pw, day, lop) {
  chk(pw);
  const docs = subOfDay(day, lop).sort((a, b) => a.ts - b.ts), by = {};
  docs.forEach(d => {
    const L = String(d.lop || '').trim(), st = by[d.name + '|' + L] = by[d.name + '|' + L] || { name: d.name, lop: L, may: d.may, tests: {} };
    const tk = d.cd + ' - ' + d.t, t = st.tests[tk] = st.tests[tk] || { test: tk, list: [] };
    t.list.push({ h: Utilities.formatDate(new Date(d.ts), TZ, 'HH:mm'), got: d.got == null ? '' : d.got, thr: d.thr == null ? '' : d.thr, kq: d.kq || '', no: +d.no || 0 });
  });
  const students = Object.values(by).map(st => ({ name: st.name, lop: st.lop, may: st.may, tests: Object.values(st.tests) }))
    .sort((a, b) => a.lop.localeCompare(b.lop, 'vi', { numeric: true }) || a.name.localeCompare(b.name, 'vi'));
  let vio = [];
  try { vio = fbQuery('vio', lop ? fbAnd(fbEq('day', day), fbEq('lop', String(lop).trim())) : fbEq('day', day)).filter(v => +v.n > 0 || (v.log || []).length); } catch (e) { Logger.log('Đọc vi phạm lỗi: ' + e.message); }
  students.forEach(st => { st.vio = vio.filter(v => v.name === st.name && String(v.lop).trim() === st.lop).map(v => ({ id: v.id, n: +v.n || 0, st: v.st === 'dead' ? 'dead' : 'run', until: +v.lockUntil || 0, log: (v.log || []).map(x => ({ k: x.k, ms: +x.ms })) })); });
  return { students, att: docs.length };
}

// ===== Dashboard: thống kê theo ngày (day), lớp (lop, rỗng = tất cả) và biểu đồ `days` ngày kết thúc ở ngày đã chọn =====
// Đọc số liệu tổng hợp agg/ của các ngày trong khoảng. Kết quả nhớ tạm 2 phút; force = true (nút "Làm mới") để đọc lại ngay.
function dashboard(pw, day, lop, days, force) {
  chk(pw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('Ngày không hợp lệ');
  days = Math.min(30, Math.max(1, parseInt(days, 10) || 7));
  lop = String(lop || '').trim();
  const c = CacheService.getScriptCache(), key = 'dash|' + day + '|' + lop + '|' + days;
  if (!force) { const h = c.get(key); if (h) return JSON.parse(h); }
  const r = dashRaw(day, lop, days);
  try { c.put(key, JSON.stringify(r), 120); } catch (e) {}
  return r;
}

function shiftDay(day, k) {
  const t = new Date(day + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
}

function dashRaw(day, lop, days) {
  const tz = TZ, first = shiftDay(day, -(days - 1));
  const cnt = {}, cls = {}, tests = {}, who = {};
  let att = 0, pass = 0, fail = 0;
  // agg/{ngày}_{lớp}: mỗi lớp mỗi ngày một tài liệu (xem fbSaveSubmission bên trang học sinh), nên chỉ đọc vài tài liệu thay vì từng bài nộp
  fbQuery('agg', fbRange('day', first, day)).forEach(g => {
    const d = g.day, L = String(g.lop || '').trim();
    if (lop && L !== lop) return;
    const es = Object.keys(g.e || {}).map(k => g.e[k]);
    cnt[d] = (cnt[d] || 0) + es.length;
    if (d !== day) return;
    es.forEach(r => {
      att++;
      const kq = String(r.k || '').trim(), w = r.n + '|' + L;
      who[w] = 1;
      if (kq === 'Đạt') pass++; else if (kq === 'Chưa đạt') fail++;
      const c = cls[L] = cls[L] || { lop: L, ws: {}, att: 0, pass: 0, fail: 0 };
      c.ws[w] = 1; c.att++;
      if (kq === 'Đạt') c.pass++; else if (kq === 'Chưa đạt') c.fail++;
      tests[r.t] = (tests[r.t] || 0) + 1;
    });
  });
  const series = [];
  for (let i = days - 1; i >= 0; i--) { const d = shiftDay(day, -i); series.push({ d, n: cnt[d] || 0 }); }
  const byClass = Object.values(cls).map(c => ({ lop: c.lop, students: Object.keys(c.ws).length, att: c.att, pass: c.pass, fail: c.fail }))
    .sort((a, b) => a.lop.localeCompare(b.lop, 'vi', { numeric: true }));
  const top = Object.keys(tests).map(k => ({ test: k, n: tests[k] })).sort((a, b) => b.n - a.n).slice(0, 8);
  return { cards: { students: Object.keys(who).length, att, pass, fail, classes: byClass.length }, series, byClass, tests: top,
    at: Utilities.formatDate(new Date(), tz, 'HH:mm:ss') };
}

// ===== Báo hoàn thành: Firebase rep/{ngày}_{lớp} do trang học sinh ghi. Mỗi lần báo là một trường n{số nhiệm vụ}_{mã tên} = {name, no, may, ms, h} =====
const DAY_OK = /^\d{4}-\d{2}-\d{2}$/;
const repKey = (no, name) => 'n' + no + '_' + fbHash(name);

function repList(pw, day, lop) {
  chk(pw);
  if (!DAY_OK.test(String(day))) throw new Error('Ngày không hợp lệ');
  lop = String(lop || '').trim();
  const docs = lop ? [fbGetDoc('rep/' + day + '_' + lop)] : fbQuery('rep', fbPrefix('rep', day + '_')), rows = [];
  docs.forEach(d => {
    if (!d) return;
    Object.keys(d).forEach(k => {
      const x = d[k];
      if (/^n\d+_/.test(k) && x && typeof x === 'object') rows.push({ h: String(x.h || ''), lop: String(d.lop || ''), name: String(x.name || ''), no: +x.no || 0, may: String(x.may || '') });
    });
  });
  return { rows: rows.sort((a, b) => a.h.localeCompare(b.h)) };
}

// ===== Giao bài: "Nhiệm vụ bài học" =====
// Firebase asg/{ngày}_{lớp} = { day, lop, ids: [Mã test], tasks: [{ no, at, items: [{ id, times, thr }] }] }: mỗi lớp mỗi ngày MỘT tài liệu, có thể nhiều nhiệm vụ (no = 1, 2, 3...)
// Firebase cls/{lớp} = { lop, days: [các ngày đã từng giao] }: để tìm nhiệm vụ gần nhất cho nút "Sao chép"
const asgPath = (day, lop) => 'asg/' + day + '_' + lop;
const asgIds = tasks => { const ids = []; tasks.forEach(t => (t.items || []).forEach(x => { if (ids.indexOf(String(x.id)) < 0) ids.push(String(x.id)); })); return ids; };

// Tên chủ đề/test lấy từ tab Topic theo Mã (đổi tên trong Topic thì nhiệm vụ đổi theo); Mã không còn trong Topic thì bỏ qua
function asgItems(items, byId) {
  return (items || []).map(x => { const t = byId[String(x.id)]; return t ? { cd: t.cd, t: t.t, times: +x.times, thr: +x.thr } : null; }).filter(Boolean);
}
function topicById() { const m = {}; topicRows().forEach(x => m[x.id] = x); return m; }

// Các bài test của một khối (từ meta/topics), theo thứ tự trong danh sách
function giaoTests(pw, khoi) {
  chk(pw);
  return topicRows().filter(x => x.khoi === String(khoi)).map(x => ({ id: x.id, cd: x.cd, t: x.t }));
}

// Các nhiệm vụ bài học của một lớp trong một ngày (yyyy-MM-dd), theo thứ tự 1, 2, 3...
function giaoList(pw, day, lop) {
  chk(pw);
  if (!DAY_OK.test(String(day)) || !LOP_RE.test(String(lop))) throw new Error('Ngày hoặc lớp không hợp lệ');
  const byId = topicById(), d = fbGetDoc(asgPath(day, lop));
  const tasks = ((d && d.tasks) || []).map(t => ({ no: +t.no, items: asgItems(t.items, byId) })).filter(t => t.items.length).sort((a, b) => a.no - b.no);
  // prev: nhiệm vụ cuối cùng của ngày gần nhất TRƯỚC ngày đang xem mà lớp này có giao (null nếu chưa có) - để nút "Sao chép"
  let prev = null;
  const cls = fbGetDoc('cls/' + lop), cand = ((cls && cls.days) || []).filter(x => x < day).sort().reverse().slice(0, 8);
  if (cand.length) {
    const docs = fbBatchGet(cand.map(x => asgPath(x, lop)));
    for (const x of cand) {
      const pd = docs[asgPath(x, lop)], pt = ((pd && pd.tasks) || []).slice().sort((a, b) => a.no - b.no);
      const items = pt.length ? asgItems(pt[pt.length - 1].items, byId) : [];
      if (items.length) { prev = { day: x, items }; break; }
    }
  }
  return { tasks, prev };
}

// Số nhiệm vụ đã có của từng lớp trong khối vào ngày `day` (để cảnh báo khi sao chép)
function giaoCounts(pw, day, khoi) {
  chk(pw);
  if (!DAY_OK.test(String(day)) || !/^[345]$/.test(String(khoi))) throw new Error('Ngày hoặc khối không hợp lệ');
  const lops = classNamesRaw().filter(l => l.split('.')[0] === String(khoi));
  const docs = fbBatchGet(lops.map(l => asgPath(day, l))), out = {};
  lops.forEach(l => { const n = ((docs[asgPath(day, l)] || {}).tasks || []).length; if (n) out[l] = n; });
  return out;
}

// no = 0: thêm nhiệm vụ mới cho từng lớp trong lops; no > 0: thay nội dung nhiệm vụ số `no` của đúng 1 lớp
function giaoSave(pw, day, lops, items, no) {
  chk(pw);
  no = parseInt(no, 10) || 0;
  if (!DAY_OK.test(String(day))) throw new Error('Ngày không hợp lệ');
  if (!Array.isArray(lops) || !lops.length || lops.length > 40 || lops.some(l => !LOP_RE.test(String(l)))) throw new Error('Lớp không hợp lệ');
  if (no > 0 && lops.length !== 1) throw new Error('Chỉ sửa được một lớp mỗi lần');
  if (!Array.isArray(items) || !items.length || items.length > 60) throw new Error('Hãy chọn ít nhất một test');
  const known = {};   // khối|chủ đề|test -> Mã
  topicRows().forEach(x => known[x.khoi + '|' + x.cd + '|' + x.t] = x.id);
  const clean = items.map(x => {
    const times = Number(x.times), thr = Number(x.thr);
    if (!Number.isInteger(times) || times < 1 || times > 50 || !(thr > 0) || thr > 100000) throw new Error('Số lần phải từ 1 đến 50 và điểm yêu cầu phải lớn hơn 0');
    return { cd: String(x.cd).trim(), t: String(x.t).trim(), times, thr };
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const now = Date.now(), docs = fbBatchGet(lops.map(l => asgPath(day, l))), writes = [];
    lops.forEach(l => {
      const khoi = l.split('.')[0];
      const its = clean.map(x => {
        const id = known[khoi + '|' + x.cd + '|' + x.t];
        if (!id) throw new Error('Bài "' + x.cd + ' - ' + x.t + '" không thuộc khối ' + khoi);
        return { id, times: x.times, thr: x.thr };
      });
      const old = (docs[asgPath(day, l)] || {}).tasks || [];
      let tasks = old.slice(), n = no;
      if (no > 0) tasks = old.filter(t => +t.no !== no);
      else n = old.reduce((m, t) => Math.max(m, +t.no), 0) + 1;
      tasks.push({ no: n, at: now, items: its });
      tasks.sort((a, b) => +a.no - +b.no);
      writes.push(fbW.set(asgPath(day, l), { day, lop: l, ids: asgIds(tasks), tasks }));
      writes.push(fbW.append('cls/' + l, 'days', [day], { lop: l }));
    });
    fbCommit(writes);
    return { saved: lops.length };
  } finally { lock.releaseLock(); }
}

function giaoDel(pw, day, lop, no) {
  chk(pw);
  if (!DAY_OK.test(String(day)) || !LOP_RE.test(String(lop))) throw new Error('Ngày hoặc lớp không hợp lệ');
  no = parseInt(no, 10);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const path = asgPath(day, lop), d = fbGetDoc(path), old = (d && d.tasks) || [], keep = old.filter(t => +t.no !== no);
    if (keep.length === old.length) return 0;
    fbCommit([keep.length ? fbW.set(path, { day, lop, ids: asgIds(keep), tasks: keep }) : fbW.del(path)]);
    return old.length - keep.length;
  } finally { lock.releaseLock(); }
}

// Bỏ các test đã xóa khỏi mọi nhiệm vụ đã giao (nhiệm vụ hết test thì bỏ; ngày hết nhiệm vụ thì xóa tài liệu)
function asgRemoveTests(ids) {
  const set = {}, seen = {}, writes = [];
  ids.forEach(i => set[i] = 1);
  ids.forEach(id => fbQuery('asg', fbHas('ids', id)).forEach(d => {
    if (seen[d.__id]) return;
    seen[d.__id] = 1;
    const tasks = (d.tasks || []).map(t => ({ no: +t.no, at: t.at, items: (t.items || []).filter(x => !set[String(x.id)]) })).filter(t => t.items.length);
    writes.push(tasks.length ? fbW.set('asg/' + d.__id, { day: d.day, lop: d.lop, ids: asgIds(tasks), tasks }) : fbW.del('asg/' + d.__id));
  }));
  for (let i = 0; i < writes.length; i += 400) fbCommit(writes.slice(i, i + 400));
}

// ===== Vùng bấm (câu hỏi bấm vào hình) =====
// Cần: dự án này gắn cùng dự án Google Cloud đã bật Forms API và có các quyền trong appsscript.json
// Các bài test trong tab Topic (chỉ dòng có Mã và link Form)
// Danh sách test: Firebase meta/topics = { list: [{ id, khoi, cd, t, fid, type }] }  (type 0 = gốc, không sửa/xóa; 1 = giáo viên tạo)
// Nhớ tạm 5 phút (và trong một lần chạy); fresh = true để đọc mới nhất (dùng khi sửa danh sách)
let TPM = null;
function topicRows(fresh) {
  const c = CacheService.getScriptCache();
  if (!fresh) {
    if (TPM) return TPM;
    const h = c.get('tpl');
    if (h) return (TPM = JSON.parse(h));
  }
  const d = fbGetDoc('meta/topics');
  const list = ((d && d.list) || []).map(x => ({ id: String(x.id), khoi: String(x.khoi), cd: String(x.cd), t: String(x.t), fid: String(x.fid), type: x.type === 1 ? 1 : 0 }));
  TPM = list;
  try { c.put('tpl', JSON.stringify(list), 300); } catch (e) {}
  return list;
}

// Ghi cả danh sách (kèm các thao tác phụ extra cùng một lần ghi), làm mới bộ nhớ tạm và báo trang học sinh
function tpSave(list, extra) {
  fbCommit([fbW.set('meta/topics', { list: list })].concat(extra || []));
  TPM = null;
  try { CacheService.getScriptCache().remove('tpl'); } catch (e) {}
  verBump('tests');
}

function formOf(id) {
  const t = topicRows().find(x => x.id === String(id).trim());
  if (!t) throw new Error('Không tìm thấy bài ' + id);
  return FormApp.openById(t.fid);
}

// ===== Vùng bấm: Firebase hot/{Mã test} = { regions: [{ q, id, opt, x, y, w, h }] } =====
const hotRead = row => ((fbGetDoc('hot/' + row) || {}).regions || []).map(r => ({ q: String(r.q || '').trim(), id: String(r.id || '').trim(), opt: String(r.opt || ''), x: +r.x, y: +r.y, w: +r.w, h: +r.h }));
const hotMatch = (r, id, title) => r.id ? r.id === String(id) : r.q === String(title).trim();
function hotWrite(row, arr) {
  fbCommit([arr.length ? fbW.set('hot/' + row, { regions: arr }) : fbW.del('hot/' + row)]);
  verBump('quiz');
}

function tests(pw) {
  chk(pw);
  return topicRows().map(x => ({ row: x.id, k: x.khoi, t: x.cd + ' - ' + x.t }));   // row = Mã test
}

// Các câu trắc nghiệm của một bài (ứng viên cho câu bấm vào hình)
function hotQuestions(pw, row) {
  chk(pw);
  const f = formOf(row), api = formApi(f), map = {}, T = FormApp.ItemType, vs = hotRead(row);
  if (api && api.items) api.items.forEach(x => map[parseInt(x.itemId, 16)] = x);
  return f.getItems().filter(it => it.getType() == T.MULTIPLE_CHOICE || it.getType() == T.CHECKBOX).map(it => {
    const ch = (it.getType() == T.CHECKBOX ? it.asCheckboxItem() : it.asMultipleChoiceItem()).getChoices().map(c => c.getValue());
    const x = map[it.getId()], qi = x && x.questionItem;
    return { id: String(it.getId()), q: it.getTitle(), ch, img: !!(qi && qi.image && qi.image.contentUri),
      done: vs.some(r => hotMatch(r, it.getId(), it.getTitle())) };
  });
}

// Hình của câu hỏi và vùng đã lưu (nếu có)
function hotLoad(pw, row, id, title) {
  chk(pw);
  const api = formApi(formOf(row));
  let img = null;
  const x = api && api.items && api.items.find(i => parseInt(i.itemId, 16) == +id), qi = x && x.questionItem;
  if (qi && qi.image && qi.image.contentUri) img = imgData(qi.image.contentUri);
  const r = hotRead(row).find(r => hotMatch(r, id, title));
  return { img, region: r ? { opt: r.opt, x: +r.x, y: +r.y, w: +r.w, h: +r.h } : null };
}

function hotDel(pw, row, id, title) {
  chk(pw);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { hotWrite(row, hotRead(row).filter(r => !hotMatch(r, id, title))); } finally { lock.releaseLock(); }
  return true;
}

function hotSave(pw, row, id, title, opt, x, y, w, h) {
  chk(pw);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const arr = hotRead(row).filter(r => !hotMatch(r, id, title));
    arr.push({ q: String(title).trim(), id: String(id), opt: String(opt), x: +x, y: +y, w: +w, h: +h });
    hotWrite(row, arr);
  } finally { lock.releaseLock(); }
  return true;
}

// CHẠY 1 LẦN trong trình soạn thảo để cấp quyền (hàm này không cần mật khẩu)
function authorize() {
  const f = formOf(topicRows()[0].id);
  UrlFetchApp.fetch('https://forms.googleapis.com/v1/forms/' + f.getId(),
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  Logger.log('Đã cấp quyền. Form đọc được: ' + f.getTitle());
}

// ===== Xóa bài học sinh đã nộp (Firebase) theo ngày và lớp =====
// Xóa cả bài nộp (sub/) lẫn "các lần làm trong ngày" của học sinh (sd/) và số liệu Dashboard (agg/) để lịch sử, tiến độ và thống kê cũng sạch. Báo cáo hoàn thành (rep/) giữ nguyên.
function sdOfDay(day, lop) {
  lop = String(lop || '').trim();
  return fbQuery('sd', lop ? fbAnd(fbEq('day', day), fbEq('lop', lop)) : fbEq('day', day));
}

function countResults(pw, day, lop) {
  chk(pw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('Ngày không hợp lệ');
  lop = String(lop || '').trim();
  return fbCountWhere('sub', lop ? fbAnd(fbEq('day', day), fbEq('lop', lop)) : fbEq('day', day));
}

function deleteResults(pw, day, lop) {
  chk(pw);
  const subs = subOfDay(day, lop), sds = sdOfDay(day, lop);
  const ags = fbQuery('agg', lop ? fbAnd(fbEq('day', day), fbEq('lop', String(lop).trim())) : fbEq('day', day));
  const w = subs.map(d => fbW.del('sub/' + d.__id)).concat(sds.map(d => fbW.del('sd/' + d.__id)), ags.map(d => fbW.del('agg/' + d.__id)));
  for (let i = 0; i < w.length; i += 400) fbCommit(w.slice(i, i + 400));
  return subs.length;
}

// ===== Danh sách chủ đề (tab Topic): xem / thêm / sửa / xóa =====
// Type 0 = gốc (chỉ xem), Type 1 = giáo viên tạo (được sửa, xóa). Mã: TP + khối + CD + 2 số + T + 2 số (vd TP3CD01T01).
function tpTxt(v, label, max) {
  v = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
  if (!v) throw new Error('Hãy nhập ' + label);
  if (v.length > max) throw new Error(label + ' quá dài (tối đa ' + max + ' ký tự)');
  return v;
}

// Kiểm tra link Form: phải là link chỉnh sửa (/d/<mã>/edit) và tài khoản giáo viên mở được
function tpForm(link) {
  link = String(link || '').trim();
  const m = link.match(/\/forms\/d\/([\w-]+)/) || link.match(/\/d\/([\w-]+)/);
  if (!m || m[1] === 'e' || /\/d\/e\//.test(link)) throw new Error('Hãy dán link CHỈNH SỬA của Form (dạng .../d/<mã>/edit), không phải link gửi cho học sinh.');
  let f;
  try { f = FormApp.openById(m[1]); } catch (e) { throw new Error('Không mở được Form. Hãy kiểm tra link và quyền chỉnh sửa của tài khoản giáo viên.'); }
  return { link, fid: m[1], title: f.getTitle(), n: f.getItems().length };
}

function topicCheckLink(pw, link) { chk(pw); const f = tpForm(link); return { title: f.title, n: f.n }; }

// Toàn bộ test (kèm link, Type) và số lượt giao bài / lượt làm của từng test
function topicList(pw) {
  chk(pw);
  return topicRows(true).map(x => ({ id: x.id, khoi: x.khoi, cd: x.cd, t: x.t, link: 'https://docs.google.com/forms/d/' + x.fid + '/edit', type: x.type }));
}

function tpUsage(ids) {
  const out = { assign: 0, results: 0 }, seen = {};
  ids.forEach(id => {
    fbQuery('asg', fbHas('ids', id)).forEach(d => (d.tasks || []).forEach(t => { if ((t.items || []).some(x => String(x.id) === id)) seen[d.__id + '|' + t.no] = 1; }));
    out.results += fbCount('sub', 'id', id);   // số lượt làm bài đã lưu trên Firebase
  });
  out.assign = Object.keys(seen).length;
  return out;
}

function topicDelInfo(pw, ids) {
  chk(pw);
  return tpUsage(Array.isArray(ids) ? ids.map(String) : []);
}

function tpLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

const tpNum = (id, k) => { const m = String(id).match(/^TP(\d)CD(\d+)T(\d+)$/); return m ? +m[k] : 0; };

// Thêm một test. cd = tên chủ đề (có sẵn của giáo viên, hoặc tên mới)
function topicAdd(pw, khoi, cd, t, link) {
  chk(pw);
  khoi = String(khoi).trim();
  if (!/^[345]$/.test(khoi)) throw new Error('Khối không hợp lệ');
  cd = tpTxt(cd, 'tên chủ đề', 80); t = tpTxt(t, 'tên test', 80);
  const f = tpForm(link);
  return tpLock(() => {
    const rows = topicRows(true), inK = rows.filter(x => x.khoi === khoi);
    const same = inK.filter(x => x.cd.toLowerCase() === cd.toLowerCase());
    if (same.some(x => x.type === 0)) throw new Error('Chủ đề "' + cd + '" là chủ đề gốc, không thêm test vào được. Hãy đặt tên chủ đề khác.');
    if (same.some(x => x.t.toLowerCase() === t.toLowerCase())) throw new Error('Chủ đề "' + cd + '" đã có test tên "' + t + '".');
    // Số kế tiếp lớn hơn cả số đang có lẫn số đã từng dùng (lưu trong Thuộc tính tập lệnh) để Mã đã xóa không bị dùng lại
    const pr = PropertiesService.getScriptProperties(), nx = (key, cur) => { const n = Math.max(cur, +pr.getProperty(key) || 0) + 1; pr.setProperty(key, String(n)); return n; };
    const cdNo = same.length ? tpNum(same[0].id, 2) : nx('cd' + khoi, inK.reduce((m, x) => Math.max(m, tpNum(x.id, 2)), 0));
    const tNo = nx('t' + khoi + '_' + cdNo, same.reduce((m, x) => Math.max(m, tpNum(x.id, 3)), 0)), p2 = n => ('0' + n).slice(-2);
    const id = 'TP' + khoi + 'CD' + p2(cdNo) + 'T' + p2(tNo);
    if (rows.some(x => x.id === id)) throw new Error('Trùng mã ' + id + ', hãy thử lại');
    const row = { id: id, khoi: khoi, cd: cd, t: t, fid: f.fid, type: 1 }, ref = same.length ? same : inK, at = ref.length ? rows.indexOf(ref[ref.length - 1]) : -1;
    if (at < 0) rows.push(row); else rows.splice(at + 1, 0, row);   // đặt ngay sau test cuối của chủ đề (hoặc của khối)
    tpSave(rows);
    return { id };
  });
}

// Sửa tên test và link Form của một test Type 1
function topicEdit(pw, id, t, link) {
  chk(pw);
  t = tpTxt(t, 'tên test', 80);
  const f = tpForm(link);
  return tpLock(() => {
    const rows = topicRows(true), x = rows.find(r => r.id === String(id));
    if (!x) throw new Error('Không tìm thấy test');
    if (x.type !== 1) throw new Error('Test gốc không được sửa');
    if (rows.some(r => r.id !== x.id && r.khoi === x.khoi && r.cd.toLowerCase() === x.cd.toLowerCase() && r.t.toLowerCase() === t.toLowerCase())) throw new Error('Chủ đề này đã có test tên "' + t + '".');
    x.t = t; x.fid = f.fid;
    tpSave(rows);
    return true;
  });
}

// Đổi tên chủ đề (tất cả test của chủ đề phải là Type 1)
function topicRenameCd(pw, khoi, oldCd, newCd) {
  chk(pw);
  newCd = tpTxt(newCd, 'tên chủ đề', 80);
  return tpLock(() => {
    const rows = topicRows(true), mine = rows.filter(x => x.khoi === String(khoi) && x.cd === String(oldCd));
    if (!mine.length) throw new Error('Không tìm thấy chủ đề');
    if (mine.some(x => x.type !== 1)) throw new Error('Chủ đề gốc không được đổi tên');
    if (rows.some(x => x.khoi === String(khoi) && x.cd.toLowerCase() === newCd.toLowerCase() && x.cd !== mine[0].cd)) throw new Error('Đã có chủ đề tên "' + newCd + '".');
    mine.forEach(x => x.cd = newCd);
    tpSave(rows);
    return mine.length;
  });
}

// Xóa các test Type 1 (kèm phần giao bài và vùng bấm của chúng); dữ liệu bài làm đã lưu được giữ lại
function topicDel(pw, ids) {
  chk(pw);
  ids = (Array.isArray(ids) ? ids : []).map(String);
  if (!ids.length) throw new Error('Chưa chọn test');
  return tpLock(() => {
    const rows = topicRows(true), mine = ids.map(i => rows.find(r => r.id === i));
    if (mine.some(x => !x)) throw new Error('Không tìm thấy test');
    if (mine.some(x => x.type !== 1)) throw new Error('Test gốc không được xóa');
    const set = {}; ids.forEach(i => set[i] = 1);
    asgRemoveTests(ids);   // bỏ test khỏi các nhiệm vụ đã giao; nếu lỗi thì chưa xóa gì trong danh sách
    tpSave(rows.filter(r => !set[r.id]), ids.map(i => fbW.del('hot/' + i)));   // xóa test và vùng bấm của nó cùng một lần ghi
    return ids.length;
  });
}

// ===== Cập nhật thang điểm của Form (Google Forms API) =====
// Cách tính: mỗi câu = 1 đáp án tính điểm, riêng câu dạng lưới = số hàng. Điểm mỗi đáp án = tổng điểm chia (làm tròn xuống) tổng số đáp án;
// phần dư chia mỗi câu thường (không phải lưới) thêm 1 điểm, từ trên xuống dưới, lặp lại cho đến khi hết dư.
const FORMS_API = 'https://forms.googleapis.com/v1/forms/';

function apiGet(fid) {
  const r = UrlFetchApp.fetch(FORMS_API + fid, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Không đọc được Form qua Forms API (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

const gradedQ = q => !!(q && q.grading && ((+q.grading.pointValue || 0) > 0 || (q.grading.correctAnswers && (q.grading.correctAnswers.answers || []).length)));
const ptsOf = q => +((q && q.grading && q.grading.pointValue) || 0);

// Danh sách câu có chấm điểm theo thứ tự trong Form: câu thường (units = 1) hoặc lưới (units = số hàng có chấm điểm)
function scaleItems(api) {
  const out = [];
  (api.items || []).forEach((it, idx) => {
    if (it.questionItem && gradedQ(it.questionItem.question)) out.push({ idx, it, grid: false, units: 1, title: it.title || '' });
    else if (it.questionGroupItem) {
      const n = (it.questionGroupItem.questions || []).filter(gradedQ).length;
      if (n) out.push({ idx, it, grid: true, units: n, title: it.title || '' });
    }
  });
  return out;
}

function scaleCalc(api, total) {
  total = parseInt(total, 10);
  if (!(total > 0) || total > 100000) throw new Error('Tổng điểm phải là số nguyên từ 1 đến 100000');
  const qs = scaleItems(api);
  if (!qs.length) throw new Error('Form này chưa có câu hỏi nào chấm điểm (hãy bật chế độ Quiz và đặt đáp án đúng).');
  const U = qs.reduce((m, x) => m + x.units, 0);
  if (total < U) throw new Error('Tổng điểm (' + total + ') nhỏ hơn số đáp án tính điểm (' + U + ').');
  const per = Math.floor(total / U), singles = qs.filter(x => !x.grid);
  let rem = total - per * U;
  if (rem > 0 && !singles.length) throw new Error('Form chỉ có câu dạng lưới nên không chia được phần dư ' + rem + ' điểm. Hãy chọn tổng điểm chia hết cho ' + U + '.');
  qs.forEach(x => x.extra = 0);
  for (let i = 0; rem > 0; i++, rem--) singles[i % singles.length].extra++;
  qs.forEach(x => x.pts = x.grid ? x.units * per : per + x.extra);
  return { qs, U, per, rem: total - per * U, total, cur: qs.reduce((m, x) => m + (x.grid ? (x.it.questionGroupItem.questions || []).reduce((a, q) => a + ptsOf(q), 0) : ptsOf(x.it.questionItem.question)), 0) };
}

function scaleTest(id) {
  const t = topicRows().find(x => x.id === String(id).trim());
  if (!t) throw new Error('Không tìm thấy bài ' + id);
  return t;
}

// Xem trước (không ghi gì vào Form)
function scalePlan(pw, id, total) {
  chk(pw);
  const t = scaleTest(id), c = scaleCalc(apiGet(t.fid), total);
  return { id: t.id, name: t.cd + ' - ' + t.t, questions: c.qs.length, grids: c.qs.filter(x => x.grid).length, units: c.U, per: c.per, rem: c.total - c.per * c.U, cur: c.cur, total: c.total };
}

// Ghi thang điểm mới vào Form, rồi đọc lại để kiểm tra tổng điểm
function scaleApply(pw, id, total) {
  chk(pw);
  const t = scaleTest(id), api = apiGet(t.fid), c = scaleCalc(api, total), reqs = [];
  c.qs.forEach(x => {
    if (!x.grid) {
      const g = JSON.parse(JSON.stringify(x.it.questionItem.question.grading));
      g.pointValue = x.pts;
      reqs.push({ updateItem: { item: { itemId: x.it.itemId, questionItem: { question: { questionId: x.it.questionItem.question.questionId, grading: g } } },
        location: { index: x.idx }, updateMask: 'questionItem.question.grading' } });
    } else {
      const g = x.it.questionGroupItem, qn = JSON.parse(JSON.stringify(g.questions || []));
      qn.forEach(q => { if (gradedQ(q)) q.grading.pointValue = c.per; });
      reqs.push({ updateItem: { item: { itemId: x.it.itemId, questionGroupItem: { questions: qn, grid: g.grid } },
        location: { index: x.idx }, updateMask: 'questionGroupItem.questions' } });
    }
  });
  const warn = [];
  for (let i = 0; i < reqs.length; i += 40) {
    const r = UrlFetchApp.fetch(FORMS_API + t.fid + ':batchUpdate', { method: 'post', contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
      payload: JSON.stringify({ requests: reqs.slice(i, i + 40), includeFormInResponse: false }) });
    if (r.getResponseCode() === 403) throw new Error('Forms API từ chối (403) vì thiếu quyền ghi Form. Cần thêm quyền .../auth/forms.body hoặc .../auth/drive. Hãy thêm quyền vào appsscript.json, chạy authorize, rồi triển khai PHIÊN BẢN MỚI.');
    if (r.getResponseCode() !== 200) throw new Error('Forms API không cho đổi điểm (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 250) + (i ? ' — một phần câu đã được đổi.' : ''));
  }
  const after = scaleCalc(apiGet(t.fid), total);   // đọc lại: tổng điểm thật của Form
  const ok = after.cur === c.total;
  if (!ok) warn.push('Tổng điểm thật trong Form là ' + after.cur + ' (mong muốn ' + c.total + '). Hãy mở Form kiểm tra các câu dạng lưới.');
  verBump('quiz');
  return { id: t.id, name: t.cd + ' - ' + t.t, before: c.cur, after: after.cur, total: c.total, ok, msg: warn.join(' ') };
}

// ===== Trạng thái Form: Chưa xuất bản / Đang mở / Đã đóng =====
// Form chưa xuất bản (unpublished) thì không nhận bài được. "Publish" = xuất bản + bật nhận phản hồi; "Unpublish" = hủy xuất bản
// (nếu Apps Script không có setPublished thì chỉ tắt/bật nhận phản hồi). Trạng thái nhớ tạm 10 phút để mở trang không phải mở lại từng Form.
function formStateOf(f) {
  let pub = true;
  try { if (typeof f.isPublished === 'function') pub = !!f.isPublished(); } catch (e) {}
  if (!pub) return 'draft';
  return f.isAcceptingResponses() ? 'open' : 'closed';
}

// Trạng thái của các test trong ids (nên ≤ 12 mỗi lần gọi). force = true: bỏ bộ nhớ tạm. Trả {Mã: 'open' | 'closed' | 'draft' | 'err'}
function formStates(pw, ids, force) {
  chk(pw);
  ids = (Array.isArray(ids) ? ids : []).map(String).slice(0, 20);
  const byId = topicById(), c = CacheService.getScriptCache(), out = {};
  ids.forEach(id => {
    const t = byId[id];
    if (!t) { out[id] = 'err'; return; }
    const h = force ? null : c.get('fs|' + id);
    if (h) { out[id] = h; return; }
    try { out[id] = formStateOf(FormApp.openById(t.fid)); try { c.put('fs|' + id, out[id], 600); } catch (e) {} }
    catch (e) { out[id] = 'err'; Logger.log('Đọc trạng thái ' + id + ' lỗi: ' + e.message); }
  });
  return out;
}

// Publish (on = true) hoặc Unpublish (on = false) các test trong ids (nên ≤ 6 mỗi lần gọi). Trả {Mã: trạng thái mới hoặc 'err'}
function formSet(pw, ids, on) {
  chk(pw);
  ids = (Array.isArray(ids) ? ids : []).map(String).slice(0, 10);
  const byId = topicById(), c = CacheService.getScriptCache(), out = {};
  ids.forEach(id => {
    const t = byId[id];
    if (!t) { out[id] = 'err'; return; }
    try {
      const f = FormApp.openById(t.fid), canPub = typeof f.setPublished === 'function';
      if (on) {
        if (canPub && typeof f.isPublished === 'function' && !f.isPublished()) f.setPublished(true);
        if (!f.isAcceptingResponses()) f.setAcceptingResponses(true);
      } else if (canPub) f.setPublished(false);
      else f.setAcceptingResponses(false);
      out[id] = formStateOf(f);
      try { c.put('fs|' + id, out[id], 600); } catch (e) {}
    } catch (e) { out[id] = 'err'; try { c.remove('fs|' + id); } catch (x) {} Logger.log('Đổi trạng thái ' + id + ' lỗi: ' + e.message); }
  });
  return out;
}

// ===== Báo cho trang học sinh làm mới bộ nhớ tạm =====
// Trang học sinh giữ lớp/học sinh/danh sách bài/câu hỏi trong bộ nhớ tạm rất lâu; mỗi loại gắn với một số phiên bản ở Firebase (meta/ver).
// Mỗi khi giáo viên sửa dữ liệu, số phiên bản tăng lên: kind = 'cls' (lớp, học sinh) | 'tests' (danh sách bài) | 'quiz' (câu hỏi). Học sinh thấy thay đổi trong vòng ~1 phút.
function verBump(kinds) {
  const o = {}, now = Date.now();
  Array.prototype.slice.call(arguments).forEach(k => o[k] = now);
  try { fbCommit([fbW.patch('meta/ver', o)]); } catch (e) { Logger.log('Không ghi được phiên bản: ' + e.message); }
}

// Cache lại MỘT test (nút trong cột Chức năng, và "Cache lại tất cả" gọi lần lượt từng test): đọc Form dựng bản câu hỏi mới (kể cả hình),
// ghi lên Firebase rồi đổi số phiên bản RIÊNG của test đó. Các test khác giữ nguyên. Đọc Form lỗi thì không đổi gì (bản cũ vẫn chạy).
// Học sinh thấy bản mới trong khoảng 1 phút (số phiên bản được nhớ 60 giây bên trang học sinh).
function cacheTest(pw, id) {
  chk(pw);
  const t = topicRows().find(x => x.id === String(id).trim());
  if (!t) throw new Error('Không tìm thấy bài ' + id);
  const r = quizBuild(t.fid, true), key = 'q_' + t.id, now = Date.now(), v = fbGetDoc('meta/ver') || {};
  v[key] = now;
  quizSave(t.id, t.fid.slice(-6), quizVerOf(v, t.id), r);
  fbCommit([fbW.patch('meta/ver', { [key]: now })]);
  return { id: t.id, n: r.items.length };
}

// ===== Quản lý lớp học: Lớp học + Học sinh =====
// Firebase: meta/classes = { list: ['3.1', '4.6', ...] }  danh sách lớp (khối = số trước dấu chấm)
//           cls/{lớp}    = { lop, khoi, students: [họ tên, đã sắp xếp theo tên], days: [...] }  (days do phần giao bài ghi)
function classNamesRaw() {
  const d = fbGetDoc('meta/classes');
  return ((d && d.list) || []).filter(l => LOP_RE.test(String(l))).map(String).sort(lopSort);
}

// Chỉ tên các lớp (cho các ô chọn lớp trong trang)
function classNames(pw) { chk(pw); return classNamesRaw(); }

// Danh sách lớp kèm sĩ số
function classList(pw) {
  chk(pw);
  const names = classNamesRaw(), docs = names.length ? fbBatchGet(names.map(l => 'cls/' + l)) : {};
  return names.map(l => ({ lop: l, khoi: l.split('.')[0], n: ((docs['cls/' + l] || {}).students || []).length, g: String((docs['cls/' + l] || {}).ghichu || '') }));
}

// ten = số lớp (vd 13) hoặc tên tự đặt cho lớp ghép (vd G1, chỉ chữ/số/gạch ngang, tối đa 12 ký tự); ghichu = ghi chú của lớp (vd "ghép từ 4.13 + 4.15 + 4.19")
// Công tắc cho học sinh dùng nút AI (trang học sinh đọc meta/ai)
function aiGet(pw) { chk(pw); const d = fbGetDoc('meta/ai'); return { on: !!(d && d.on) }; }
function aiSet(pw, on) { chk(pw); fbCommit([fbW.set('meta/ai', { on: !!on })]); return { on: !!on }; }

function classAdd(pw, khoi, ten, ghichu) {
  chk(pw);
  khoi = String(khoi).trim(); ten = String(ten == null ? '' : ten).trim();
  if (!/^[345]$/.test(khoi)) throw new Error('Khối phải là 3, 4 hoặc 5');
  if (!/^[A-Za-z0-9-]{1,12}$/.test(ten)) throw new Error('Tên lớp chỉ gồm chữ, số, gạch ngang (tối đa 12 ký tự)');
  const lop = khoi + '.' + ten;
  if (classNamesRaw().indexOf(lop) >= 0) throw new Error('Lớp ' + lop + ' đã có.');
  const gc = String(ghichu || '').trim().slice(0, 120);
  fbCommit([fbW.append('meta/classes', 'list', [lop], {}), fbW.patch('cls/' + lop, Object.assign({ lop: lop, khoi: khoi }, gc ? { ghichu: gc } : {}))]);   // patch không đụng danh sách học sinh/ngày giao bài cũ nếu lớp từng có
  verBump('cls');
  return { lop: lop };
}

// Xóa lớp khỏi danh sách và xóa danh sách học sinh của lớp. Kết quả bài làm và nhiệm vụ đã giao vẫn được giữ lại
function classDel(pw, lop) {
  chk(pw);
  lop = String(lop);
  if (!LOP_RE.test(lop)) throw new Error('Lớp không hợp lệ');
  fbCommit([fbW.remove('meta/classes', 'list', [lop]), fbW.patch('cls/' + lop, { students: [], per: [] })]);
  verBump('cls');
  return true;
}

function studentList(pw, lop) {
  chk(pw);
  lop = String(lop);
  if (!LOP_RE.test(lop)) throw new Error('Lớp không hợp lệ');
  const d = fbGetDoc('cls/' + lop);
  const pm = perMap(d), notes = {};
  Object.keys(pm).forEach(n => { if (pm[n].g) notes[n] = pm[n].g; });
  return { students: (d && d.students) || [], notes: notes };
}

const clsStu = d => ((d && d.students) || []).map(String);
// pm (không bắt buộc) = giai đoạn học của học sinh (xem Att.gs); truyền vào khi thao tác làm đổi danh sách học sinh
// Nhóm của học sinh = từ đầu tiên của ghi chú (vd "4.13" hoặc "4.13 hay quên mật khẩu"); xếp hết nhóm này đến nhóm khác, em không có ghi chú xếp cuối, trong nhóm xếp theo tên. Lớp không ghi chú: xếp theo tên như cũ
const grpOf = (pm, n) => String((pm && pm[n] && pm[n].g) || '').trim().split(/\s+/)[0] || '\uffff';
const stuSort = pm => (a, b) => { const x = grpOf(pm, a), y = grpOf(pm, b); return (x === y ? 0 : x.localeCompare(y, 'vi', { numeric: true })) || nameSort(a, b); };
const clsWrite = (lop, arr, pm) => fbW.patch('cls/' + lop, Object.assign({ lop: lop, khoi: lop.split('.')[0], students: arr.slice().sort(stuSort(pm)) }, pm ? { per: perArr(pm) } : {}));
// Tách một dòng nhập "Họ tên<Tab hoặc ; hoặc |>Ghi chú" (dán từ Excel được)
const stuLine = x => { const p = String(x).split(/[\t;|]/); return { n: normName(p[0].slice(0, 80)), g: p.slice(1).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120) }; };
const todayStr = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
function clsMust(lop) {
  if (!LOP_RE.test(String(lop)) || classNamesRaw().indexOf(String(lop)) < 0) throw new Error('Lớp ' + lop + ' chưa có trong danh sách lớp.');
}

// Thêm học sinh (names = mảng họ tên, tối đa 200). Tên đã có trong lớp thì bỏ qua. Trả {added, dup}
// from = ngày bắt đầu học (yyyy-MM-dd, mặc định hôm nay): các buổi điểm danh trước ngày này không tính cho em
function studentAdd(pw, lop, names, from) {
  chk(pw);
  lop = String(lop);
  clsMust(lop);
  from = DAY_OK.test(String(from || '')) ? String(from) : todayStr();
  const list = [], gm = {};
  (Array.isArray(names) ? names : []).slice(0, 200).forEach(x => { const o = stuLine(x); if (o.n && list.indexOf(o.n) < 0) { list.push(o.n); gm[o.n] = o.g; } });
  if (!list.length) throw new Error('Chưa có họ tên nào');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const doc = fbGetDoc('cls/' + lop), cur = clsStu(doc), have = {}, pm = perMap(doc);
    cur.forEach(n => have[n] = 1);
    const add = list.filter(n => !have[n]);
    add.forEach(n => pm[n] = { n, s: 'a', p: [{ f: from, o: '' }], g: gm[n] });
    if (add.length) fbCommit([clsWrite(lop, cur.concat(add), pm)]);
    verBump('cls');
    return { added: add.length, dup: list.length - add.length };
  } finally { lock.releaseLock(); }
}

// Đổi tên một học sinh (lịch sử bài đã làm theo tên cũ vẫn giữ nguyên, không đổi theo)
// note (không bắt buộc): ghi chú mới của học sinh, chuỗi rỗng = xóa ghi chú
function studentRename(pw, lop, oldName, newName, note) {
  chk(pw);
  lop = String(lop);
  clsMust(lop);
  const nw = normName(String(newName).slice(0, 80));
  if (!nw) throw new Error('Hãy nhập họ tên');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const doc = fbGetDoc('cls/' + lop), cur = clsStu(doc), i = cur.indexOf(String(oldName)), pm = perMap(doc);
    if (i < 0) throw new Error('Không tìm thấy học sinh');
    if (nw !== cur[i] && cur.indexOf(nw) >= 0) throw new Error('Lớp đã có học sinh tên "' + nw + '"');
    const old = cur[i], w = [];
    cur[i] = nw;
    if (nw !== old) {
      if (pm[old]) { pm[nw] = Object.assign({}, pm[old], { n: nw }); delete pm[old]; }
      // điểm danh đã lưu đổi theo tên mới (lịch sử bài làm thì vẫn theo tên cũ)
      fbQuery('att', fbEq('lop', lop)).forEach(d => {
        const sw = a => (a || []).map(String).map(x => x === old ? nw : x);
        if ((d.vang || []).indexOf(old) >= 0 || (d.bo || []).indexOf(old) >= 0) w.push(fbW.patch('att/' + d.__id, { vang: sw(d.vang).sort(nameSort), bo: sw(d.bo).sort(nameSort) }));
      });
    }
    if (note !== undefined && pm[nw]) pm[nw].g = String(note).replace(/\s+/g, ' ').trim().slice(0, 120);
    fbCommit([clsWrite(lop, cur, pm)].concat(w));
    verBump('cls');
    return nw;
  } finally { lock.releaseLock(); }
}

function studentDel(pw, lop, names) {
  chk(pw);
  lop = String(lop);
  clsMust(lop);
  const del = {};
  (Array.isArray(names) ? names : []).forEach(n => del[String(n)] = 1);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const doc = fbGetDoc('cls/' + lop), cur = clsStu(doc), keep = cur.filter(n => !del[n]), pm = perMap(doc);
    Object.keys(del).forEach(n => delete pm[n]);
    if (keep.length !== cur.length) fbCommit([clsWrite(lop, keep, pm)]);
    verBump('cls');
    return cur.length - keep.length;
  } finally { lock.releaseLock(); }
}

// Chuyển học sinh sang lớp khác (học sinh trùng tên ở lớp mới thì chỉ xóa khỏi lớp cũ). Trả {moved, dup}
function studentMove(pw, from, to, names) {
  chk(pw);
  from = String(from); to = String(to);
  if (from === to) throw new Error('Hãy chọn lớp khác');
  clsMust(from); clsMust(to);
  const mv = {};
  (Array.isArray(names) ? names : []).forEach(n => mv[String(n)] = 1);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const docs = fbBatchGet(['cls/' + from, 'cls/' + to]), a = clsStu(docs['cls/' + from]), b = clsStu(docs['cls/' + to]);
    const mine = a.filter(n => mv[n]);
    if (!mine.length) throw new Error('Không tìm thấy học sinh cần chuyển');
    const add = mine.filter(n => b.indexOf(n) < 0), pa = perMap(docs['cls/' + from]), pb = perMap(docs['cls/' + to]), today = todayStr();
    const gm = {};
    mine.forEach(n => { gm[n] = (pa[n] && pa[n].g) || ''; delete pa[n]; });
    add.forEach(n => pb[n] = { n, s: 'a', p: [{ f: today, o: '' }], g: gm[n] });   // vào lớp mới: tính từ hôm nay
    fbCommit([clsWrite(from, a.filter(n => !mv[n]), pa), clsWrite(to, b.concat(add), pb)]);
    verBump('cls');
    return { moved: add.length, dup: mine.length - add.length };
  } finally { lock.releaseLock(); }
}

// ===== Thống kê – Báo cáo =====

// ----- Thời khóa biểu (meta/tkb) và giờ từng tiết (meta/tgr): lưu riêng -----
// meta/tkb = { list: [{ from: 'yyyy-mm-dd' (ngày bắt đầu áp dụng), name, cells: { '1'..'5' (Thứ Hai..Thứ Sáu): [8 lớp theo TKB_TIET, '' = trống] } }] }
// meta/tgr = { t: [8 chuỗi giờ, theo TKB_TIET] }
const TKB_TIET = ['S1', 'S2', 'S3', 'S4', 'S5', 'C1', 'C2', 'C3'];
const TGR_DEF = ['07h30-08h05', '08h10-08h45', '09h15-09h50', '09h55-10h30', '10h35-11h10', '14h00-14h35', '14h40-15h15', '15h30-16h05'];
// Dữ liệu ban đầu (sheet L5, áp dụng từ 28/09/2026) khi chưa lưu thời khóa biểu nào
const TKB_DEF = { from: '2026-09-28', name: 'L5', cells: {
  '1': ['', '', '', '4.8', '4.8', '5.6', '5.8', '5.8'],
  '2': ['5.1', '5.1', '5.2', '5.2', '4.2', '4.7', '4.7', '4.2'],
  '3': ['4.11', '4.11', '4.12', '4.12', '4.6', '4.10', '4.10', '4.6'],
  '4': ['5.7', '5.7', '5.5', '5.5', '5.10', '5.3', '5.3', '5.10'],
  '5': ['5.11', '5.11', '5.12', '5.6', '5.12', '', '', ''] } };

// Dữ liệu ít đổi: nhớ 6 giờ (tối đa của CacheService) trong cache script; xóa ngay khi lưu
const TKB_TTL = 21600;
function tkbRead() {
  try { const c = CacheService.getScriptCache().get('tkb'); if (c) return JSON.parse(c); } catch (e) {}
  const d = fbGetDoc('meta/tkb');
  const L = ((d && d.list && d.list.length) ? d.list : [TKB_DEF]).slice().sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
  try { CacheService.getScriptCache().put('tkb', JSON.stringify(L), TKB_TTL); } catch (e) {}
  return L;
}
function tkbGet(pw) { chk(pw); return tkbRead(); }

function tkbSave(pw, list) {
  chk(pw);
  if (!Array.isArray(list) || !list.length || list.length > 30) throw new Error('Danh sách thời khóa biểu không hợp lệ');
  const seen = {};
  const out = list.map(v => {
    const from = String(v.from || ''), name = String(v.name || '').trim().slice(0, 30);
    if (!DAY_OK.test(from)) throw new Error('Ngày áp dụng không hợp lệ');
    if (seen[from]) throw new Error('Hai thời khóa biểu cùng ngày áp dụng ' + from);
    seen[from] = 1;
    const cells = {};
    for (let d = 1; d <= 5; d++) {
      const a = (v.cells && v.cells[d]) || [];
      cells[d] = TKB_TIET.map((_, i) => {
        const x = String(a[i] || '').trim();
        if (x && !LOP_RE.test(x)) throw new Error('Tên lớp không hợp lệ: ' + x);
        return x;
      });
    }
    return { from, name, cells };
  }).sort((a, b) => a.from < b.from ? -1 : 1);
  fbCommit([fbW.set('meta/tkb', { list: out })]);
  try { CacheService.getScriptCache().remove('tkb'); } catch (e) {}
  return out;
}

function tgrGet(pw) {
  chk(pw);
  try { const c = CacheService.getScriptCache().get('tgr'); if (c) return JSON.parse(c); } catch (e) {}
  const d = fbGetDoc('meta/tgr');
  const out = { t: (d && d.t && d.t.length === 8) ? d.t.map(String) : TGR_DEF };
  try { CacheService.getScriptCache().put('tgr', JSON.stringify(out), TKB_TTL); } catch (e) {}
  return out;
}
function tgrSave(pw, t) {
  chk(pw);
  if (!Array.isArray(t) || t.length !== 8) throw new Error('Cần đủ 8 tiết');
  const out = t.map(x => String(x || '').trim().slice(0, 20));
  fbCommit([fbW.set('meta/tgr', { t: out })]);
  try { CacheService.getScriptCache().remove('tgr'); } catch (e) {}
  return { t: out };
}

// Các buổi dạy của một thứ (1..5) theo thời khóa biểu: tiết liền nhau cùng lớp trong một buổi (S hoặc C) gộp thành buổi 2 tiết
// Lớp đang (hoặc sắp) dạy theo thời khóa biểu và giờ hiện tại; '' nếu cuối tuần / chưa có TKB. Hết giờ cuối thì trả lớp cuối cùng trong ngày.
function lopNow(pw) {
  chk(pw);
  const now = new Date(), day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), hm = Utilities.formatDate(now, TZ, 'HH:mm'), dow = Utilities.formatDate(now, TZ, 'u');
  if (+dow > 5) return '';
  const e = effDay(day, dow);
  if (!e) return '';
  const T = tgrGet(pw).t, a = e.c;
  let last = '';
  for (let i = 0; i < 8; i++) {
    if (!a[i]) continue;
    last = a[i];
    const m = /(\d{1,2})h(\d{2})\s*-\s*(\d{1,2})h(\d{2})/.exec(T[i] || '');
    if (m && (('0' + m[3]).slice(-2) + ':' + m[4]) > hm) return a[i];
  }
  return last;
}

// Gộp các ô liền nhau cùng lớp, cùng buổi, cùng cờ bù thành một buổi 1–2 tiết. c = 8 ô lớp, b = 8 cờ bù (0/1)
function tkbSlots(c, b) {
  const out = [];
  for (let i = 0; i < 8; i++) {
    if (!c[i]) continue;
    const bi = b ? +b[i] || 0 : 0;
    const two = i + 1 < 8 && TKB_TIET[i + 1][0] === TKB_TIET[i][0] && c[i + 1] === c[i] && (b ? +b[i + 1] || 0 : 0) === bi;
    out.push({ lop: c[i], tiet: TKB_TIET[i], so: two ? 2 : 1, bu: bi });
    if (two) i++;
  }
  return out;
}

// ---- Lịch học bù: meta/lhb = { list: [{ id, name, ok, days: { 'yyyy-mm-dd': { c: [8 lớp], b: [8 cờ bù] } } }] }
// Đợt đã duyệt (ok) có ngày nào thì ngày đó thay thế thời khóa biểu; nhiều đợt cùng ngày thì đợt đứng sau thắng.
function lhbRead() {
  try { const c = CacheService.getScriptCache().get('lhb'); if (c) return JSON.parse(c); } catch (e) {}
  const d = fbGetDoc('meta/lhb'), L = (d && d.list) || [];
  try { CacheService.getScriptCache().put('lhb', JSON.stringify(L), TKB_TTL); } catch (e) {}
  return L;
}
function lhbGet(pw) { chk(pw); return lhbRead(); }
function lhbSave(pw, list) {
  chk(pw);
  if (!Array.isArray(list) || list.length > 40) throw new Error('Danh sách lịch học bù không hợp lệ');
  const ids = {};
  const out = list.map(p => {
    const id = String(p.id || '').slice(0, 20), name = String(p.name || '').trim().slice(0, 40);
    if (!id || ids[id]) throw new Error('Mã đợt lịch bù không hợp lệ');
    ids[id] = 1;
    const days = {}, keys = Object.keys(p.days || {});
    if (keys.length > 150) throw new Error('Một đợt tối đa 150 ngày');
    keys.sort().forEach(k => {
      const dow = new Date(k + 'T00:00:00Z').getUTCDay();
      if (!DAY_OK.test(k) || dow < 1 || dow > 5) throw new Error('Ngày không hợp lệ: ' + k);
      const e = p.days[k] || {};
      const c = TKB_TIET.map((_, i) => { const x = String((e.c || [])[i] || '').trim(); if (x && !LOP_RE.test(x)) throw new Error('Tên lớp không hợp lệ: ' + x); return x; });
      days[k] = { c, b: c.map((x, i) => x && +(e.b || [])[i] ? 1 : 0) };
    });
    return { id, name, ok: p.ok === true, days };
  });
  fbCommit([fbW.set('meta/lhb', { list: out })]);
  try { CacheService.getScriptCache().remove('lhb'); } catch (e) {}
  return out;
}
// Lịch của một ngày (T2–T6): { c, b } từ đợt bù đã duyệt, không có thì từ thời khóa biểu; null nếu chưa có thời khóa biểu. TK / LH truyền vào để khỏi đọc lại nhiều lần.
function effDay(day, dow, TK, LH) {
  LH = LH || lhbRead();
  for (let i = LH.length - 1; i >= 0; i--) if (LH[i].ok && LH[i].days && LH[i].days[day]) return LH[i].days[day];
  const v = (TK || tkbRead()).filter(x => x.from <= day).pop();
  return v ? { c: TKB_TIET.map((_, i) => ((v.cells && v.cells[dow]) || [])[i] || ''), b: TKB_TIET.map(() => 0) } : null;
}

// Trả về các buổi dạy trong tháng (yyyy-MM): [{ lop, day, tiet, so, bu }]
// Đọc tất cả buổi của tất cả lớp có ngày nằm trong tháng. assume = true: từ hôm nay trở đi (T2–T6) được điền theo thời khóa biểu đang áp dụng; tiết nào đã có buổi điểm danh (trùng lớp, ngày, tiết) thì bỏ qua.
function stdRaw(pw, month, assume) {
  chk(pw);
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Tháng không hợp lệ');
  const [yr, mo] = month.split('-');
  const nd = new Date(+yr, +mo, 0).getDate(), first = month + '-01', last = month + '-' + nd;
  const docs = fbQuery('att', fbRange('day', first, last));
  const sessions = docs.map(d => ({
    lop: String(d.lop || ''), day: String(d.day || ''), tiet: String(d.tiet || ''),
    so: +d.so || 1, bu: d.bu ? String(d.bu) : ''
  })).filter(s => s.lop && s.day >= first && s.day <= last);
  if (assume) {
    const today = todayStr(), tk = tkbRead(), lh = lhbRead(), real = sessions.slice();
    const covered = (x, day) => real.some(s => s.lop === x.lop && s.day === day && (!s.tiet || attOverlap(s.tiet, s.so, x.tiet, x.so)));
    for (let d = 1; d <= nd; d++) {
      const day = month + '-' + String(d).padStart(2, '0');
      if (day < today) continue;
      const dow = new Date(day + 'T00:00:00Z').getUTCDay();
      if (dow < 1 || dow > 5) continue;
      const e = effDay(day, dow, tk, lh);
      if (!e) continue;
      tkbSlots(e.c, e.b).forEach(x => { if (!covered(x, day)) sessions.push({ lop: x.lop, day, tiet: x.tiet, so: x.so, bu: x.bu ? day : '' }); });
    }
  }
  sessions.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : attRank(a.tiet) - attRank(b.tiet));
  return { month, sessions };
}

// Trả về thống kê số lượng học sinh theo tháng cho tất cả lớp.
// Mỗi lớp: bd (ban đầu = sĩ số đầu tháng), ht (hiện tại = sĩ số cuối tháng),
//           ly_do (tự tính từ per), ct_truong (giáo viên tự nhập, đọc từ stat/slhs_note_{lớp}_{tháng}).
function slhsRaw(pw, month) {
  chk(pw);
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Tháng không hợp lệ');
  const first = month + '-01', last = month + '-' + new Date(+month.slice(0,4), +month.slice(5), 0).getDate();
  const lops = classNamesRaw();
  if (!lops.length) return { month, classes: [], rows: {} };
  const clsDocs = fbBatchGet(lops.map(l => 'cls/' + l));
  // Đọc ghi chú chuyển trường đã lưu
  const noteIds = lops.map(l => 'stat/slhs_note_' + l + '_' + month);
  const noteDocs = fbBatchGet(noteIds);
  const rows = {}, prev = shiftDay(first, -1);
  lops.forEach(lop => {
    const doc = clsDocs['cls/' + lop] || {};
    const pm = perMap(doc);  // hàm từ Att.gs
    const stu = (doc.students || []);
    // Ban đầu: số em đang học vào ngày cuối tháng trước (= Hiện tại của tháng trước)
    const bd = stu.filter(n => perActive(pm[n], prev)).length;
    // Hiện tại: số em đang học vào ngày cuối tháng
    const ht = stu.filter(n => perActive(pm[n], last)).length;
    // Lý do tự tính, mỗi dòng một sự kiện theo ngày (cùng ngày, cùng loại thì gộp số lượng): "+2 bổ sung 12/10", "-1 nghỉ học 01/10".
    // Giai đoạn học đầu tiên bắt đầu trong tháng = bổ sung; các giai đoạn sau = học lại. Sự kiện tính từ ngày 01 của tháng (bd là sĩ số cuối tháng trước).
    const ev = {};
    const add = (day, sign, label) => { const k = day + '|' + sign + label; ev[k] = (ev[k] || 0) + 1; };
    stu.forEach(n => {
      const p = ((pm[n] && pm[n].p) || []).slice().sort((x, y) => x.f < y.f ? -1 : x.f > y.f ? 1 : 0);
      p.forEach((seg, i) => {
        if (seg.f && seg.f >= first && seg.f <= last) add(seg.f, '+', i === 0 ? 'bổ sung' : 'học lại');
        if (seg.o && seg.o >= first && seg.o <= last) add(seg.o, '-', 'nghỉ học');
      });
    });
    const lines = Object.keys(ev).sort().map(k => { const q = k.split('|'); return q[1][0] + ev[k] + ' ' + q[1].slice(1) + ' ' + q[0].slice(8) + '/' + q[0].slice(5, 7); });
    const noteDoc = noteDocs['stat/slhs_note_' + lop + '_' + month] || {};
    rows[lop] = { bd, ht, ly_do: lines.join('\n'), ct_truong: String(noteDoc.v || '') };
  });
  return { month, classes: lops, rows };
}

// Lưu ghi chú chuyển trường do giáo viên nhập: stat/slhs_note_{lớp}_{tháng}
function slhsNote(pw, month, lop, val) {
  chk(pw);
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Tháng không hợp lệ');
  lop = String(lop).trim();
  if (!LOP_RE.test(lop)) throw new Error('Lớp không hợp lệ');
  const id = 'slhs_note_' + lop + '_' + month;
  fbCommit([fbW.set('stat/' + id, { lop, month, v: String(val || '').trim() })]);
  return true;
}

// ===== Đặt lại dữ liệu học tập (dùng khi thử nghiệm) =====
// Xóa: giao bài (asg), bài nộp (sub), các lần làm trong ngày của học sinh (sd), số liệu Dashboard (agg), bài hoàn thành (rep) và danh sách "ngày đã giao" của từng lớp (dùng cho nút Sao chép).
// KHÔNG đụng: lớp và học sinh, danh sách test, vùng bấm, câu hỏi đã lưu, cấu hình.
// Cách dùng (trình soạn thảo Apps Script, chọn hàm rồi bấm Chạy, xem Nhật ký thực thi): chạy resetPreview() để xem số lượng sẽ bị xóa, rồi chạy resetLearningData() để xóa thật.
const RESET_COLLS = ['asg', 'sub', 'sd', 'agg', 'rep'];

function resetPreview() {
  RESET_COLLS.forEach(k => Logger.log(k + ': ' + fbCountWhere(k) + ' tài liệu sẽ bị xóa'));
  Logger.log('Danh sách ngày đã giao của ' + classNamesRaw().length + ' lớp sẽ được xóa (học sinh và lớp giữ nguyên).');
}

function resetLearningData() {
  const t0 = Date.now(), done = {};
  for (const c of RESET_COLLS) {
    done[c] = 0;
    for (;;) {
      if (Date.now() - t0 > 270000) { Logger.log('Chưa xong (hết thời gian). Hãy chạy lại resetLearningData(). Đã xóa: ' + JSON.stringify(done)); return; }
      const docs = fbQuery(c, null, 400);
      if (!docs.length) break;
      fbCommit(docs.map(d => fbW.del(c + '/' + d.__id)));
      done[c] += docs.length;
    }
  }
  const lops = classNamesRaw();
  for (let i = 0; i < lops.length; i += 100) fbCommit(lops.slice(i, i + 100).map(l => fbW.patch('cls/' + l, { days: [] })));
  try { CacheService.getScriptCache().removeAll(['tpl']); } catch (e) {}
  Logger.log('Đã đặt lại dữ liệu học tập: ' + JSON.stringify(done) + '; xóa danh sách ngày giao bài của ' + lops.length + ' lớp. Dashboard có thể còn số cũ tối đa 2 phút (bộ nhớ tạm), bấm Làm mới.');
}

// ---------- Chế độ thi (cảnh báo và khóa bài làm) ----------
function examGet(pw) { chk(pw); const d = fbGetDoc('meta/exam') || {}; return { on: !!d.on, max: +d.max || 3, act: ['redo', 'lock', 'close'].includes(d.act) ? d.act : 'redo', lockMin: +d.lockMin || 5, fs: !!d.fs }; }
function examSet(pw, c) {
  chk(pw);
  const o = { on: !!c.on, max: Math.min(20, Math.max(1, parseInt(c.max, 10) || 3)), act: ['redo', 'lock', 'close'].includes(c.act) ? c.act : 'redo', lockMin: Math.min(120, Math.max(1, parseInt(c.lockMin, 10) || 5)), fs: !!c.fs };
  fbCommit([fbW.set('meta/exam', o)]); return o;
}
// Mở khóa: đặt lại số lần vi phạm của một học sinh ở một bài trong ngày (giữ lại nhật ký)
function vioReset(pw, day, lop, name, id) {
  chk(pw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('Ngày không hợp lệ');
  fbCommit([fbW.patch('vio/' + day + '_' + String(lop).trim() + '_' + fbHash(name) + '_' + String(id).replace(/[^\w-]/g, ''), { n: 0, st: 'run', lockUntil: 0 })]);
  return { ok: 1 };
}