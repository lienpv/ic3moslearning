// ===== Web luyện tập IC3 - Google Apps Script =====
// Bài làm được gửi vào chính Google Form; điểm do Form tự chấm. Dữ liệu vận hành nằm trên Firebase (xem Fb.gs); bảng tính chỉ còn là nơi Form nhận bài.
const TZ = 'Asia/Ho_Chi_Minh';   // múi giờ để tính ngày

function doGet(e) {
  if (e && e.parameter && e.parameter.ai) {   // trang chuẩn bị lời giải AI của giáo viên
    if (!aiSecretOk(e.parameter.ai)) return HtmlService.createHtmlOutput('Không có quyền.');
    const a = HtmlService.createTemplateFromFile('AiPrep'); a.k = String(e.parameter.ai).replace(/[^\w-]/g, '');
    return a.evaluate().setTitle('Chuẩn bị lời giải AI').addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  const t = HtmlService.createTemplateFromFile('Index');
  // Tên/số máy gửi qua link, ví dụ ?pc=HS37 (chỉ giữ chữ, số, gạch để an toàn)
  t.url = ScriptApp.getService().getUrl();   // địa chỉ trang, để nút "Chuyển sang thẻ khác" mở bài xem lại ở thẻ mới
  t.rv = encodeURIComponent(String((e && e.parameter && e.parameter.rv) || '').slice(0, 300));   // id|ms|nhãn|tên|lớp của bài xem lại mở ở thẻ mới
  t.pc = String((e && e.parameter && (e.parameter.pc || e.parameter.may)) || '').replace(/[^\w-]/g, '').slice(0, 30);
  return t.evaluate()
    .setTitle('Bộ câu hỏi ôn luyện IC3/MOS')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Bộ nhớ tạm phía máy chủ (dùng chung cho mọi học sinh): đọc nguồn một lần, trả lại từ bộ nhớ trong ttl giây (tối đa 21600 = 6 giờ, giới hạn của Apps Script)
function cached(key, ttl, fn) {
  const c = CacheService.getScriptCache(), h = c.get(key);
  if (h) return JSON.parse(h);
  const v = fn();
  try { c.put(key, JSON.stringify(v), Math.min(ttl, 21600)); } catch (e) {}
  return v;
}

// Bộ nhớ tạm theo phiên bản: dữ liệu được giữ tối đa 6 giờ, nhưng khi giáo viên sửa (trang giáo viên tăng số phiên bản ở Firebase meta/ver)
// thì khóa đổi và dữ liệu được đọc lại. Chính số phiên bản chỉ nhớ 60 giây, nên thay đổi đến học sinh trong vòng ~1 phút.
// kind = 'cls' (lớp, học sinh) | 'tests' (danh sách bài) | 'quiz' (câu hỏi)
function verAll(fresh) {   // cả tài liệu meta/ver (nhớ 60 giây)
  const c = CacheService.getScriptCache();
  let v = fresh ? null : c.get('ver');
  v = v ? JSON.parse(v) : null;
  if (!v) {
    try { v = fbGetDoc('meta/ver') || {}; } catch (e) { v = {}; }
    try { c.put('ver', JSON.stringify(v), 60); } catch (e) {}
  }
  return v;
}
function verOf(kind, fresh) { return verAll(fresh)[kind] || 0; }
function vcached(kind, key, ttl, fn, fresh) {
  const c = CacheService.getScriptCache(), k = key + '|' + verOf(kind, fresh);
  if (!fresh) { const h = c.get(k); if (h) return JSON.parse(h); }
  const v = fn();
  try { c.put(k, JSON.stringify(v), Math.min(ttl, 21600)); } catch (e) {}
  return v;
}
const CACHE_DS = 21600;   // lớp, học sinh: tối đa 6 giờ (giới hạn của Apps Script); đổi khi giáo viên sửa nhờ số phiên bản, hết hạn thì chỉ đọc lại 1 tài liệu Firebase

// Chạy khi muốn mọi bộ nhớ tạm (lớp, học sinh, danh sách bài, câu hỏi) được đọc lại ngay
function clearCache() {
  const now = Date.now();
  fbCommit([fbW.patch('meta/ver', { cls: now, att: now, tests: now, quiz: now })]);
  CacheService.getScriptCache().remove('ver');
}

function getTests() { return vcached('tests', 'tests', 21600, getTestsRaw); }

// Danh sách test: Firebase meta/topics = { list: [{ id, khoi, cd, t, fid, type }] } (trang giáo viên quản lý ở Danh sách chủ đề)
function getTestsRaw() {
  const d = fbGetDoc('meta/topics');
  return ((d && d.list) || []).filter(x => x.id && x.fid).map(x => ({ id: String(x.id), khoi: String(x.khoi), chude: String(x.cd), test: String(x.t), fid: String(x.fid) }));
}

// Tìm bài theo Mã (từ danh sách test đã nhớ tạm; giáo viên thêm/sửa test thì danh sách được làm mới trong ~1 phút)
function topicInfo(id) {
  const t = getTests().find(x => x.id === String(id).trim());
  if (!t) throw new Error('Không tìm thấy bài ' + id);
  return t;
}

const formOf = id => FormApp.openById(topicInfo(id).fid);


// ----- Câu hỏi "bấm vào hình": vùng đúng khai báo ở trang giáo viên (mỗi vùng = 1 hình chữ nhật, tính theo % của hình) -----
function hotspots(id) { return vcached('quiz', 'hot' + id, 21600, () => hotspotsRaw(id)); }
function hotspotsRaw(id) {
  const d = fbGetDoc('hot/' + id);   // hot/{Mã} = { regions: [{ q, id, opt, x, y, w, h }] } (trang giáo viên ghi ở Cấu hình vùng bấm)
  return ((d && d.regions) || []).filter(r => String(r.opt || '').trim() !== '')
    .map(r => ({ q: String(r.q || '').trim(), id: String(r.id || '').trim(), opt: String(r.opt).trim(), x: +r.x, y: +r.y, w: +r.w, h: +r.h }));
}
const hotFor = (hs, id, title) => hs.filter(h => h.id ? h.id === String(id) : h.q === String(title).trim());

// Trả câu hỏi cho học sinh: câu "bấm vào hình" chỉ gửi hình và số vùng, KHÔNG gửi tọa độ/đáp án
function getQuiz(id) {
  const r = quizRaw(id), hs = hotspots(id);
  if (!hs.length) return r;
  return { title: r.title, items: r.items.map(o => {
    const z = hotFor(hs, o.id, o.q);
    return z.length ? { id: o.id, q: o.q, t: 'hot', img: o.img } : o;
  }) };
}

// Câu hỏi của một test, giữ rất lâu ở 3 tầng:
//  1) bộ nhớ tạm Apps Script (nhanh nhất, tối đa 6 giờ, mỗi mục ≤ 100KB nên bài nhiều hình có thể không vừa)
//  2) Firebase qz/{Mã} + qimg/{Mã}_{n} (bền, giữ đến khi giáo viên bấm Cache lại / đổi thang điểm hoặc đổi link Form; số phiên bản gồm số chung + số riêng của test)
//  3) đọc lại từ Google Form + Forms API (chậm vài giây, chỉ xảy ra khi tầng 1 và 2 đều không dùng được)
function quizRaw(id) {
  const t = topicInfo(id), fid = t.fid.slice(-6), ver = quizVerOf(verAll(), t.id), c = CacheService.getScriptCache(), k = 'v4q' + t.id + fid + '|' + ver;
  const h = c.get(k);
  if (h) return JSON.parse(h);
  let r = null;
  try { r = quizLoad(t.id, fid, ver); } catch (e) { Logger.log('Đọc câu hỏi từ Firebase lỗi: ' + e.message); }
  if (!r) {
    r = quizBuild(t.fid);   // Quiz.gs (dùng chung với trang giáo viên)
    try { quizSave(t.id, fid, ver, r); } catch (e) { Logger.log('Ghi câu hỏi lên Firebase lỗi: ' + e.message); }
  }
  try { c.put(k, JSON.stringify(r), 21600); } catch (e) {}
  return r;
}


// Danh sách lớp (meta/classes trên Firebase, giáo viên quản lý), đã sắp theo khối rồi số lớp
function getClasses() {
  return vcached('cls', 'classes', CACHE_DS, () => {
    const d = fbGetDoc('meta/classes');
    return ((d && d.list) || []).map(String).filter(l => LOP_RE.test(l)).sort(lopSort);
  });
}

// ===== Danh sách đăng nhập theo điểm danh (trang giáo viên ghi att/{lớp}_{ngày}_{n} và cls/{lớp}) =====
// Thứ tự giờ học của tiết: S1..S5 = 1..5, C1..C3 = 11..13; tiết trống = chưa rõ
const dsRank = t => /^S[1-5]$/.test(t) ? +t[1] : /^C[1-3]$/.test(t) ? 10 + +t[1] : 99;
// Buổi nào "sau" hơn trong ngày: so theo tiết khi cả hai có tiết, ngược lại theo giờ lưu
const dsCmp = (a, b) => dsRank(a.tiet) < 99 && dsRank(b.tiet) < 99 ? (dsRank(a.tiet) - dsRank(b.tiet)) || (a.n - b.n) : (a.t || 0) - (b.t || 0) || (a.n - b.n);
// Em đang học vào ngày day (không có giai đoạn riêng = học từ đầu, chưa nghỉ): f <= day và (chưa nghỉ hoặc day < o)
const dsActive = (p, day) => !p || !p.length || p.some(x => x.f <= day && (!x.o || day < x.o));
// cd = tài liệu cls/{lớp}; ses = các buổi điểm danh của lớp trong ngày day
// Khóa tắt (khoa === false): mọi em đang học đều vào được. Khóa bật (mặc định): chưa có buổi nào hôm nay thì chưa ai vào được ('chua');
// có buổi thì lấy buổi có tiết muộn nhất: em đang học và không vắng. Buổi học bù tính theo ngày được bù (bu).
function dsRoster(cd, ses, day) {
  const names = ((cd && cd.students) || []).map(String), per = {};
  ((cd && cd.per) || []).forEach(e => { if (e && e.n) per[String(e.n)] = (e.p || []).map(x => ({ f: String(x.f || ''), o: String(x.o || '') })); });
  if (cd && cd.khoa === false) return { st: 'ok', names: names.filter(n => dsActive(per[n], day)) };
  if (!ses.length) return { st: 'chua', names: [] };
  const last = ses.slice().sort(dsCmp).pop(), ref = String(last.bu || day), vang = {};
  (last.vang || []).forEach(n => vang[String(n)] = 1);
  return { st: 'ok', names: names.filter(n => dsActive(per[n], ref) && !vang[n]) };
}

// Danh sách học sinh được đăng nhập hôm nay của một lớp: { d: ngày, st: 'ok' | 'chua' (lớp chưa điểm danh), names: [...] }
// Nhớ tạm theo ngày + số phiên bản 'att' (trang giáo viên tăng khi lưu điểm danh) + 'cls' (đổi danh sách lớp).
// force = true (nút "Tải lại danh sách"): bỏ qua bộ nhớ tạm
function getStudents(lop, force) {
  lop = String(lop);
  if (!LOP_RE.test(lop)) return { d: '', st: 'ok', names: [] };
  const day = todayStr();
  return vcached('att', 'ds2' + lop + '|' + day + '|' + verOf('cls', !!force), CACHE_DS, () => {
    const cd = fbGetDoc('cls/' + lop);
    const ses = cd && cd.khoa !== false ? fbQuery('att', fbPrefix('att', lop + '_' + day + '_')).filter(x => x.day === day && x.lop === lop) : [];
    const r = dsRoster(cd, ses, day);
    r.d = day;
    return r;
  }, !!force);
}

// Đọc điểm Form đã chấm từ Sheet liên kết (tab đặt tên theo Mã test; cột Score/Điểm). Khớp dòng theo họ tên + thời điểm nộp
let WHY = ''; // lý do không đọc được điểm (hiển thị để chẩn đoán)
function readScore(f, ts, name, id) {
  WHY = '';
  let bid = null;
  try { bid = f.getDestinationId(); } catch (e) {}
  if (!bid) { WHY = 'Form chưa liên kết với Google Sheets'; return null; }
  let book;
  try { book = SpreadsheetApp.openById(bid); } catch (e) { WHY = 'không mở được Sheet liên kết: ' + e.message; return null; }
  const only = book.getSheetByName(String(id)), sheets = only ? [only] : book.getSheets();
  for (let n = 0; n < 15; n++) {
    if (n) Utilities.sleep(1000);
    for (const sh of sheets) {
      const lr = sh.getLastRow(), lc = sh.getLastColumn();
      if (lr < 2 || !lc) { WHY = 'Sheet liên kết chưa có dòng dữ liệu nào'; continue; }
      const h = sh.getRange(1, 1, 1, lc).getValues()[0];
      const sc = h.findIndex(x => /^(total )?(score|điểm( số)?)$/i.test(String(x).trim()));
      if (sc < 0) { WHY = 'tab "' + sh.getName() + '" không có cột Score/Điểm'; continue; }
      WHY = 'chưa thấy dòng bài làm mới trong Sheet liên kết';
      const nc = h.findIndex(x => /^họ và tên$/i.test(String(x).trim()));
      const r0 = Math.max(2, lr - 39), v = sh.getRange(r0, 1, lr - r0 + 1, lc).getValues();
      for (let i = v.length - 1; i >= 0; i--) {
        const d = v[i][0];
        if (d instanceof Date && Math.abs(d.getTime() - ts) > 10000) continue;
        if (nc >= 0 && normName(v[i][nc]) !== name) continue;
        // Sheet lưu điểm là số (vd 800) và chỉ hiển thị "800 / 1800" nhờ định dạng ô; chấp nhận cả hai dạng
        const m = String(v[i][sc]).trim().match(/^([\d.,]+)\s*(?:\/\s*([\d.,]+))?$/);
        if (m) {
          let total = m[2] ? parseFloat(m[2].replace(',', '.')) : null;
          if (total == null) {   // ô điểm là số thuần; tổng điểm nằm ở định dạng hiển thị "800 / 1800"
            const dm = String(sh.getRange(r0 + i, sc + 1).getDisplayValue()).match(/\/\s*([\d.,]+)/);
            if (dm) total = parseFloat(dm[1].replace(',', '.'));
          }
          return { got: parseFloat(m[1].replace(',', '.')), total: total };
        }
        WHY = 'đã có dòng bài làm nhưng ô điểm là "' + v[i][sc] + '"';
        break;
      }
    }
  }
  return null;
}

// Điểm lấy ngay từ đối tượng vừa nộp: cộng điểm từng câu. Trả null (để đọc từ Sheet) nếu Form có câu dạng bảng (Apps Script không đọc được điểm loại này),
// có câu chưa có điểm, hoặc không tính được tổng điểm tối đa
function directScore(sub, items) {
  try {
    const AS = { MULTIPLE_CHOICE: 'asMultipleChoiceItem', CHECKBOX: 'asCheckboxItem', LIST: 'asListItem', TEXT: 'asTextItem', PARAGRAPH_TEXT: 'asParagraphTextItem', SCALE: 'asScaleItem', DATE: 'asDateItem', TIME: 'asTimeItem' };
    let total = 0;
    for (const it of items) {
      const ty = String(it.getType());
      if (ty === 'GRID' || ty === 'CHECKBOX_GRID') return null;
      if (AS[ty]) total += Number(it[AS[ty]]().getPoints()) || 0;
    }
    if (!(total > 0)) return null;
    let got = 0;
    for (const g of sub.getGradableItemResponses()) {
      const s = g.getScore();
      if (s == null) return null;
      got += Number(s);
    }
    return { got: got, total: total };
  } catch (e) { return null; }
}

// Bọc lại: (1) chống nộp trùng theo mã sid của lần làm bài, (2) trả lỗi bất kỳ về cho người dùng và ghi Nhật ký
function submit(p) {
  const sid = String(p.sid || '').replace(/[^\w-]/g, '').slice(0, 60), cache = CacheService.getScriptCache(), key = 'sub' + sid;
  if (sid) {
    let st = cache.get(key);
    if (!st) cache.put(key, 'busy', 300);
    else {   // lần làm bài này đã/đang được xử lý: trả lại kết quả cũ, không gửi lại vào Form
      for (let k = 0; k < 40 && st === 'busy'; k++) { Utilities.sleep(1000); st = cache.get(key); }
      return st && st !== 'busy' ? JSON.parse(st) : { err: 'Bài đang được chấm, vui lòng đợi giây lát rồi thử lại.' };
    }
  }
  try {
    const r = doSubmit(p);
    if (!r.err) { try { if (examCfg().on) fbCommit([fbW.patch(vioPath(todayStr(), String(p.lop).trim(), normName(p.name), p.id), { n: 0, st: 'run', lockUntil: 0 })]); } catch (e) {} }   // nộp xong: lần làm sau đếm lại từ 0
    if (sid) { if (r.err && /đóng nhận bài/.test(r.err)) cache.remove(key); else cache.put(key, JSON.stringify(r), 21600); }
    return r;
  } catch (e) {
    if (sid) cache.remove(key);
    Logger.log(e.stack || e);
    return { err: 'Lỗi hệ thống: ' + e.message };
  }
}

function doSubmit(p) {
  const info = topicInfo(p.id), f = FormApp.openById(info.fid), T = FormApp.ItemType, name = normName(p.name);
  try { const cx = examCfg(); if (cx.on) { const vd = fbGetDoc(vioPath(todayStr(), String(p.lop).trim(), name, p.id)); if (vd && vd.st === 'dead') return { err: 'Bài làm này đã bị hủy do vi phạm quy chế thi.' }; } } catch (e) { Logger.log('Kiểm tra vi phạm lỗi: ' + e.message); }
  if (!f.isAcceptingResponses()) return { err: 'Bài này đang đóng nhận bài. Em hãy báo giáo viên.' };
  const day = todayStr(), tk = taskOf(p.lop, day, null), it0 = tk && tk.items.find(x => x.id === info.id);   // nhiệm vụ đang giao cho lớp (điền vào Form + tính đạt/chưa đạt)
  const resp = f.createResponse(), hs = hotspots(info.id), items = f.getItems();
  items.forEach(it => {
    const t = it.getType(), title = it.getTitle(), a = p.ans[String(it.getId())];
    try {
    if (INFO.test(title)) {   // câu thông tin: web tự điền để mỗi dòng trong Sheet liên kết tự mô tả (ai, lớp nào, nhiệm vụ nào, máy nào)
      const tx = t == T.TEXT || t == T.PARAGRAPH_TEXT, put = v => { if (tx && String(v) !== '') resp.withItemResponse((t == T.TEXT ? it.asTextItem() : it.asParagraphTextItem()).createResponse(String(v))); };
      if (/^\s*họ/i.test(title)) put(name);
      else if (/lớp/i.test(title)) {
        if (tx) put('Lớp ' + p.lop);   // chữ "Lớp 4.10" để Sheets không đổi thành số 4,1
        else if (t == T.LIST || t == T.MULTIPLE_CHOICE) {
          const x = t == T.LIST ? it.asListItem() : it.asMultipleChoiceItem();
          const v = x.getChoices().map(c => c.getValue()).find(c => c.replace(/^lớp\s*/i, '').trim() === p.lop);
          if (v) resp.withItemResponse(x.createResponse(v));
        }
      }
      else if (/nhiệm/i.test(title)) put(it0 ? tk.no : '');
      else if (/máy/i.test(title)) put(String(p.may || '').replace(/\D/g, '').slice(0, 3));
      return;
    }
    const z = hotFor(hs, it.getId(), title);
    if (z.length) {   // câu bấm vào hình: chỉ có 1 vùng đúng. Mọi chấm tròn phải có tâm nằm trong vùng; có chấm lệch ra ngoài thì cả câu để trống (0 điểm)
      const r = z[0], dots = Array.isArray(a) ? a : [];
      if (dots.length && dots.every(d => d.x >= r.x && d.x <= r.x + r.w && d.y >= r.y && d.y <= r.y + r.h)) {
        if (t == T.CHECKBOX) resp.withItemResponse(it.asCheckboxItem().createResponse([r.opt]));
        else if (t == T.MULTIPLE_CHOICE) resp.withItemResponse(it.asMultipleChoiceItem().createResponse(r.opt));
      }
      return;
    }
    if (a === undefined) return;
    if (t == T.MULTIPLE_CHOICE) resp.withItemResponse(it.asMultipleChoiceItem().createResponse(a));
    else if (t == T.LIST) resp.withItemResponse(it.asListItem().createResponse(a));
    else if (t == T.CHECKBOX) resp.withItemResponse(it.asCheckboxItem().createResponse(a));
    else if (t == T.GRID) { const g = it.asGridItem(); resp.withItemResponse(g.createResponse(g.getRows().map(r => a[r]))); }
    } catch (e) { throw new Error('Câu "' + title.slice(0, 50) + '": ' + e.message); }
  });
  const sub = resp.submit(), ts = sub.getTimestamp().getTime();
  let sc = directScore(sub, items);   // điểm lấy ngay lúc nộp (nhanh); bài có câu dạng bảng (GRID) hoặc lỗi gì thì đọc từ Sheet liên kết như cũ
  const src = sc ? 'trực tiếp' : 'sheet';
  if (!sc) sc = readScore(f, ts, name, info.id);
  Logger.log('Điểm ' + info.id + ' (' + src + '): ' + (sc ? sc.got + '/' + sc.total : 'chưa có'));
  const thr = it0 ? it0.thr : null, pass = sc && thr != null ? sc.got >= thr : null;   // điểm yêu cầu lấy từ Nhiệm vụ bài học đang giao
  // KHÔNG ghi tab Data ở đây: trigger onResp trên bảng tính kết quả sẽ chép dòng mới sang Data. Chỉ nhớ tạm để lịch sử/tiến độ của học sinh hiện đúng ngay
  pendAdd(p.lop, name, { d: ts, cd: info.chude, t: info.test, got: sc ? sc.got : '', kq: pass === null ? '' : pass ? 'Đạt' : 'Chưa đạt', no: it0 ? tk.no : 0, id: info.id });
  if (!sc) return { err: 'Bài đã được gửi nhưng chưa đọc được điểm (' + WHY + '). Hãy báo giáo viên.' };
  const rv = saveReview(sub, items, p.ans, ts, info.id, day, p.lop, name);   // bài làm + điểm từng câu để học sinh xem lại trong ngày
  return { got: sc.got, total: sc.total, thr: thr, pass: pass, rk: rv.rk, rvErr: rv.err };
}

// ===== Xem lại bài đã nộp (chỉ trong ngày): rv/{ngày}_{lớp}_{mã tên} = { rows: [{ ms, id, q: [{ n: mã câu, p: điểm câu, s: điểm đạt, a: đáp án em chọn }] }] }
// Điểm từng câu lấy từ Form (getScore). Câu dạng bảng (GRID) Form không cho điểm/đáp án từng câu nên không có p, s.
const RV_TYPES = { MULTIPLE_CHOICE: 'asMultipleChoiceItem', LIST: 'asListItem', CHECKBOX: 'asCheckboxItem', GRID: '' };
// Gọi Google Forms API (REST) — cho phép đọc điểm/đáp án từng dòng của câu bảng mà FormApp không cho
function formsApi(fid, path) {
  const r = UrlFetchApp.fetch('https://forms.googleapis.com/v1/forms/' + fid + (path || ''), { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Forms API ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 150));
  return JSON.parse(r.getContentText());
}
// Gọi nền khi học sinh mở test: nạp sẵn đáp án đúng để lúc xem lại không phải chờ
function warmKey(id) { try { rvShared(id); } catch (e) { Logger.log('warmKey lỗi: ' + e.message); } return 1; }

function saveReview(sub, items, ans, ms, id, day, lop, name) {
  let st = 'bắt đầu';   // bước đang chạy, để báo lỗi rõ chỗ nào
  try {
    const sc = {};
    st = 'đọc điểm các câu';
    try { sub.getGradableItemResponses().forEach(g => { try { sc[String(g.getItem().getId())] = g.getScore(); } catch (e) {} }); } catch (e) {}   // câu bảng (GRID) không đọc được điểm: bỏ qua, không làm hỏng cả bài
    const q = [];
    items.forEach(it => {
      const ty = String(it.getType());
      if (!(ty in RV_TYPES)) return;
      st = 'câu "' + String(it.getTitle()).slice(0, 40) + '" (' + ty + ')';
      if (INFO.test(it.getTitle())) return;
      const iid = String(it.getId()), o = { n: iid };
      if (RV_TYPES[ty]) {
        let pt = null;
        try { pt = Number(it[RV_TYPES[ty]]().getPoints()) || 0; } catch (e) {}
        if (pt !== null) {
          o.p = pt;
          if (sc[iid] != null) o.s = Number(sc[iid]); else if (!(iid in sc)) o.s = 0;   // không có trả lời = 0 điểm
        }
      }
      const a = ans && ans[iid];
      if (a !== undefined) o.a = a;
      q.push(o);
    });
    st = 'ghi lên Firebase';
    const row = { ms: ms, id: id, q: q };
    fbCommit([fbW.append('rv/' + fbSdId(day, lop, name), 'rows', [row], { day: day, lop: lop, name: name })]);
    return { rk: ms };
  } catch (e) { Logger.log('Ghi bài làm để xem lại lỗi (' + st + '): ' + (e.stack || e)); return { err: String(e.message || e).slice(0, 250) + ' [' + st + ']' }; }
}

// Đáp án đúng của một test: { mã câu: đáp án (chuỗi) | [các đáp án] } đọc từ Form quiz. Giữ ở bộ nhớ tạm + Firebase key/{Mã}, đổi khi giáo viên "Cache lại test" / đổi thang điểm (cùng số phiên bản với câu hỏi).
// Câu bảng (GRID) Form không cho đọc đáp án nên không có.
function keyOf(id) {
  const t = topicInfo(id), fid = t.fid.slice(-6), ver = quizVerOf(verAll(), t.id) + 'g', c = CacheService.getScriptCache(), k = 'key' + t.id + fid + '|' + ver, h = c.get(k);
  if (h) return JSON.parse(h);
  let key = null;
  try { const d = fbGetDoc('key/' + t.id); if (d && d.fid === fid && d.ver === ver && d.k) key = JSON.parse(d.k); } catch (e) {}
  if (!key) {
    key = {};
    const T = FormApp.ItemType;
    FormApp.openById(t.fid).getItems().forEach(it => {
      const ty = it.getType();
      const ch = ty == T.MULTIPLE_CHOICE ? it.asMultipleChoiceItem().getChoices() : ty == T.LIST ? it.asListItem().getChoices() : ty == T.CHECKBOX ? it.asCheckboxItem().getChoices() : null;
      if (!ch) return;
      const ok = ch.filter(x => x.isCorrectAnswer()).map(x => x.getValue());
      if (ok.length) key[String(it.getId())] = ty == T.CHECKBOX ? ok : ok[0];
    });
    // câu bảng: mỗi dòng là một câu con có đáp án đúng và điểm riêng (Forms API); itemId của API là số hex của getId()
    ((formsApi(t.fid).items) || []).forEach(i => {
      if (!i.questionGroupItem) return;
      key[String(parseInt(i.itemId, 16))] = { rows: i.questionGroupItem.questions.map(w => { const gr = w.grading || {}, a = ((gr.correctAnswers || {}).answers || [])[0]; return { q: w.questionId, t: w.rowQuestion.title, p: Number(gr.pointValue) || 0, c: a ? a.value : '' }; }) };
    });
    try { fbCommit([fbW.set('key/' + t.id, { fid: fid, ver: ver, k: JSON.stringify(key) })]); } catch (e) { Logger.log('Ghi đáp án lên Firebase lỗi: ' + e.message); }
  }
  try { c.put(k, JSON.stringify(key), 21600); } catch (e) {}
  return key;
}

// Bài làm để xem lại: chỉ bài của chính em, chỉ trong ngày hôm nay. Trả câu hỏi (kèm vùng đúng của câu bấm vào hình), đáp án đúng và bài làm của em.
function getReview(name, lop, id, ms) {
  name = normName(String(name || '').slice(0, 80)); lop = String(lop || '').trim().slice(0, 10); ms = +ms;
  const d = fbGetDoc('rv/' + fbSdId(todayStr(), lop, name)), row = ((d && d.rows) || []).find(r => r.id === id && Math.abs(+r.ms - ms) <= 5000);
  if (!row) return { err: 'Không tìm thấy bài làm để xem lại (chỉ xem được bài làm trong ngày hôm nay).' };
  const sh = rvShared(id);
  return { title: sh.title, items: sh.items, key: sh.key, rows: row.q, gr: sh.gr };
}

// Phần dùng chung của mọi học sinh khi xem lại (câu hỏi, đáp án đúng, đáp án câu bảng): gom thành MỘT mục nhớ tạm, học sinh sau chỉ còn đọc bài làm của mình
function rvShared(id) {
  const t = topicInfo(id), c = CacheService.getScriptCache(), k = 'rvs' + t.id + t.fid.slice(-6) + '|' + quizVerOf(verAll(), t.id) + '|' + verOf('quiz'), h = c.get(k);
  if (h) return JSON.parse(h);
  const r = quizRaw(id), hs = hotspots(id), key = keyOf(id), gr = {};
  const items = r.items.map(o => { const z = hotFor(hs, o.id, o.q); return z.length ? Object.assign({}, o, { t: 'hot', z: { x: z[0].x, y: z[0].y, w: z[0].w, h: z[0].h } }) : o; });
  items.forEach(o => { const w = o.t === 'grid' && key[o.id]; if (w && w.rows) gr[o.id] = w.rows.map(x => ({ t: x.t, c: x.c, p: x.p })); });   // trang tự so đáp án em chọn với đáp án đúng (Form chấm khớp chính xác)
  const out = { title: r.title, items: items, key: key, gr: gr };
  try { c.put(k, JSON.stringify(out), 21600); } catch (e) {}   // shortcut: quá 100KB thì không nhớ tạm được (vẫn chạy đúng, chỉ chậm), cần thì tách nhỏ
  return out;
}

// ===== Trợ lý AI (Gemini) — lời giải được TẠO SẴN trước giờ học =====
// Giáo viên mở trang chuẩn bị: <địa chỉ trang học sinh>?ai=<AI_SECRET>, bấm "Tạo lời giải" cho từng bài. Gemini chạy từng câu, lưu Firebase ai/{Mã}_{câu}.
// Học sinh bấm nút AI chỉ ĐỌC lời giải đã lưu (không gọi Gemini, không chờ, không hết hạn mức). Gửi Gemini cả hình gốc của câu hỏi/đáp án.
// Script Properties: GEMINI_KEY, AI_SECRET (từ 6 ký tự, giữ kín), GEMINI_MODEL (tùy chọn), GEMINI_THINK (tùy chọn, mặc định minimal; off = bỏ). Giáo viên bật/tắt ở trang giáo viên: meta/ai = { on: true }.
const AI_MODEL = 'gemini-3.8-flash';
const AI_SYS = 'Em là trợ lý giúp học sinh tiểu học (lớp 3-5) ôn luyện Tin học quốc tế IC3, trả lời bằng tiếng Việt đơn giản, dễ hiểu. '
  + 'Trả về JSON có 3 trường: '
  + '"tomtat": gợi ý rất ngắn (tối đa 40 từ) giúp em nghĩ ra đáp án, KHÔNG nói đáp án; '
  + '"chitiet": lời giải thích đầy đủ (80-130 từ) vì sao đáp án đúng; nếu cần nói về các đáp án còn lại thì mỗi đáp án một dòng bắt đầu bằng "- " kèm lý do rất ngắn; KHÔNG ghi câu "đáp án đúng là" ở đây; '
  + '"dapan": chỉ nội dung đáp án đúng (câu nhiều đáp án hoặc câu dạng bảng: mỗi ý một dòng). '
  + 'Chỉ được dùng hai kiểu định dạng: **chữ đậm** cho từ khóa quan trọng và dòng bắt đầu bằng "- " cho danh sách; không dùng tiêu đề, dấu thăng, bảng hay mã. '
  + 'Không gọi đáp án bằng A/B/C/D vì thứ tự đáp án bị xáo trộn; hãy nhắc đúng nội dung đáp án. '
  + 'Nếu có dòng "Đáp án đúng theo giáo viên" thì bắt buộc theo đúng đáp án đó.';
const AI_SCHEMA = { type: 'OBJECT', properties: { tomtat: { type: 'STRING' }, chitiet: { type: 'STRING' }, dapan: { type: 'STRING' } }, required: ['tomtat', 'chitiet', 'dapan'] };

function aiOn() {
  const c = CacheService.getScriptCache(), h = c.get('aion');
  if (h !== null) return h === '1';
  let on = false;
  try { const d = fbGetDoc('meta/ai'); on = !!(d && d.on); } catch (e) {}
  try { c.put('aion', on ? '1' : '0', 60); } catch (e) {}
  return on;
}
// ---------- Chế độ thi: cảnh báo và khóa bài làm ----------
// meta/exam = {on, max, act:'redo'|'lock'|'close', lockMin, fs}; vio/{ngày}_{lớp}_{mã tên}_{mã bài} = {n, st:'run'|'dead', lockUntil, log:[{k,ms}]}
function examCfg() {
  const c = CacheService.getScriptCache(), h = c.get('exam');
  if (h) return JSON.parse(h);
  let o = { on: false };
  try {
    const d = fbGetDoc('meta/exam');
    if (d && d.on) o = { on: true, max: Math.min(20, Math.max(1, +d.max || 3)), act: ['redo', 'lock', 'close'].includes(d.act) ? d.act : 'redo', lockMin: Math.min(120, Math.max(1, +d.lockMin || 5)), fs: !!d.fs };
  } catch (e) {}
  try { c.put('exam', JSON.stringify(o), 60); } catch (e) {}
  return o;
}
const vioPath = (day, lop, name, id) => 'vio/' + fbSdId(day, lop, name) + '_' + String(id).replace(/[^\w-]/g, '');
function vioView(d, cfg) {
  d = d || {};
  return { n: +d.n || 0, max: cfg.max, st: d.st === 'dead' ? 'dead' : 'run', lockUntil: +d.lockUntil || 0, act: cfg.act, now: Date.now() };
}
function vioGet(name, lop, id) {
  const cfg = examCfg(); if (!cfg.on) return { off: 1 };
  return vioView(fbGetDoc(vioPath(todayStr(), String(lop).trim(), normName(name), id)), cfg);
}
// Ghi vi phạm (kinds = mảng loại). Máy chủ chống trùng 1,5 giây; đủ số lần thì hủy bài và ghi một lần làm "Bị hủy"
function vioAdd(name, lop, id, kinds) {
  const cfg = examCfg(); if (!cfg.on) return { off: 1 };
  name = normName(name); lop = String(lop).trim();
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const day = todayStr(), path = vioPath(day, lop, name, id), d = fbGetDoc(path) || {}, now = Date.now(), log = d.log || [];
    if (d.st === 'dead') return vioView(d, cfg);
    const last = log.length ? +log[log.length - 1].ms : 0;
    if (now - last < 1500) return vioView(d, cfg);   // trùng với lần vừa ghi
    const k = String((kinds || [])[0] || 'khac').replace(/[^\w]/g, '').slice(0, 20);
    log.push({ k, ms: now });
    const n = (+d.n || 0) + 1, dead = n >= cfg.max, nd = { day, lop, name, id: String(id), n, st: dead ? 'dead' : 'run', lockUntil: dead && cfg.act === 'lock' ? now + cfg.lockMin * 60000 : 0, log: log.slice(-50) };
    fbCommit([fbW.set(path, nd)]);
    if (dead) {
      const t = topicInfo(id), tk = taskOf(lop, day, null), it = tk && tk.items.find(x => x.id === t.id);
      fbSaveSubmission({ t, ts: new Date(now), name, lop, day, got: '', thr: '', kq: 'Bị hủy', may: '', no: it ? tk.no : 0 });
    }
    return vioView(nd, cfg);
  } finally { lock.releaseLock(); }
}
// Cho làm lại: chỉ khi giáo viên cho phép (redo) hoặc đã hết giờ khóa (lock). Giáo viên mở khóa thì vioReset đã đặt lại.
function vioRedo(name, lop, id) {
  const cfg = examCfg(); if (!cfg.on) return { ok: 1 };
  name = normName(name); lop = String(lop).trim();
  const path = vioPath(todayStr(), lop, name, id), d = fbGetDoc(path);
  if (!d || d.st !== 'dead') return { ok: 1 };
  const okRedo = cfg.act === 'redo' || (cfg.act === 'lock' && Date.now() >= (+d.lockUntil || 0));
  if (!okRedo) return { err: cfg.act === 'lock' ? 'Bài đang bị khóa, em chưa làm lại được.' : 'Bài thi này đã đóng, em không được làm lại.' };
  fbCommit([fbW.patch(path, { n: 0, st: 'run', lockUntil: 0 })]);   // giữ lại nhật ký log để giáo viên xem
  return { ok: 1 };
}

function aiSecretOk(s) { const k = PropertiesService.getScriptProperties().getProperty('AI_SECRET'); return !!k && k.length >= 6 && String(s) === k; }
const aiVer = t => quizVerOf(verAll(), t.id) + 'b';   // 'b' = định dạng 3 phần; đổi đề thì lời giải cũ tự hết hiệu lực

// Nội dung gửi Gemini: chữ câu hỏi + đáp án + đáp án đúng (nếu có) + hình (hình trong câu hỏi, hình của từng đáp án)
function aiParts(it, k) {
  const L = ['Câu hỏi: ' + it.q];
  if (it.t == 'mc' || it.t == 'cb') L.push('Các đáp án:\n' + it.o.map(x => '- ' + x).join('\n') + (it.t == 'cb' ? '\n(Câu này chọn nhiều đáp án)' : ''));
  if (it.t == 'grid') L.push('Mỗi dòng chọn một cột.\nCác dòng:\n' + it.r.map(x => '- ' + x).join('\n') + '\nCác cột: ' + it.c.join(' | '));
  if (k) {
    if (it.t == 'grid' && k.rows) L.push('Đáp án đúng theo giáo viên:\n' + k.rows.filter(w => w.c).map(w => '- ' + w.t + ' → ' + w.c).join('\n'));
    else if (Array.isArray(k)) L.push('Đáp án đúng theo giáo viên: ' + k.join(' ; '));
    else if (typeof k == 'string') L.push('Đáp án đúng theo giáo viên: ' + k);
  }
  const parts = [{ text: L.join('\n\n') }], im = d => { const m = /^data:([^;]+);base64,(.+)$/.exec(d || ''); return m ? { inline_data: { mime_type: m[1], data: m[2] } } : null };
  const q = im(it.img); if (q) { parts.push({ text: 'Hình minh họa của câu hỏi:' }); parts.push(q); }
  (it.oi || []).slice(0, 6).forEach((d, j) => { const x = im(d); if (x) { parts.push({ text: 'Hình của đáp án "' + (it.o[j] || '') + '":' }); parts.push(x); } });
  return parts;
}

// Gọi Gemini, trả chuỗi văn bản. Thử lần lượt: [suy nghĩ thấp + schema] -> [không suy nghĩ + schema] -> [không suy nghĩ, không schema] (khi gặp lỗi 400 do mô hình không hỗ trợ)
function aiGemini(parts) {
  const P = PropertiesService.getScriptProperties(), key = P.getProperty('GEMINI_KEY');
  if (!key) throw new Error('nokey');
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + (P.getProperty('GEMINI_MODEL') || AI_MODEL) + ':generateContent', lv = P.getProperty('GEMINI_THINK') || 'minimal';
  const send = (think, schema) => UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true,
    payload: JSON.stringify({ systemInstruction: { parts: [{ text: AI_SYS }] }, contents: [{ role: 'user', parts: parts }],
      generationConfig: Object.assign({ temperature: 0.3, maxOutputTokens: 8192 }, schema ? { responseMimeType: 'application/json', responseSchema: AI_SCHEMA } : {}, think ? { thinkingConfig: { thinkingLevel: think === true ? lv : think } } : {}) })
  });
  const tries = lv != 'off' ? [[true, true], [lv == 'low' ? 'medium' : 'low', true], [false, true], [false, false]] : [[false, true], [false, false]];
  let r;
  for (let i = 0; i < tries.length; i++) {
    r = send(tries[i][0], tries[i][1]);
    if (r.getResponseCode() != 400) break;
    Logger.log('Gemini 400 (think=' + tries[i][0] + ', schema=' + tries[i][1] + '), thử cách khác: ' + r.getContentText().slice(0, 300));
  }
  const code = r.getResponseCode();
  if (code == 429 || code == 503) { Logger.log('Gemini ' + code + (code == 429 ? ' (hết hạn mức): ' : ' (quá tải, sẽ thử lại): ') + r.getContentText().slice(0, 600)); throw new Error('busy'); }
  if (code != 200) { Logger.log('Gemini ' + code + ': ' + r.getContentText().slice(0, 300)); throw new Error('fail'); }
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  const text = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').trim();
  if (!text) { Logger.log('Gemini không có chữ trả về: ' + r.getContentText().slice(0, 500)); throw new Error('fail'); }
  return text;
}

