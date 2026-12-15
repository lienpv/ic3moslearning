// ===== Quiz.gs - DÙNG CHUNG cho trang học sinh và trang giáo viên (dán GIỐNG HỆT vào cả hai dự án, cùng với Fb.gs) =====
// Đọc Google Form -> danh sách câu hỏi + hình; lưu/đọc bản câu hỏi bền trên Firebase (qz/{Mã}, qimg/{Mã}_{n}).
// Trang học sinh dùng khi học sinh mở test (nếu chưa có bản lưu); trang giáo viên dùng cho nút "Cache lại test".

// Ảnh dạng 'Image item' trong Form: 'before' = ảnh nằm TRƯỚC câu hỏi nó minh họa, 'after' = nằm SAU câu hỏi
const IMG_POSITION = 'before';
const INFO = /^\s*(họ và tên|chọn lớp|lớp|nhiệm vụ|số máy|email address|email)\s*$/i; // câu thông tin, web tự điền (4 câu: Họ và tên, Lớp, Nhiệm vụ, Số máy)

// Số phiên bản câu hỏi của MỘT test = số chung 'quiz' + số riêng của test đó (meta/ver, trường q_{Mã}).
// Giáo viên bấm "Cache lại test" thì chỉ số riêng của test đó đổi; sửa thang điểm / vùng bấm thì số chung đổi (mọi test).
const quizVerOf = (v, id) => String((v && v.quiz) || 0) + '.' + String((v && v['q_' + id]) || 0);

// Đọc Form dựng bản câu hỏi hoàn chỉnh (chữ + hình). fresh = true: không dùng hình đã nhớ tạm, đọc lại hình từ Form
function quizBuild(fid, fresh) {
  const f = FormApp.openById(fid), items = parse(f);
  addImages(f, items, fresh);
  return { title: f.getTitle(), items };
}

// Chuyển Form thành danh sách câu hỏi (không gửi đáp án xuống trình duyệt)
function parse(f) {
  const T = FormApp.ItemType, out = []; let pend = null;
  f.getItems().forEach(it => {
    const t = it.getType();
    if (t == T.IMAGE) {
      let img = null;
      try { const b = it.asImageItem().getImage(); img = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); } catch (e) {}
      if (img) { if (IMG_POSITION == 'after' && out.length) out[out.length - 1].img = img; else pend = img; }
      return;
    }
    if (INFO.test(it.getTitle())) return;
    const o = { id: String(it.getId()), q: it.getTitle() };
    if (t == T.MULTIPLE_CHOICE) { o.t = 'mc'; o.o = it.asMultipleChoiceItem().getChoices().map(c => c.getValue()); }
    else if (t == T.LIST) { o.t = 'mc'; o.o = it.asListItem().getChoices().map(c => c.getValue()); }
    else if (t == T.CHECKBOX) { o.t = 'cb'; o.o = it.asCheckboxItem().getChoices().map(c => c.getValue()); }
    else if (t == T.GRID) { const g = it.asGridItem(); o.t = 'grid'; o.r = g.getRows(); o.c = g.getColumns(); }
    else return;
    if (pend) { o.img = pend; pend = null; }
    out.push(o);
  });
  return out;
}

// ----- Ảnh nằm TRONG câu hỏi / TRONG đáp án: FormApp không đọc được, phải lấy qua Google Forms API -----
function formApi(f) {
  try {
    const r = UrlFetchApp.fetch('https://forms.googleapis.com/v1/forms/' + f.getId(),
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    return r.getResponseCode() == 200 ? JSON.parse(r.getContentText()) : null;
  } catch (e) { return null; }
}

function imgData(uri) {
  for (const h of [{}, { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }]) {
    try {
      const r = UrlFetchApp.fetch(uri, { headers: h, muteHttpExceptions: true });
      if (r.getResponseCode() == 200) {
        const b = r.getBlob();
        return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
      }
    } catch (e) {}
  }
  return null;
}

function addImages(f, items, fresh) {
  const api = formApi(f);
  if (!api || !api.items) return;           // chưa bật Forms API: bỏ qua, bài vẫn chạy bình thường
  const map = {}, c = CacheService.getScriptCache(), fid = f.getId().slice(-8);
  api.items.forEach(x => map[parseInt(x.itemId, 16)] = x);
  const get = (uri, key) => {
    const h = fresh ? null : c.get(key); if (h) return h;
    const d = imgData(uri); if (d) { try { c.put(key, d, 21600); } catch (e) {} }
    return d;
  };
  items.forEach(o => {
    const x = map[+o.id], qi = x && x.questionItem;
    if (!qi) return;
    if (qi.image && qi.image.contentUri) o.img = get(qi.image.contentUri, 'm' + fid + o.id) || o.img;
    const ops = qi.question && qi.question.choiceQuestion && qi.question.choiceQuestion.options;
    if (ops && o.o && ops.length == o.o.length && ops.some(p => p.image))
      o.oi = ops.map((p, j) => p.image && p.image.contentUri ? get(p.image.contentUri, 'o' + fid + o.id + '_' + j) : null);
  });
}

// Hình (dạng data:...) tách riêng khỏi câu hỏi, mỗi hình một tài liệu qimg/{Mã}_{n} (Firestore giới hạn ~1MB mỗi tài liệu)
const isImg = x => typeof x === 'string' && x.indexOf('data:') === 0;
function quizSave(id, fid, ver, r) {
  const imgs = [], put = v => { if (!isImg(v)) return v; if (v.length > 900000) return null; imgs.push(v); return '@' + (imgs.length - 1); };
  const items = r.items.map(o => { const c = Object.assign({}, o); if (c.img) c.img = put(c.img); if (Array.isArray(c.oi)) c.oi = c.oi.map(put); return c; });
  const w = [fbW.set('qz/' + id, { fid: fid, ver: ver, title: r.title, items: items, n: imgs.length })];
  imgs.forEach((d, i) => w.push(fbW.set('qimg/' + id + '_' + i, { d: d })));
  for (let i = 0; i < w.length; i += 20) fbCommit(w.slice(i, i + 20));
}
function quizLoad(id, fid, ver) {
  const d = fbGetDoc('qz/' + id);
  if (!d || d.fid !== fid || d.ver !== ver) return null;
  let m = {};
  if (d.n) { const paths = []; for (let i = 0; i < d.n; i++) paths.push('qimg/' + id + '_' + i); m = fbBatchGet(paths); }
  const get = v => { if (typeof v !== 'string' || v.charAt(0) !== '@') return v; const x = m['qimg/' + id + '_' + v.slice(1)]; return x ? x.d : null; };
  return { title: d.title, items: (d.items || []).map(o => { const c = Object.assign({}, o); if (c.img) c.img = get(c.img); if (Array.isArray(c.oi)) c.oi = c.oi.map(get); return c; }) };
}