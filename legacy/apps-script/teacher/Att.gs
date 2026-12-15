// ===== Điểm danh (chỉ dự án TRANG GIÁO VIÊN) =====
// Firebase:
//   cls/{lớp}.per  = [{ n: họ tên, s: 'a' | 'i' | 'w', p: [{ f: 'yyyy-mm-dd' hoặc '', o: 'yyyy-mm-dd' hoặc '' }] }]
//        Các giai đoạn học của từng em. f = ngày bắt đầu học ('' = học từ đầu), o = ngày bắt đầu NGHỈ ('' = đang học).
//        Em chưa có dòng nào trong per = học từ đầu, chưa nghỉ. s = nguồn: a = tự ghi khi thêm học sinh, i = nhập từ file cũ, w = giáo viên thao tác tay (Nghỉ học / Học lại).
//   cls/{lớp}.khoa = true | false   khóa danh sách đăng nhập của học sinh khi chưa điểm danh (không có trường = true)
//   att/{lớp}_{ngày}_{n} = { day, lop, n, tiet, so, bu, vang: [họ tên], bo: [họ tên], t, src }
//        Mã đặt LỚP lên đầu: một truy vấn tiền tố "4.6_" lấy mọi buổi của lớp 4.6 (đã sắp theo ngày), "4.6_2026-10-19_" lấy các buổi của một ngày.
//        n = thứ tự buổi điểm danh trong ngày (1, 2, ...); tiet = 'S1'..'S5' | 'C1'..'C3' | '' (không rõ); so = số tiết (1 hoặc 2);
//        bu = '' (buổi chính) hoặc 'yyyy-mm-dd' (buổi HỌC BÙ cho ngày đó: danh sách học sinh của buổi tính theo ngày được bù, không phải ngày học);
//        vang = em vắng (em thuộc buổi mà không có trong vang = có mặt); bo = em chưa có dữ liệu (chỉ do nhập từ file cũ); src = 'web' | 'import'.
// Một em được tính vào buổi điểm danh khi ngày tham chiếu D (= bu nếu là buổi bù, ngược lại = ngày học) nằm trong một giai đoạn học: f <= D và (o rỗng hoặc D < o). "Nghỉ học 30/09" = o là 30/09.

const ATT_TIET = /^(S[1-5]|C[1-3])$/;

// ----- Giai đoạn học (hàm thuần, dễ kiểm thử) -----
function perMap(doc) {
  const m = {};
  ((doc && doc.per) || []).forEach(e => {
    if (!e || !e.n) return;
    m[String(e.n)] = { n: String(e.n), s: e.s || 'a', p: (e.p || []).map(x => ({ f: String(x.f || ''), o: String(x.o || '') })), g: String(e.g || '') };   // g = ghi chú của học sinh (xem Code.gs)
  });
  return m;
}
const perArr = m => Object.keys(m).map(k => Object.assign({ n: m[k].n, s: m[k].s, p: m[k].p }, m[k].g ? { g: m[k].g } : {}));
const gOf = (m, n) => (m[n] && m[n].g) || '';

// Sắp xếp, bỏ giai đoạn rỗng, gộp giai đoạn chồng hoặc liền nhau
function perNorm(p) {
  const orig = p.map(x => ({ f: x.f || '', o: x.o || '' }));
  const s = orig.filter(x => !x.o || x.o > x.f).sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : 0), out = [];
  s.forEach(x => {
    const last = out[out.length - 1];
    if (!last) { out.push({ f: x.f, o: x.o }); return; }
    if (!last.o) return;                       // giai đoạn trước đang mở: bao trùm giai đoạn này
    if (last.o >= x.f) last.o = !x.o ? '' : (x.o > last.o ? x.o : last.o);   // chồng hoặc liền nhau: gộp
    else out.push({ f: x.f, o: x.o });
  });
  if (!out.length && orig.length) out.push(orig[0]);   // nghỉ ngay ngày bắt đầu: giữ một giai đoạn rỗng (không học ngày nào)
  return out;
}