// Chuỗi Gemini trả -> { s: tóm tắt, d: chi tiết, a: đáp án }. Không đọc được JSON thì coi cả chuỗi là phần chi tiết
function aiParse(text) {
  const t = String(text).replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const o = JSON.parse(t), f = v => (Array.isArray(v) ? v.join('\n') : String(v == null ? '' : v)).trim().slice(0, 1500);
    if (o && (o.chitiet || o.tomtat || o.dapan)) return { s: f(o.tomtat), d: f(o.chitiet), a: f(o.dapan) };
  } catch (e) {}
  return { s: '', d: t.slice(0, 1500), a: '' };
}

// Học sinh bấm nút AI: chỉ đọc lời giải đã tạo sẵn. Trả { s, d, a } | { err } | { off: 1 }
function aiAsk(id, qid) {
  if (!aiOn()) return { off: 1 };
  id = String(id); qid = String(qid);
  const t = topicInfo(id), ver = aiVer(t), c = CacheService.getScriptCache(), ck = 'ai2' + t.id + '_' + qid + '|' + ver;
  const h = c.get(ck); if (h) { try { return JSON.parse(h); } catch (e) {} }
  let d = null; try { d = fbGetDoc('ai/' + t.id + '_' + qid); } catch (e) { return { err: 'Chưa kết nối được. Em thử lại sau nhé.' }; }
  if (!d || d.ver !== ver || !d.d) return { err: 'Câu này thầy cô chưa chuẩn bị lời giải AI.' };
  const o = { s: d.s || '', d: d.d, a: d.a || '' };
  try { c.put(ck, JSON.stringify(o), 21600); } catch (e) {}
  return o;
}

// ----- Trang chuẩn bị của giáo viên (?ai=<AI_SECRET>) -----
function aiPrepList(secret) { if (!aiSecretOk(secret)) throw new Error('Không có quyền'); return getTests(); }
function aiEligible(id) { const hot = hotspots(id); return quizRaw(id).items.filter(it => !hotFor(hot, it.id, it.q).length); }
function aiPrepStatus(secret, id) {
  if (!aiSecretOk(secret)) throw new Error('Không có quyền');
  id = String(id); const t = topicInfo(id), ver = aiVer(t), el = aiEligible(id), have = {};
  fbQuery('ai', fbPrefix('ai', t.id + '_')).forEach(d => { if (d.ver === ver && d.d) have[d.__id] = 1; });
  return { total: el.length, have: el.filter(it => have[t.id + '_' + it.id]).length, skip: quizRaw(id).items.length - el.length };
}
// Tạo trong ~8 giây (1-3 câu) rồi trả về để trang cập nhật tiến trình; trang gọi lặp lại đến khi left = 0. redo = tạo lại cả câu đã có; done = các câu đã tạo lại trong lượt này
function aiPrepStep(secret, id, redo, done) {
  if (!aiSecretOk(secret)) throw new Error('Không có quyền');
  id = String(id); done = done || [];
  const t = topicInfo(id), ver = aiVer(t), el = aiEligible(id), have = {}, keys = keyOf(id), c = CacheService.getScriptCache(), t0 = Date.now();
  fbQuery('ai', fbPrefix('ai', t.id + '_')).forEach(d => { if (d.ver === ver && d.d) have[d.__id] = 1; });
  const todo = el.filter(it => redo ? done.indexOf(it.id) < 0 : !have[t.id + '_' + it.id]);
  const out = { total: el.length, made: 0, wait: 0, bad: 0, ids: [], left: todo.length, err: '' };
  for (let i = 0; i < todo.length && (i == 0 || Date.now() - t0 < 8000); i++) {
    const it = todo[i];
    try {
      const r = aiParse(aiGemini(aiParts(it, keys[it.id])));
      fbCommit([fbW.set('ai/' + t.id + '_' + it.id, { ver: ver, s: r.s, d: r.d, a: r.a, at: Date.now() })]);
      try { c.remove('ai2' + t.id + '_' + it.id + '|' + ver); } catch (e) {}
      out.made++; out.ids.push(it.id); out.left--;
    } catch (e) {
      if (e.message == 'busy') { out.wait = 30; out.err = 'Gemini báo hết hạn mức, đợi rồi tự thử lại.'; break; }
      out.bad++; out.err = e.message == 'nokey' ? 'Chưa cài GEMINI_KEY.' : 'Gemini lỗi ở một câu (xem Executions).'; if (e.message == 'nokey') break;
    }
    Utilities.sleep(3000);   // giãn cách để không vượt số lượt/phút của gói miễn phí
  }
  return out;
}