function perActive(entry, day) {
  if (!entry || !entry.p || !entry.p.length) return true;
  return entry.p.some(x => x.f <= day && (!x.o || day < x.o));
}

// Trạng thái của một em vào ngày day: on (đang học) | off (đã nghỉ, since = ngày bắt đầu nghỉ) | pre (chưa vào học, since = ngày bắt đầu học)
function attState(entry, day) {
  if (perActive(entry, day)) return { st: 'on', since: '' };
  const ended = entry.p.filter(x => x.o && x.o <= day);
  if (ended.length) return { st: 'off', since: ended.map(x => x.o).sort().pop() };
  return { st: 'pre', since: entry.p.map(x => x.f).sort()[0] };
}

// Cho nghỉ học từ ngày day (em phải đang học vào ngày đó). Trả về danh sách giai đoạn mới
function perOff(entry, day) {
  const p = entry ? entry.p.map(x => ({ f: x.f, o: x.o })) : [{ f: '', o: '' }];
  const i = p.findIndex(x => x.f <= day && (!x.o || day < x.o));
  if (i < 0) throw new Error('Em không đang học vào ngày này');
  p[i].o = day;
  return perNorm(p);
}

// Học lại từ ngày day (em không được đang học vào ngày đó)
function perOn(entry, day) {
  if (!entry || perActive(entry, day)) throw new Error('Em đang học vào ngày này, không cần Học lại');
  const p = entry.p.map(x => ({ f: x.f, o: x.o })), nw = { f: day, o: '' };
  const later = p.filter(x => x.f > day).map(x => x.f).sort()[0];
  if (later) nw.o = later;                     // đã có giai đoạn bắt đầu sau ngày này: giai đoạn mới kết thúc ở đó
  p.push(nw);
  return perNorm(p);
}

// ----- Ghi / đọc điểm danh -----
function attCheck(day, lop) {
  if (!DAY_OK.test(String(day))) throw new Error('Ngày không hợp lệ');
  if (!LOP_RE.test(String(lop))) throw new Error('Lớp không hợp lệ');
}
const attId = (day, lop, n) => lop + '_' + day + '_' + n;