// Nhớ tạm (5 phút) các bài học sinh vừa nộp mà trigger chưa kịp chép sang Data
function pendAdd(lop, name, o) {
  const c = CacheService.getScriptCache(), k = 'pd|' + lop + '|' + name;
  let a = [];
  try { a = JSON.parse(c.get(k) || '[]'); } catch (e) {}
  a.push(o);
  try { c.put(k, JSON.stringify(a.slice(-20)), 300); } catch (e) {}
}

// ===== Nhiệm vụ bài học + lịch sử hôm nay =====
const tzOf = () => TZ;
const todayStr = () => Utilities.formatDate(new Date(), tzOf(), 'yyyy-MM-dd');

// Các dòng giao bài của một lớp trong một ngày: đọc 1 tài liệu asg/{ngày}_{lớp} trên Firebase (trang giáo viên ghi).
// doc (nếu đã đọc sẵn, vd trong getBoot) = tài liệu đó, {} hoặc null khi chưa giao. Không có doc thì đọc và nhớ tạm 20 giây (cả lớp vào cùng lúc chỉ tốn 1 lượt đọc)
function asgToday(lop, day, doc) {
  if (doc === undefined) doc = cached('asg|' + day + '|' + lop, 20, () => fbGetDoc('asg/' + day + '_' + lop) || {});
  const out = [];
  ((doc && doc.tasks) || []).forEach(tk => (tk.items || []).forEach(x => out.push({ day: day, lop: lop, no: +tk.no, id: String(x.id || '').trim(), times: +x.times, thr: +x.thr })));
  return out;
}