// Thứ tự giờ học của tiết: S1..S5 = 1..5, C1..C3 = 11..13 (buổi chiều sau buổi sáng); tiết trống = chưa rõ (xếp sau cùng)
const attRank = t => /^S[1-5]$/.test(t) ? +t[1] : /^C[1-3]$/.test(t) ? 10 + +t[1] : 99;
const attCmp = (a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : (attRank(a.tiet) - attRank(b.tiet)) || (a.n - b.n);
// Hai buổi (cùng lớp, cùng ngày) có tiết giao nhau? Chỉ xét khi cả hai đều có tiết
const attOverlap = (t1, s1, t2, s2) => {
  const a = attRank(t1), b = attRank(t2);
  return a < 99 && b < 99 && a <= b + (+s2 || 1) - 1 && b <= a + (+s1 || 1) - 1;
};

function attSessions(day, lop) {
  return fbQuery('att', fbPrefix('att', lop + '_' + day + '_')).filter(x => x.day === day && x.lop === lop);
}
// Mọi buổi của một lớp: MỘT truy vấn tiền tố theo mã, sắp theo ngày rồi theo tiết
function attClass(lop) {
  return fbQuery('att', fbPrefix('att', lop + '_')).filter(x => x.lop === lop).sort(attCmp);
}
const attOut = x => ({ day: String(x.day), n: +x.n, tiet: String(x.tiet || ''), so: +x.so || 1, bu: String(x.bu || ''), vang: (x.vang || []).map(String), bo: (x.bo || []).map(String), t: x.t || 0, src: x.src || 'web' });

// Dữ liệu cho bảng điểm danh của một lớp: học sinh (kèm giai đoạn học p; null = học từ đầu), mọi buổi đã lưu, cờ khóa.
// Trạng thái của từng em ở từng buổi do giao diện tính từ p (cùng quy tắc perActive / attState)
function attGrid(pw, lop) {
  chk(pw);
  if (!LOP_RE.test(String(lop))) throw new Error('Lớp không hợp lệ');
  const d = fbGetDoc('cls/' + lop);
  if (!d) throw new Error('Lớp ' + lop + ' chưa có trong danh sách lớp');
  const pm = perMap(d);
  return {
    students: clsStu(d).map(n => ({ name: n, p: pm[n] ? pm[n].p : null, g: gOf(pm, n) })),
    sessions: attClass(lop).map(attOut),
    khoa: d.khoa !== false
  };
}

// Lưu một buổi điểm danh. n = 0: buổi mới (hệ thống đánh số tiếp theo trong ngày); n > 0: sửa buổi đó.
// bu = '' (buổi chính) hoặc ngày được bù (có thể trùng ngày học nếu có tiết; buổi học bù: danh sách học sinh tính theo ngày được bù, không có lựa chọn Nghỉ học).
// vang = em vắng; nghi = em bắt đầu NGHỈ HỌC từ ngày day (không tính vào buổi này và các buổi chính sau)
// bs = em được BỔ SUNG từ ngày day (em đang chưa vào học vào ngày đó): ngày bắt đầu học lùi về day, và em được ghi VẮNG ở mọi buổi đã lưu từ ngày day đến trước ngày em thật sự bắt đầu
function attSave(pw, day, lop, n, tiet, so, bu, vang, nghi, bs) {
  chk(pw);
  attCheck(day, lop);
  n = parseInt(n, 10) || 0; so = parseInt(so, 10); tiet = String(tiet || '').trim().toUpperCase(); bu = String(bu || '').trim();
  if (so !== 1 && so !== 2) throw new Error('Số tiết phải là 1 hoặc 2');
  if (tiet && !ATT_TIET.test(tiet)) throw new Error('Tiết không hợp lệ');
  if (tiet && so === 2 && (tiet === 'S5' || tiet === 'C3')) throw new Error('Hai tiết liền nhau không thể bắt đầu ở tiết ' + tiet);
  if (bu) {
    if (!DAY_OK.test(bu)) throw new Error('Ngày được bù không hợp lệ');
    if (bu > day) throw new Error('Ngày được bù không được sau ngày học bù');
    if (bu === day && !tiet) throw new Error('Học bù trong cùng ngày phải chọn tiết bắt đầu');
  }
  const uniq = a => { const o = []; (Array.isArray(a) ? a : []).slice(0, 200).forEach(x => { x = String(x); if (o.indexOf(x) < 0) o.push(x); }); return o; };
  vang = uniq(vang); nghi = uniq(nghi); bs = uniq(bs);
  if (bu && nghi.length) throw new Error('Buổi học bù không dùng lựa chọn Nghỉ học');
  if (bu && bs.length) throw new Error('Buổi học bù không dùng Bổ sung');
  const ref = bu || day;
  return tpLock(() => {
    const cd = fbGetDoc('cls/' + lop);
    if (!cd) throw new Error('Lớp ' + lop + ' chưa có trong danh sách lớp');
    const names = clsStu(cd), have = {}, pm = perMap(cd), ses = attSessions(day, lop);
    names.forEach(x => have[x] = 1);
    if (n > 0) { if (!ses.some(x => +x.n === n)) throw new Error('Không tìm thấy buổi điểm danh cần sửa'); }
    else n = ses.reduce((m, x) => Math.max(m, +x.n), 0) + 1;
    const clash = tiet && ses.find(x => +x.n !== n && attOverlap(tiet, so, x.tiet, x.so));
    if (clash) throw new Error('Trùng giờ với buổi ' + clash.tiet + ' (' + (+clash.so || 1) + ' tiết) đã lưu trong ngày này');
    const off = {};
    nghi.forEach(x => {
      if (!have[x]) throw new Error('Không có học sinh "' + x + '" trong lớp');
      if (attState(pm[x], day).st !== 'on') throw new Error(x + ' không đang học vào ngày này');
      pm[x] = { n: x, s: 'w', p: perOff(pm[x], day), g: gOf(pm, x) };
      off[x] = 1;
    });
    const first = {};
    bs.forEach(x => {
      if (!have[x]) throw new Error('Không có học sinh "' + x + '" trong lớp');
      const st = attState(pm[x], day);
      if (st.st !== 'pre') throw new Error(x + ' đã học từ ngày này, không cần Bổ sung');
      first[x] = st.since;
      pm[x] = { n: x, s: 'w', p: perNorm([{ f: day, o: st.since }].concat(pm[x].p)), g: gOf(pm, x) };   // nối liền với giai đoạn học cũ
    });
    const vg = vang.filter(x => {
      if (!have[x]) throw new Error('Không có học sinh "' + x + '" trong lớp');
      return !off[x] && bs.indexOf(x) < 0;
    }).concat(bs);   // em bổ sung vắng ở chính buổi này
    vg.forEach(x => { if (attState(pm[x], ref).st !== 'on') throw new Error(x + ' không đang học vào ngày ' + ref + ' nên không thể ghi vắng'); });
    const doc = { day, lop, n, tiet, so, bu, vang: vg.sort(nameSort), bo: [], t: Date.now(), src: 'web' };
    const w = [fbW.set('att/' + attId(day, lop, n), doc)], others = [];
    if (bs.length) attClass(lop).forEach(x => {   // các buổi khác đã lưu nằm trong khoảng từ ngày bổ sung đến trước ngày bắt đầu cũ
      if (x.day === day && +x.n === n) return;
      const ref = x.bu || x.day, add = bs.filter(b => ref >= day && ref < first[b] && (x.vang || []).indexOf(b) < 0);
      if (!add.length) return;
      const nv = (x.vang || []).concat(add).sort(nameSort);
      w.push(fbW.patch('att/' + x.__id, { vang: nv }));
      others.push(attOut(Object.assign({}, x, { vang: nv })));
    });
    if (nghi.length || bs.length) w.push(fbW.patch('cls/' + lop, { per: perArr(pm) }));
    fbCommit(w);
    verBump('att');   // trang học sinh đọc lại danh sách đăng nhập
    return { n, off: nghi.length, ses: attOut(doc), others, per: nghi.concat(bs).map(x => ({ name: x, p: pm[x].p })) };
  });
}

// Cho học lại từ ngày day
function attReturn(pw, lop, name, day) {
  chk(pw);
  attCheck(day, lop);
  name = String(name);
  return tpLock(() => {
    const cd = fbGetDoc('cls/' + lop);
    if (!cd || clsStu(cd).indexOf(name) < 0) throw new Error('Không tìm thấy học sinh');
    const pm = perMap(cd);
    pm[name] = { n: name, s: 'w', p: perOn(pm[name], day), g: gOf(pm, name) };
    fbCommit([fbW.patch('cls/' + lop, { per: perArr(pm) })]);
    verBump('att');
    return true;
  });
}

function attDel(pw, day, lop, n) {
  chk(pw);
  attCheck(day, lop);
  n = parseInt(n, 10);
  if (!(n > 0)) throw new Error('Buổi không hợp lệ');
  fbCommit([fbW.del('att/' + attId(day, lop, n))]);
  verBump('att');
  return true;
}

// Bật / tắt khóa danh sách đăng nhập của lớp khi chưa điểm danh
function attFlag(pw, lop, on) {
  chk(pw);
  if (!LOP_RE.test(String(lop))) throw new Error('Lớp không hợp lệ');
  fbCommit([fbW.patch('cls/' + lop, { khoa: !!on })]);
  verBump('att');
  return !!on;
}

// ===== NHẬP DỮ LIỆU ĐIỂM DANH CŨ TỪ GOOGLE SHEETS =====
// Cách dùng (trình soạn thảo Apps Script, chọn hàm rồi bấm Chạy, xem Nhật ký thực thi):
//   1. importPreview()  chỉ ĐỌC file và báo cáo, KHÔNG ghi gì. Sửa file hoặc danh sách học sinh nếu báo cáo có điểm bất thường, rồi chạy lại.
//   2. importRun()      ghi vào Firebase. Chạy lại bao nhiêu lần cũng được (ghi đè đúng chỗ), không đụng buổi giáo viên đã điểm danh bằng web
//                       và không đụng em đã được giáo viên cho Nghỉ học / Học lại bằng tay.
//   3. importCheck()    đọc ngược từ Firebase để đối chiếu.      importXoa()  xóa MỌI dữ liệu do importRun ghi (để làm lại từ đầu).
// Quy tắc: chỉ ô x (có mặt) và v (vắng) được ghi nhận. Ngày bắt đầu học của mỗi em = ngày có dấu đầu tiên; ghi chú "Nghỉ học dd/mm" = nghỉ từ ngày đó;
// "Bổ sung dd/mm" hoặc "Học lại dd/mm" = (bắt đầu) học từ ngày đó. Ô trống trong thời gian em đang học = chưa có dữ liệu (không tính có mặt hay vắng).
// Buổi cũ không có tiết bắt đầu (tiet rỗng). Hai cột cùng ngày thành Lần 1, Lần 2 theo thứ tự cột. Cột chưa có dấu nào thì bỏ qua.
const ATT_SHEET_ID = '1-sUieIs36xd9fX06TOqm9PRyvKCANI9WHv0Iy2kvvMM';   // file Google Sheets điểm danh
const ATT_YEAR0 = 2026;     // năm bắt đầu năm học (ngày trong file không có năm: tháng 8-12 là năm này, tháng 1-7 là năm sau)
const ATT_DETAIL = '';      // điền tên lớp (vd '4.6') để importPreview() in chi tiết từng học sinh của lớp đó

const attND = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const attP2 = n => ('0' + n).slice(-2);

function attYmd(d, m, y) {
  d = +d; m = +m;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  y = y ? (+y < 100 ? 2000 + +y : +y) : (m >= 8 ? ATT_YEAR0 : ATT_YEAR0 + 1);
  return y + '-' + attP2(m) + '-' + attP2(d);
}
function attHeadDay(s) {
  const m = String(s == null ? '' : s).trim().match(/^(\d{1,2})\s*[-\/.]\s*(\d{1,2})(?:\s*[-\/.]\s*(\d{2,4}))?$/);
  return m ? attYmd(m[1], m[2], m[3]) : '';
}

// Các mốc trong ghi chú: [{ type: 'off' | 'on', day }]
function attNoteEvents(note) {
  const t = attND(note), ev = [], re = /(nghi\s*hoc|bo\s*sung|di\s*hoc\s*lai|hoc\s*lai)\D{0,12}?(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?/g;
  let m;
  while ((m = re.exec(t))) { const day = attYmd(m[2], m[3], m[4]); if (day) ev.push({ type: /^nghi/.test(m[1]) ? 'off' : 'on', day }); }
  return ev;
}

// Giai đoạn học của một em từ các dấu (marks = [{ day, m }] theo thứ tự buổi) và mốc ghi chú. warn = mảng nhận cảnh báo. Trả về mảng giai đoạn hoặc null
function attBuild(marks, ev, warn) {
  ev = ev.slice().sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  // Trạng thái theo ghi chú tại ngày d: trước mốc đầu tiên là "chưa học" nếu mốc đó là bắt đầu học
  const state = d => { let s = ev.length && ev[0].type === 'on' ? 'off' : 'on'; ev.forEach(e => { if (e.day <= d) s = e.type; }); return s; };
  const keep = [];
  marks.forEach(k => {
    if (state(k.day) === 'on') keep.push(k);
    else if (k.m === 'x') warn.push('có mặt ngày ' + k.day + ' nhưng ghi chú báo chưa học hoặc đã nghỉ (bỏ qua dấu này)');
  });
  const evs = ev.map(e => ({ type: e.type, day: e.day }));
  if (keep.length) evs.push({ type: 'on', day: keep[0].day });
  if (!evs.length) return null;
  evs.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : (a.type === b.type ? 0 : a.type === 'on' ? -1 : 1));
  const p = []; let open = null;
  evs.forEach(e => {
    if (e.type === 'on') { if (!open) { open = { f: e.day, o: '' }; p.push(open); } }
    else if (open) { open.o = e.day; open = null; }
    else if (!p.length) p.push({ f: '', o: e.day });   // ghi chú nghỉ mà chưa có mốc bắt đầu: học từ đầu đến ngày đó
  });
  return perNorm(p);
}

// Đọc một tab lớp (mảng 2 chiều chuỗi). Trả { sessions: [{ idx, day, n, so }], students: [{ name, note, cells }], warn }
function attParseSheet(rows) {
  const warn = [], out = { sessions: [], students: [], warn };
  const h = rows.findIndex(r => attND(r[1]) === 'ho va ten');
  if (h < 0) { warn.push('Không thấy hàng tiêu đề "HỌ VÀ TÊN"'); return out; }
  const hs = rows[h], hd = rows[h + 1] || [], width = rows.reduce((m, r) => Math.max(m, r.length), 0), cols = [];
  for (let j = 4; j < width; j++) {
    const day = attHeadDay(hd[j]);
    if (day) cols.push({ j, day, so: parseInt(hs[j], 10) });
    else if (String(hd[j] == null ? '' : hd[j]).trim()) warn.push('Ô ngày không đọc được: "' + hd[j] + '" (cột ' + (j + 1) + ')');
  }
  for (let i = h + 2; i < rows.length; i++) {
    const r = rows[i], stt = String(r[0] == null ? '' : r[0]).trim();
    if (!/^\d+$/.test(stt)) { if (stt) break; continue; }
    const name = normName(r[1]);
    if (!name) continue;
    const cells = cols.map(c => {
      const v = attND(r[c.j]);
      if (v && v !== 'x' && v !== 'v') warn.push(name + ': ký hiệu lạ "' + r[c.j] + '" ngày ' + c.day + ' (bỏ qua)');
      return v === 'x' || v === 'v' ? v : '';
    });
    out.students.push({ name, note: String(r[3] == null ? '' : r[3]).trim(), cells });
  }
  const nth = {};
  cols.forEach((c, k) => {
    if (!out.students.some(s => s.cells[k])) return;     // cột chưa có dấu nào (buổi chưa diễn ra): bỏ qua
    nth[c.day] = (nth[c.day] || 0) + 1;
    let so = c.so;
    if (so !== 1 && so !== 2) { warn.push('Cột ngày ' + c.day + ': Số tiết "' + hs[c.j] + '" không hợp lệ, tạm tính 1 tiết'); so = 1; }
    out.sessions.push({ idx: k, day: c.day, n: nth[c.day], so });
  });
  return out;
}

// Ghép với danh sách học sinh của lớp trên Firebase và dựng kế hoạch ghi: các buổi + giai đoạn học
function attPlanLop(lop, P, cd) {
  const names = clsStu(cd), exact = {}, loose = {}, warn = P.warn.slice(), unmatched = [], seen = {}, per = {}, info = [];
  names.forEach(n => { exact[n] = n; loose[attND(n)] = n; });
  const sess = P.sessions.map(c => ({ id: attId(c.day, lop, c.n), day: c.day, n: c.n, so: c.so, vang: [], bo: [], pres: 0 }));
  P.students.forEach(s => {
    let n = exact[s.name];
    if (!n && loose[attND(s.name)]) { n = loose[attND(s.name)]; warn.push('"' + s.name + '" ghép với "' + n + '" (khác dấu hoặc chữ hoa/thường)'); }
    if (!n) { unmatched.push(s.name); return; }
    if (seen[n]) { warn.push('Tên trùng trong file: ' + n + ' (bỏ dòng sau)'); return; }
    seen[n] = 1;
    const marks = [], w = [];
    P.sessions.forEach(c => { const m = s.cells[c.idx]; if (m) marks.push({ day: c.day, m }); });
    const ev = attNoteEvents(s.note);
    if (s.note && !ev.length) w.push('ghi chú không hiểu được: "' + s.note + '" (bỏ qua)');
    const p = attBuild(marks, ev, w);
    if (!p) { w.push('không có dấu nào và không có ghi chú: bỏ qua, giữ nguyên học từ đầu'); info.push({ name: n, p: null, note: s.note, bo: 0, w }); return; }
    per[n] = p;
    let bo = 0;
    P.sessions.forEach((c, k) => {
      if (!perActive({ p }, c.day)) return;
      const m = s.cells[c.idx];
      if (m === 'v') sess[k].vang.push(n);
      else if (m === 'x') sess[k].pres++;
      else { sess[k].bo.push(n); bo++; }
    });
    info.push({ name: n, p, note: s.note, bo, w });
  });
  return { sessions: sess, per, unmatched, warn, info, rows: P.students.length };
}

function attImportPlan(only) {
  const ss = SpreadsheetApp.openById(ATT_SHEET_ID), lops = classNamesRaw(), docs = lops.length ? fbBatchGet(lops.map(l => 'cls/' + l)) : {}, out = { plans: {}, notes: [] };
  ss.getSheets().forEach(sh => {
    const lop = sh.getName().trim();
    if (!LOP_RE.test(lop)) { out.notes.push('Bỏ qua tab "' + lop + '" (không phải tên lớp)'); return; }
    if (only && lop !== only) return;
    if (lops.indexOf(lop) < 0) { out.notes.push('Tab ' + lop + ': lớp chưa có trong danh sách lớp, bỏ qua'); return; }
    out.plans[lop] = attPlanLop(lop, attParseSheet(sh.getDataRange().getDisplayValues()), docs['cls/' + lop]);
  });
  return out;
}

const attPer = p => p ? p.map(x => (x.f || 'từ đầu') + ' → ' + (x.o || 'nay')).join('; ') : '(không đổi)';

function importPreview() {
  const P = attImportPlan(''), L = Object.keys(P.plans).sort(lopSort);
  P.notes.forEach(x => Logger.log(x));
  let tot = 0;
  L.forEach(lop => {
    const pl = P.plans[lop];
    tot += pl.sessions.length;
    Logger.log('=== Lớp ' + lop + ': ' + pl.sessions.length + ' buổi, ' + pl.rows + ' dòng học sinh trong file, ' + Object.keys(pl.per).length + ' em có giai đoạn học ===');
    pl.sessions.forEach(s => Logger.log('  ' + s.day + ' lần ' + s.n + ' (' + s.so + ' tiết): vắng ' + s.vang.length + (s.bo.length ? ', chưa có dữ liệu ' + s.bo.length : '')));
    if (pl.unmatched.length) Logger.log('  !! KHÔNG THẤY TRONG DANH SÁCH LỚP (sẽ bị bỏ qua): ' + pl.unmatched.join(', '));
    pl.warn.forEach(x => Logger.log('  ! ' + x));
    pl.info.forEach(i => {
      const plain = i.p && i.p.length === 1 && !i.p[0].o && !i.note && !i.bo && !i.w.length;
      if (plain && ATT_DETAIL !== lop) return;
      Logger.log('  - ' + i.name + ': ' + attPer(i.p) + (i.note ? ' | ghi chú: ' + i.note : '') + (i.bo ? ' | ô trống trong thời gian học: ' + i.bo : '') + (i.w.length ? ' | ' + i.w.join('; ') : ''));
    });
  });
  Logger.log('TỔNG: ' + L.length + ' lớp, ' + tot + ' buổi điểm danh. Chưa ghi gì vào Firebase. Nếu hợp lý, chạy importRun().');
}

function importRun() {
  const t0 = Date.now(), P = attImportPlan('');
  P.notes.forEach(x => Logger.log(x));
  let ses = 0, stu = 0, skipS = 0, skipP = 0;
  for (const lop of Object.keys(P.plans).sort(lopSort)) {
    if (Date.now() - t0 > 270000) { Logger.log('Chưa xong (hết thời gian). Hãy chạy lại importRun() (chạy lại an toàn).'); return; }
    const pl = P.plans[lop];
    tpLock(() => {
      const exist = fbQuery('att', fbEq('lop', lop)), webDoc = {}, ids = {}, w = [];
      exist.forEach(d => { if (d.src !== 'import') webDoc[d.__id] = 1; });
      pl.sessions.forEach(s => {
        ids[s.id] = 1;
        if (webDoc[s.id]) { skipS++; Logger.log('Bỏ qua ' + s.id + ' (giáo viên đã điểm danh bằng web)'); return; }
        w.push(fbW.set('att/' + s.id, { day: s.day, lop, n: s.n, tiet: '', so: s.so, bu: '', vang: s.vang.slice().sort(nameSort), bo: s.bo.slice().sort(nameSort), t: Date.now(), src: 'import' }));
        ses++;
      });
      exist.forEach(d => { if (d.src === 'import' && !ids[d.__id]) w.push(fbW.del('att/' + d.__id)); });   // buổi nhập lần trước mà nay không còn trong file
      const pm = perMap(fbGetDoc('cls/' + lop));
      Object.keys(pl.per).forEach(n => {
        if (pm[n] && pm[n].s === 'w') { skipP++; Logger.log('Bỏ qua giai đoạn học của ' + n + ' (lớp ' + lop + '): giáo viên đã chỉnh bằng tay'); return; }
        pm[n] = { n, s: 'i', p: pl.per[n], g: gOf(pm, n) };
        stu++;
      });
      w.push(fbW.patch('cls/' + lop, { per: perArr(pm) }));
      for (let i = 0; i < w.length; i += 400) fbCommit(w.slice(i, i + 400));
    });
    Logger.log('Lớp ' + lop + ': đã ghi ' + pl.sessions.length + ' buổi, ' + Object.keys(pl.per).length + ' em có giai đoạn học' + (pl.unmatched.length ? ' (bỏ qua ' + pl.unmatched.length + ' tên không có trong lớp)' : ''));
  }
  verBump('att');
  Logger.log('XONG. Ghi ' + ses + ' buổi, ' + stu + ' em; bỏ qua ' + skipS + ' buổi và ' + skipP + ' em do giáo viên đã sửa bằng web. Chạy importCheck() để đối chiếu.');
}

function importCheck() {
  const lops = classNamesRaw();
  lops.forEach(lop => {
    const a = fbQuery('att', fbEq('lop', lop)), d = fbGetDoc('cls/' + lop), pm = perMap(d), im = a.filter(x => x.src === 'import').length;
    const days = {}; a.forEach(x => days[x.day] = (days[x.day] || 0) + 1);
    const nghi = Object.keys(pm).filter(n => pm[n].p.length && pm[n].p[pm[n].p.length - 1].o);
    Logger.log('Lớp ' + lop + ': ' + a.length + ' buổi (' + im + ' nhập từ file, ' + (a.length - im) + ' từ web), ' + Object.keys(days).length + ' ngày; ' + clsStu(d).length + ' học sinh, ' + Object.keys(pm).length + ' em có giai đoạn riêng, ' + nghi.length + ' em đang nghỉ' + (d && d.khoa === false ? '; khóa: TẮT' : ''));
  });
}

// Xóa MỌI buổi điểm danh do importRun ghi và mọi giai đoạn học do importRun ghi (buổi điểm danh bằng web và thao tác tay của giáo viên được giữ)
function importXoa() {
  classNamesRaw().forEach(lop => {
    tpLock(() => {
      const w = fbQuery('att', fbEq('lop', lop)).filter(d => d.src === 'import').map(d => fbW.del('att/' + d.__id)), pm = perMap(fbGetDoc('cls/' + lop));
      Object.keys(pm).forEach(n => { if (pm[n].s === 'i') delete pm[n]; });
      w.push(fbW.patch('cls/' + lop, { per: perArr(pm) }));
      for (let i = 0; i < w.length; i += 400) fbCommit(w.slice(i, i + 400));
    });
    Logger.log('Đã xóa dữ liệu nhập của lớp ' + lop);
  });
  verBump('att');
}