// Nhiệm vụ MỚI NHẤT của lớp trong ngày. rows (nếu có) = các lần làm hôm nay của học sinh -> tính số lần đạt (ok), tối đa = số lần yêu cầu
// Tên chủ đề/test lấy từ tab Topic theo Mã (đổi tên trong Topic thì nhiệm vụ đổi theo)
function taskOf(lop, day, rows, doc) {
  const a = asgToday(lop, day, doc);   // doc = tài liệu asg đã đọc sẵn (tùy chọn)
  if (!a.length) return null;
  const no = a.reduce((m, r) => Math.max(m, r.no), 0), tests = getTests(), items = [];
  a.filter(r => r.no === no).forEach(r => {
    const t = tests.find(x => x.id === r.id);
    if (!t) return;
    const ok = rows ? rows.filter(x => (x.id ? x.id === t.id : (x.cd === t.chude && x.t === t.test)) && x.no === no && x.got !== '' && +x.got >= r.thr).length : 0;
    items.push({ id: t.id, cd: t.chude, t: t.test, times: r.times, thr: r.thr, ok: Math.min(ok, r.times) });
  });
  return items.length ? { no, items } : null;
}

// Các lần làm HÔM NAY của một học sinh: đọc 1 tài liệu trên Firebase (sd/ngày_lớp_mã-tên), không phải dò Sheet.
// Cộng thêm các bài vừa nộp mà trigger chưa kịp ghi lên Firebase (nhớ tạm 5 phút trong pendAdd)
function todayRows(name, lop, tz, day, doc) {
  if (!name || !lop) return [];
  const out = [];
  try {
    const d = doc !== undefined ? doc : fbGetDoc('sd/' + fbSdId(day, lop, name));   // doc: tài liệu đã đọc sẵn trong getBoot
    ((d && d.rows) || []).forEach(r => out.push({ d: new Date(r.ms), cd: String(r.cd), t: String(r.t), got: r.got === null || r.got === undefined ? '' : r.got, kq: String(r.kq || ''), no: +r.no || 0, id: String(r.id || '').trim() }));
  } catch (e) { Logger.log('Đọc Firebase lỗi: ' + e.message); }
  let pd = [];
  try { pd = JSON.parse(CacheService.getScriptCache().get('pd|' + lop + '|' + name) || '[]'); } catch (e) {}
  pd.forEach(p => {
    if (Utilities.formatDate(new Date(p.d), tz, 'yyyy-MM-dd') !== day) return;
    if (out.some(r => r.id === p.id && Math.abs(r.d.getTime() - p.d) <= 8000)) return;   // Data đã có dòng này
    out.push({ d: new Date(p.d), cd: p.cd, t: p.t, got: p.got, kq: p.kq, no: p.no, id: p.id });
  });
  return out.sort((x, y) => x.d - y.d);
}

// Giờ học sinh đã báo hoàn thành nhiệm vụ `no` hôm nay ('' nếu chưa báo). doc = tài liệu rep/{ngày}_{lớp} (đọc sẵn trong getBoot)
const repKey = (no, name) => 'n' + no + '_' + fbHash(name);
function repTime(name, lop, day, no, doc) {
  if (doc === undefined) doc = fbGetDoc('rep/' + day + '_' + lop);
  const x = doc && doc[repKey(no, name)];
  return x && x.h ? String(x.h) : '';
}

// MỘT lần gọi sau khi đăng nhập: nhiệm vụ hôm nay + tiến độ + lịch sử hôm nay (gộp theo chủ đề + test).
// Ba tài liệu (lịch sử của em, nhiệm vụ của lớp, báo hoàn thành của lớp) được đọc cùng lúc trong MỘT lần gọi Firebase
function getBoot(name, lop) {
  name = normName(String(name || '').slice(0, 80));
  lop = String(lop || '').trim().slice(0, 10);
  const tz = tzOf(), day = todayStr(), by = {}, order = [];
  const pV = 'rv/' + fbSdId(day, lop, name), pS = 'sd/' + fbSdId(day, lop, name), pA = 'asg/' + day + '_' + lop, pR = 'rep/' + day + '_' + lop;
  let docs = {};
  if (name && lop) { try { docs = fbBatchGet([pS, pA, pR, pV]); } catch (e) { Logger.log('Đọc Firebase lỗi: ' + e.message); } }   // lỗi thì từng hàm bên dưới tự đọc lại
  const rows = todayRows(name, lop, tz, day, docs[pS]);
  rows.forEach(r => {
    const k = r.cd + '|' + r.t;
    if (!by[k]) { by[k] = { chude: r.cd, test: r.t, list: [], last: 0 }; order.push(k); }
    const ms = r.d.getTime(), rv = !!(r.id && docs[pV] && (docs[pV].rows || []).some(x => x.id === r.id && Math.abs(+x.ms - ms) <= 5000));
    by[k].list.push(rv ? { h: Utilities.formatDate(r.d, tz, 'HH:mm'), got: r.got, kq: r.kq, ms: ms, id: r.id, rv: 1 } : { h: Utilities.formatDate(r.d, tz, 'HH:mm'), got: r.got, kq: r.kq });
    by[k].last = Math.max(by[k].last, r.d.getTime());
  });
  // nhóm có lần làm gần nhất đứng trên; trong mỗi nhóm các lần xếp theo thứ tự thời gian
  const hist = order.map(k => by[k]).sort((a, b) => b.last - a.last).map(g => ({ chude: g.chude, test: g.test, list: g.list }));
  const task = /^[345]\.(?:[1-9]|1[0-2])$/.test(lop) ? taskOf(lop, day, rows, docs[pA]) : null;
  return { day, task, rep: task ? repTime(name, lop, day, task.no, docs[pR]) : '', hist, ai: aiOn(), ex: examCfg() };
}

// Học sinh bấm "Báo giáo viên đã hoàn thành": kiểm tra lại ở máy chủ rồi ghi vào Firebase rep/{ngày}_{lớp} (mỗi nhiệm vụ chỉ báo một lần)
function report(name, lop, no, may) {
  name = normName(String(name || '').slice(0, 80));
  lop = String(lop || '').trim().slice(0, 10);
  no = parseInt(no, 10) || 0;
  may = String(may || '').replace(/[^\d]/g, '').slice(0, 3);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const b = getBoot(name, lop);
    if (!b.task || b.task.no !== no) return { err: 'Nhiệm vụ đã thay đổi. Hãy bấm Tải lại rồi thử lại.' };
    if (!b.task.items.every(x => x.ok >= x.times)) return { err: 'Em chưa hoàn thành hết nhiệm vụ.' };
    if (b.rep) return { h: b.rep };
    const now = new Date(), h = Utilities.formatDate(now, tzOf(), 'HH:mm');
    fbCommit([fbW.patch('rep/' + b.day + '_' + lop, { day: b.day, lop: lop, [repKey(no, name)]: { name: name, no: no, may: may, ms: now.getTime(), h: h } })]);
    return { h: h };
  } finally { lock.releaseLock(); }
}


// ===== Bảng tính kết quả theo khối + trigger chép bài nộp sang tab Data =====
// Mỗi khối (3/4/5) có MỘT bảng tính nhận kết quả; mỗi test một tab, tên tab = Mã test (vd TP4CD01T01).
// Khi Form ghi dòng mới, trigger onResp chép sang Firebase (sub/ và sd/). Id các bảng tính nằm ở Firebase meta/config (RES_3, RES_4, RES_5).
const INFO_FIELDS = [['Họ và tên', /^\s*họ/i], ['Lớp', /lớp\s*$/i], ['Nhiệm vụ', /nhiệm/i], ['Số máy', /máy/i]];   // 'Chọn lớp' chứa chữ 'họ' nên Họ và tên phải khớp ở ĐẦU tiêu đề

// Cấu hình nhỏ (id 3 bảng tính kết quả RES_3, RES_4, RES_5): Firebase meta/config
function cfgGet(key) {
  const d = cached('cfg', 600, () => fbGetDoc('meta/config') || {});
  return String(d[key] || '').trim();
}

function cfgSet(key, val) {
  const o = {}; o[key] = String(val);
  fbCommit([fbW.patch('meta/config', o)]);
  CacheService.getScriptCache().remove('cfg');
}

// Thêm 4 câu trả lời ngắn (Họ và tên, Lớp, Nhiệm vụ, Số máy) vào ĐẦU Form nếu chưa có. Trả về số câu đã thêm
function prepareForm(f) {
  let pos = 0, added = 0;
  INFO_FIELDS.forEach(x => {
    const has = f.getItems().some(i => INFO.test(i.getTitle()) && x[1].test(i.getTitle()));
    if (!has) { const it = f.addTextItem().setTitle(x[0]).setRequired(false); f.moveItem(it.getIndex(), pos); added++; }
    pos++;
  });
  return added;
}

// CHẠY (có thể nhiều lần, mỗi lần làm tới khoảng 4,5 phút rồi dừng; chạy lại để làm tiếp): chuẩn bị Form, tạo 3 bảng tính kết quả,
// nối từng Form vào bảng tính của khối, đặt tên tab theo Mã, gắn trigger.
function setupResults() {
  const t0 = Date.now(), tests = getTestsRaw(), log = [];
  ScriptApp.getProjectTriggers().filter(x => x.getHandlerFunction() === 'probeOnSubmit').forEach(x => ScriptApp.deleteTrigger(x));   // dọn trigger thử cũ
  const books = {};
  ['3', '4', '5'].forEach(k => {
    let id = cfgGet('RES_' + k), b = null;
    if (id) { try { b = SpreadsheetApp.openById(id); } catch (e) { b = null; } }
    if (!b) { b = SpreadsheetApp.create('IC3 Kết quả K' + k); cfgSet('RES_' + k, b.getId()); log.push('Đã tạo bảng tính K' + k + ': ' + b.getUrl()); }
    books[k] = b;
  });
  let left = 0;
  for (const t of tests) {
    const b = books[t.khoi];
    if (!b) continue;
    if (Date.now() - t0 > 270000) { left++; continue; }
    const f = FormApp.openById(t.fid);
    let linked = null;
    try { linked = f.getDestinationId(); } catch (e) {}
    const done = linked === b.getId() && b.getSheetByName(t.id);
    if (done) continue;
    prepareForm(f);
    if (linked !== b.getId()) f.setDestination(FormApp.DestinationType.SPREADSHEET, b.getId());
    SpreadsheetApp.flush();
    const sh = b.getSheets().find(x => { try { return (x.getFormUrl() || '').indexOf(t.fid) >= 0; } catch (e) { return false; } });
    if (!sh) { log.push('Không tìm thấy tab của ' + t.id + ' (Form ' + t.fid + ')'); continue; }
    if (sh.getName() !== t.id) sh.setName(t.id);
    log.push('OK ' + t.id);
  }
  if (!left) {
    ['3', '4', '5'].forEach(k => {
      const b = books[k], sheets = b.getSheets();
      const keep = sheets.filter(x => { try { return !!x.getFormUrl(); } catch (e) { return false; } });
      if (keep.length) sheets.forEach(x => { if (keep.indexOf(x) < 0 && x.getLastRow() <= 1 && b.getSheets().length > 1) { try { b.deleteSheet(x); } catch (e) {} } });
      const mine = ScriptApp.getProjectTriggers().filter(x => x.getHandlerFunction() === 'onResp' && x.getTriggerSourceId() === b.getId());
      if (!mine.length) ScriptApp.newTrigger('onResp').forSpreadsheet(b).onFormSubmit().create();
    });
    log.push('Đã gắn trigger cho 3 bảng tính.');
  } else log.push('CÒN ' + left + ' Form chưa xử lý: hãy chạy lại setupResults().');
  Logger.log(log.join('\n'));
}

// Trigger "khi có bài nộp mới" của bảng tính kết quả
function onResp(e) { ingest(e.range.getSheet(), e.range.getRow()); }

// Xử lý MỘT dòng bài nộp: ghi lên Firebase (nơi lưu chính, ghi lại nhiều lần vẫn không bị trùng) rồi chép sang tab Data
// (tạm giữ cho trang giáo viên đến khi chuyển trang giáo viên sang Firebase; chống chép trùng bằng cột Mã bài nộp). Đây là nơi DUY NHẤT ghi dữ liệu bài nộp
function ingest(sh, row) {
  const tz = tzOf(), tests = getTests(), name0 = String(sh.getName()).trim();
  let url = '';
  try { url = sh.getFormUrl() || ''; } catch (e) {}
  const t = tests.find(x => x.id === name0) || tests.find(x => url && url.indexOf(x.fid) >= 0);
  if (!t) return;   // tab không thuộc bài nào trong Topic
  const lc = sh.getLastColumn();
  const head = sh.getRange(1, 1, 1, lc).getValues()[0].map(x => String(x).trim());
  const col = re => head.findIndex(x => re.test(x));
  const cS = col(/^(total )?(score|điểm( số)?)$/i), cN = col(/^họ và tên$/i), cL = col(/^(chọn )?lớp$/i), cT = col(/^nhiệm vụ$/i), cM = col(/^số máy$/i);
  let v = sh.getRange(row, 1, 1, lc).getValues()[0];
  for (let i = 0; i < 20 && cS >= 0 && String(v[cS]).trim() === ''; i++) { Utilities.sleep(1000); v = sh.getRange(row, 1, 1, lc).getValues()[0]; }   // điểm có thể về chậm
  const ts = v[0];
  const name = cN >= 0 ? normName(v[cN]) : '';
  if (!(ts instanceof Date) || !name) return;
  const lop = cL >= 0 ? String(v[cL]).replace(/^lớp\s*/i, '').trim() : '';
  const no = cT >= 0 ? (parseInt(v[cT], 10) || 0) : 0, may = cM >= 0 ? String(v[cM]).trim() : '';
  const m = cS >= 0 ? String(v[cS]).trim().match(/^([\d.,]+)/) : null, got = m ? parseFloat(m[1].replace(',', '.')) : '';
  const day = Utilities.formatDate(ts, tz, 'yyyy-MM-dd'), a = no ? asgToday(lop, day).find(r => r.id === t.id && r.no === no) : null;
  const thr = a ? a.thr : '', kq = got === '' || thr === '' ? '' : got >= thr ? 'Đạt' : 'Chưa đạt';
  fbSaveSubmission({ t, ts, name, lop, day, got, thr, kq, may, no });   // ghi cùng một bài nhiều lần vẫn chỉ có một bản (cùng mã tài liệu); lỗi Firebase hiện trong Executions
}

// ===== Dữ liệu trên Firebase (hàm dùng chung nằm trong Fb.gs) =====
// Cấu trúc:  sub/{Mã test}_{thời điểm}  = từng bài nộp (lưu trữ, thống kê)
//            sd/{ngày}_{lớp}_{mã tên}   = các lần làm trong NGÀY của một học sinh (mảng rows) -> trang học sinh chỉ cần đọc 1 tài liệu
//            asg/{ngày}_{lớp}           = nhiệm vụ giáo viên giao cho lớp trong ngày (trang giáo viên ghi)
//            agg/{ngày}_{lớp}           = số liệu cho Dashboard: e = { mã bài nộp: {n: họ tên, k: Đạt/Chưa đạt, t: chủ đề - test} } (mỗi lớp mỗi ngày một tài liệu)
//            rep/{ngày}_{lớp}           = các lần học sinh báo hoàn thành (khóa n{số nhiệm vụ}_{mã tên})
const fbSdId = (day, lop, name) => day + '_' + lop + '_' + fbHash(name);

// Ghi 1 bài nộp (một lần gọi, hai thao tác cùng lúc): tài liệu bài nộp + thêm 1 dòng vào mảng rows của "học sinh trong ngày".
// Ghi lại cùng một bài nhiều lần vẫn chỉ có một bản (cùng mã tài liệu, mảng chỉ thêm phần tử chưa có)
function fbSaveSubmission(o) {
  const id = o.t.id + '_' + o.ts.getTime(), nz = x => x === '' || x === undefined ? null : x;
  const row = { k: id, ms: o.ts.getTime(), cd: o.t.chude, t: o.t.test, id: o.t.id, got: nz(o.got), kq: o.kq, no: o.no };
  fbCommit([
    fbW.set('sub/' + id, { ts: o.ts, name: o.name, lop: o.lop, day: o.day, khoi: o.t.khoi, cd: o.t.chude, t: o.t.test, id: o.t.id, got: nz(o.got), thr: nz(o.thr), kq: o.kq, may: o.may, no: o.no }),
    fbW.append('sd/' + fbSdId(o.day, o.lop, o.name), 'rows', [row], { day: o.day, lop: o.lop, name: o.name }),
    // Số liệu cho Dashboard: mỗi bài nộp là MỘT khóa trong agg/{ngày}_{lớp}.e (ghi lại cùng bài vẫn chỉ một khóa), nên không đếm trùng
    fbW.patch('agg/' + o.day + '_' + o.lop, { day: o.day, lop: o.lop, e: { [id]: { n: o.name, k: o.kq || '', t: o.t.chude + ' - ' + o.t.test } } }, ['day', 'lop', 'e.' + id])
  ]);
}