# IC3 Plan 4 — Giáo viên: lớp, kết quả, câu hỏi riêng Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên quản lý lớp và học sinh (tên lớp tùy ý, ghi chú, PIN), quản lý chủ đề/câu hỏi riêng và sao chép từ kho chung, giao nhiệm vụ bài học, theo dõi kết quả, xem dashboard và hai thống kê (Số tiết dạy, Số lượng học sinh).

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md` (cần Kế hoạch 1–3 đã xong). Quy tắc nghiệp vụ gốc: Project `docs/04-trang-giao-vien.md` (chưa có trong thư mục hiện tại). Xem thêm [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

## Cập nhật Ngân hàng đề 23/12/2026

Áp dụng [quyết định mới](2026-12-23-ngan-hang-de-quyet-dinh.md) và [kế hoạch NH-01..06](2026-12-23-plan-ngan-hang-de.md) sau khi review. Quy tắc kho chung readonly tiếp tục áp dụng cho giáo viên; admin có quyền sửa bản gốc và quyết định chia sẻ theo phạm vi. Giáo viên phải tạo/sao chép bộ đề riêng trước khi giao nhiệm vụ. Các mô tả giao trực tiếp từ kho chung hoặc không có phân cấp chương trình/chủ đề bên dưới là đặc tả trước cập nhật này; chưa triển khai thay đổi mới chỉ vì đã cập nhật kế hoạch.

## Global Constraints

- TypeScript `strict`; thông báo bằng tiếng Việt; ngày `yyyy-mm-dd` (múi giờ `Asia/Ho_Chi_Minh`).
- Mọi route `/api/teacher/*` đi qua `requireTeacher` và kiểm tra quyền sở hữu bằng `assertTeacherOwnsClass` (lớp) hoặc quyền chủ chủ đề (`topics.owner_id`); sai → 403.
- Kho chung **không bao giờ** sửa/xóa qua API: mọi route ghi vào chủ đề/câu của `kind = 'shared'` trả 403.
- Tên lớp tùy chỉnh (không chỉ `khối.số`), duy nhất trong trường, 1–30 ký tự sau khi cắt khoảng trắng, không chứa `/`.
- Học sinh mới thêm được tính **học từ ngày thêm** (giai đoạn học `from = hôm nay`).
- Điểm yêu cầu của nhiệm vụ là **tuyệt đối trên thang 1000**; mặc định giao: **3 lần**, **900 điểm**.
- Thang điểm do hệ thống tự quy về 1000: **không** có chức năng "Cập nhật thang điểm" như hệ thống cũ.
- Giai đoạn thử nghiệm: không viết hàm sửa dữ liệu cũ.
- Đề nhập cũ thiếu đáp án vẫn hiện trong kho, có nhãn “Chưa đủ đáp án” và danh sách câu/dòng thiếu. Không cho giao hoặc tạo lượt mới; API giao bài kiểm tra và trả 400 nêu mã đề/câu thiếu, không chỉ khóa nút UI. Soạn câu mới vẫn phải khai báo đủ đáp án trước khi lưu.

## Review Focus

- Dán danh sách học sinh có dòng trống, dòng thiếu ghi chú, nhiều dấu `;`, tên trùng trong lớp: tên trùng có hậu tố A, B, C… theo thứ tự thêm, giữ định danh và lịch sử, báo lại dòng bị bỏ qua; không đánh lại hậu tố khi sắp xếp hiển thị.
- Giáo viên A đọc/sửa/xóa lớp, học sinh, chủ đề, nhiệm vụ của giáo viên B: 403 ở mọi route.
- Xóa học sinh hoặc chủ đề đã có bài nộp: bị từ chối với thông báo rõ, không làm mồ côi bài nộp.
- Chuyển lớp: lịch sử điểm danh và bài nộp ở lớp cũ còn nguyên, em có mặt ở lớp mới từ hôm nay với PIN mới.
- Câu hỏi riêng nhập sai (không có đáp án đúng, dòng bảng thiếu đáp án, ảnh quá lớn hoặc sai định dạng): 400, không lưu dở.
- Sao chép nhiệm vụ sang ngày có sẵn nhiệm vụ: không ghi đè khi chưa xác nhận.
- Tháng không có buổi nào, em nghỉ đúng ngày cuối tháng, tháng đầu năm học: thống kê không NaN/âm, sĩ số khớp bảng điểm danh.

---

### Bổ sung vị trí Import — chủ dự án chốt 16/12/2026

Import đặt **trong từng chức năng quản lý**: Lớp học có thêm/sửa/xóa/Import lớp; Học sinh có thêm/sửa/xóa/Import học sinh; Bộ đề có quản lý/soạn câu/Import bộ đề. Các chức năng khác có Import về sau theo cùng quy tắc. Không dùng một trang nhập tổng hợp làm lối chính.

Task 2 có mẫu riêng LopHoc/HocSinh, học sinh chỉ tham chiếu lớp đã có. Task 4 có mẫu BoDe để nhập danh mục/link chỉnh sửa Google Forms; câu hỏi/đáp án/điểm/required lấy từ bộ xuất nguồn Forms. Dùng chung parser/preview/receipt nhưng server kiểm tra scope, không ghi dữ liệu khác chức năng từ sheet ngoài phạm vi. Chi tiết tại [EXCEL_IMPORT.md](EXCEL_IMPORT.md). Việc có danh sách/Import không được tính là đã hoàn thành toàn bộ CRUD Task 1–4.

### Task 1: Quy tắc danh sách học sinh và API lớp, học sinh

**Ưu tiên cập nhật 16/12:** chủ dự án hoãn chuyển lớp/chuyển trường (PEND-02). Phạm vi hiện hành là CRUD lớp/học sinh, Import, khóa lớp và cấp/in PIN. Các mô tả chuyển lớp phía dưới giữ làm đặc tả để sau, không thuộc nghiệm thu đợt này. Nền enrollment/attendance tối thiểu được đưa sớm vào migration 00117 để gán ngày bắt đầu học và chặn xóa lịch sử; migration 004 tái sử dụng, không tạo trùng. API cơ bản không còn chờ toàn bộ import điểm danh DD-02. Giao diện riêng không chờ DD-06; nút thêm học sinh trong trang điểm danh được thực hiện khi làm DD-06.

**Files:**
- Create: `packages/shared/src/students.ts`, `supabase/functions/api/routes/classes.ts`, `supabase/functions/api/routes/students.ts`
- Modify: `packages/shared/src/index.ts`, `supabase/functions/api/app.ts`
- Test: `packages/shared/test/students.test.ts`, `supabase/tests/api/classes.test.ts`, `supabase/tests/api/students.test.ts`

**Interfaces:**
- Consumes: `assertTeacherOwnsClass`, `generatePin`, `hashSecret`, `normName`, `startPeriod`, `endPeriod`.
- Produces (`@ic3/shared`): `parseStudentLine(line: string): { fullName: string; note: string } | null` (tách ở dấu `;` đầu tiên, cắt khoảng trắng; dòng rỗng hoặc không có họ tên → `null`); `validClassName(name: string): string | null` (thông báo lỗi hoặc `null`); `noteGroup(note: string): string` (từ đầu tiên của ghi chú, chữ thường, bỏ dấu cách thừa; ghi chú rỗng → `''`); `sortStudents<T extends { fullName: string; note: string }>(list: T[]): T[]` (nhóm theo `noteGroup` tăng dần, nhóm rỗng xếp **cuối**; trong nhóm sắp theo tên gọi — từ cuối của họ tên — rồi theo họ tên, so sánh bằng `Intl.Collator('vi')`).
- Produces (API, tất cả giáo viên đã đăng nhập, quyền sở hữu như Global Constraints):
  - `GET /api/teacher/classes` → `{ id, name, khoi, note, locked, students: number }[]`
  - `POST /api/teacher/classes {name, khoi: 3|4|5, note?}` → 201 lớp; 409 `{ error: 'Tên lớp đã có' }` khi trùng.
  - `PUT /api/teacher/classes/:id {name?, khoi?, note?}` → 204; `DELETE /api/teacher/classes/:id` → 204, hoặc 409 `{ error: 'Lớp đã có bài nộp hoặc điểm danh, không xóa được' }`.
  - `GET /api/teacher/classes/:id/students` → `{ id, fullName, note, periods: Period[] }[]` đã `sortStudents`.
  - `POST /api/teacher/classes/:id/students {text: string}` → 201 `{ added: { id, fullName, note, pin: string }[]; skipped: string[] }` (mỗi dòng `Họ tên ; Ghi chú`; nhóm tên trùng dùng `Tên A`, `Tên B`, `Tên C`… theo thứ tự thêm, đồng bộ `name_key` nhưng giữ nguyên id của em cũ; mỗi em mới có giai đoạn học từ hôm nay và PIN mới, PIN rõ chỉ trả lần này). Bổ sung test tên trùng A/B/C, nhập thêm lần sau không đánh lại hậu tố em đã có.
  - `PUT /api/teacher/students/:id {fullName?, note?}` → 204 (đổi tên giữ nguyên lịch sử vì lịch sử gắn với `id`).
  - `DELETE /api/teacher/students/:id` → 204, hoặc 409 khi em có bài nộp (thông báo hướng dẫn dùng "Nghỉ học" ở điểm danh).
  - **PEND-02 — phát triển sau:** `POST /api/teacher/students/:id/move {classId}` → `{ id: string; pin: string }` (tạo em mới ở lớp đích với giai đoạn từ hôm nay và PIN mới; kết thúc giai đoạn học ở lớp cũ vào hôm nay; lớp đích phải cùng giáo viên). Hiện không có endpoint/nút chuyển lớp hoặc chuyển trường.
  - `POST /api/teacher/students/:id/pin/reset` → `{ pin: string }`.
  - Đây là cách cấp lại khi mất bản in/tệp PIN: chỉ đổi PIN của đúng học sinh được chọn; PIN mới phải khác PIN cũ, PIN cũ hết hiệu lực. Không đọc lại PIN rõ từ CSDL và không tự chuyển thao tác thành đặt lại cả lớp. Giữ nguyên id, lớp, bài nộp và điểm danh của em.

- [ ] **Step 1: Viết test lỗi** — `students.test.ts` (shared): `parseStudentLine('  Nguyễn An ; Lớp ghép 3.1 ')` → `{ fullName: 'Nguyễn An', note: 'Lớp ghép 3.1' }`; `'Trần Bình ; a ; b'` → note `'a ; b'`; `'   '` và `'; ghi chú'` → `null`; `validClassName('')` và `'4/6'` có lỗi, `'4.G3469'` hợp lệ; `sortStudents` đặt em có ghi chú bắt đầu "Ghép" trước em không ghi chú và gom theo từ đầu ghi chú. `classes.test.ts`: tạo lớp tên `4.G3469` thành công; tạo trùng → 409; giáo viên khác sửa → 403; lớp có buổi điểm danh → xóa 409. `students.test.ts`: dán 4 dòng (một rỗng, một trùng tên, một có hai dấu `;`) → `added` 3 em, tên nhóm trùng thành `Tên A`, `Tên B` theo thứ tự thêm, `skipped` chứa dòng rỗng; PIN trả về đăng nhập được; em có bài nộp → xóa 409; `move` tạo em mới ở lớp đích, em cũ có `off = hôm nay` và vẫn còn các `attendance_marks` cũ.
- [ ] **Step 2: Chạy** npm run test:shared và npm run test:api → FAIL.
- [ ] **Step 3: Cài đặt** như chữ ký trên; mọi ghi nhiều dòng chạy trong một giao dịch.
- [ ] **Bổ sung test cấp lại PIN:** giáo viên reset một em → PIN mới đăng nhập được, PIN cũ không được; pin_hash/PIN của em khác không đổi, lịch sử của em được reset còn nguyên; giáo viên lớp khác không reset được. Không có endpoint đọc lại PIN cũ.
- Bổ sung triển khai Edge: dán danh sách theo lô tối đa 5 em, client giữ tiến độ và requestId để retry; mỗi lô là một transaction. Không băm hàng trăm PIN trong một request. PIN thủ công được suy ra bằng HMAC có domain/actor/request/index/counter, lưu DB chỉ hash và metadata receipt; retry trả lại cùng kết quả thao tác, không có thao tác tra PIN cũ theo studentId. Khi đặt lại, kiểm tra PIN mới khác PIN hiện có.
- Bảo toàn điểm danh gồm cả **có mặt suy ra**: chặn xóa nếu có buổi của lớp trong giai đoạn đang học, kể cả không có dòng absent/unknown trong attendance_marks.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: quản lý lớp và học sinh`.

### Task 2: Giao diện lớp, học sinh và in PIN

**Files:**
- Create: `apps/web/src/pages/teacher/ClassesPage.tsx`, `apps/web/src/pages/teacher/StudentsPage.tsx`, `apps/web/src/pages/teacher/components/PinSheet.tsx`
- Modify: `apps/web/src/App.tsx`, `apps/web/src/pages/teacher/TeacherLayout.tsx` (mục menu Lớp học, Học sinh), `apps/web/src/pages/teacher/AttendancePage.tsx` (nút "+ Thêm học sinh" mở hộp thoại dán danh sách, dùng cùng API của Task 1)
- Test: `apps/web/src/pages/teacher/ClassesPage.test.tsx`, `apps/web/src/pages/teacher/StudentsPage.test.tsx`

**Interfaces:**
- Consumes: API Task 1, `parseStudentLine`, `sortStudents`.
- Khi mất bản in/tệp PIN, chọn đúng học sinh và “Đặt lại PIN”, xác nhận thao tác cho em đó rồi hiện PinSheet chỉ có PIN mới của em vừa đặt lại. Có hướng dẫn “PIN cũ không thể xem lại. Chỉ đặt lại cho học sinh cần cấp lại.” Test thao tác gửi đúng id và không gọi route reset cả lớp; tải lại trang không lộ lại PIN rõ.
- Produces: `ClassesPage` (bảng lớp: tên, khối, ghi chú, sĩ số, nút Sửa/Xóa; biểu mẫu "Thêm lớp" cho phép gõ tên tùy ý và ghi chú; lỗi 409 hiện thông báo của API); `StudentsPage` (chọn lớp; bảng Họ tên + cột **Ghi chú**; ô dán danh sách có gợi ý định dạng "Họ tên ; Ghi chú" và xem trước số dòng hợp lệ; đổi tên, ghi chú, chuyển lớp, xóa, "Đặt lại PIN"; sau khi thêm hoặc đặt lại hiện `PinSheet`); `PinSheet` (bảng lớp, họ tên, PIN cỡ chữ lớn, nút "In" gọi `window.print()` kèm CSS in một em một dòng; cảnh báo "PIN chỉ hiển thị một lần").

- [ ] **Step 1: Test lỗi** — (a) nhập tên lớp `4.G3469` và chọn khối 4 rồi "Thêm lớp" → `POST` gửi đúng chuỗi không bị cắt; (b) dán `An ; Ghép 3\n\nBình` → xem trước "2 dòng hợp lệ", gửi `POST` với `text` nguyên văn; (c) sau `POST` thành công thấy bảng PIN có đúng số em và nút "In"; (d) lỗi 409 khi xóa học sinh có bài nộp hiện nguyên văn thông báo; (e) bảng học sinh có cột "Ghi chú" và thứ tự theo `sortStudents`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Table`, `Dialog`, `Select`, `Textarea`, `Button` của shadcn.
- [ ] **Step 4: Chạy** → PASS; xem bằng mắt với dữ liệu nhập thật (in thử `PinSheet` ra PDF).
- [ ] **Step 5: Commit** `feat: giao diện lớp, học sinh và in PIN`.

### Task 3: API chủ đề và câu hỏi riêng

**Files:**
- Create: `supabase/migrations/20261215000500_teacher_content.sql`, `supabase/functions/api/routes/topics.ts`, `supabase/functions/api/routes/questions.ts`, `supabase/functions/api/routes/images.ts`, `supabase/functions/api/lib/questionRules.ts`
- Modify: supabase/functions/api/app.ts (route multipart dùng Request.formData(), kiểm tra lại MIME/size, upload Supabase Storage qua gateway).
- Test: `supabase/tests/api/topics.test.ts`, `supabase/tests/api/questions.test.ts`, `supabase/tests/api/images.test.ts`

**Interfaces:**
- Consumes: `saveImage` (Kế hoạch 1), `requireTeacher`.
- Produces:
  - Migration 005: dãy `topic_seq`; bảng `headcount_notes(class_id → classes on delete cascade, month text not null, note text not null, primary key (class_id, month))` (dùng ở Task 8); `questions.updated_at timestamptz not null default now()`.
  - `validateQuestion(q: QuestionInput): string | null` (`questionRules.ts`), với `QuestionInput = { qtype: 'mc'|'cb'|'grid'; required?: boolean; body: string; image?: string|null; options: { text: string; image?: string|null }[]; rows?: { text: string; correct: string; points: number }[]; answer?: number[]; points?: number }`. Câu mới mặc định required=true, sửa câu giữ giá trị cũ nếu không gửi required. `body` không rỗng; mc/cb có 2–8 lựa chọn, mc có đúng một đáp án, cb có ít nhất một và không trùng, points>0. Grid có ít nhất một dòng, hai cột; mọi dòng phải có correct thuộc danh sách cột và points>0; thiếu/null trả 400 nêu dòng cần bổ sung, không lưu dở. Tổng points bằng tổng điểm dòng. Câu không bắt buộc cũng phải có đáp án đúng đầy đủ.
  - `GET /api/teacher/topics?khoi=` → `{ id, khoi, chude, test, kind, questions: number }[]` (kho chung + chủ đề của giáo viên).
  - `POST /api/teacher/topics {khoi, chude, test}` → 201 (`id = 'gv' + nextval('topic_seq')`, `kind = 'teacher'`, `owner_id` = giáo viên); `PUT /api/teacher/topics/:id {chude?, test?}` → 204; `POST /api/teacher/topics/rename-chude {khoi, from, to}` → 204 (chỉ các chủ đề của chính giáo viên); `DELETE /api/teacher/topics/:id` → 204 và gỡ chủ đề khỏi `assignments.items`, hoặc 409 khi đã có bài nộp; `GET /api/teacher/topics/:id/usage` → `{ assignments: number; submissions: number }`.
  - `POST /api/teacher/topics/:id/copy {chude?, test?}` → 201 chủ đề mới của giáo viên với toàn bộ câu hỏi (dùng lại cùng đường dẫn ảnh).
  - `GET /api/teacher/topics/:id/questions` → câu đầy đủ kèm đáp án (kho chung đọc được); `POST /api/teacher/topics/:id/questions` (`QuestionInput`) → 201; `PUT /api/teacher/questions/:id` → 204; `DELETE /api/teacher/questions/:id` → 204; `PUT /api/teacher/topics/:id/questions/order {ids: string[]}` → 204 (đặt lại `position`; `ids` phải đúng bằng tập câu hiện có, sai → 400).
  - `POST /api/teacher/images` (multipart, một tệp ≤ 2MB, `image/png|jpeg|webp|gif`) → 201 `{ path: string }` (qua `saveImage`); sai loại hoặc quá lớn → 400/413.

- [ ] **Step 1: Test lỗi** — `topics.test.ts`: tạo chủ đề → `id` bắt đầu `gv`; sửa/xóa chủ đề **chung** → 403; sửa chủ đề của giáo viên khác → 403; sao chép chủ đề chung có 5 câu → chủ đề mới 5 câu, câu có `position` đúng, sửa câu bản sao không đổi bản gốc; xóa chủ đề đã có bài nộp → 409, chưa có thì thành công và `assignments.items` không còn chủ đề đó. `questions.test.ts`: `mc` với hai đáp án đúng → 400; `cb` không có đáp án đúng → 400; `grid` thiếu cột → 400; `order` thiếu một `id` → 400; ghi vào câu của kho chung → 403; tổng `points` của `grid` bằng tổng điểm các dòng. `images.test.ts`: tệp `.png` nhỏ → 201 và object nằm trong bucket question-images; tệp `text/plain` → 400; tệp 3MB → 413.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt**; `copy` chạy trong một giao dịch.
- [ ] **Bổ sung test:** câu mới thiếu required → true; lưu/sửa false và sao chép giữ false; grid có dòng thiếu/null correct → 400 không ghi thay đổi, kể cả required=false. Giáo viên sửa/xóa câu không đổi snapshot và kết quả các lượt đã bắt đầu theo Kế hoạch 2.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: API chủ đề và câu hỏi riêng`.
- Ghi chú rút gọn: ảnh tải lên rồi không dùng nữa **không** được dọn (`shortcut: tệp mồ côi, dọn bằng lệnh quét khi ổ đĩa đầy`).

### Task 4: Giao diện chủ đề và soạn câu hỏi

**Files:**
- Create: `apps/web/src/pages/teacher/TopicsPage.tsx`, `apps/web/src/pages/teacher/QuestionEditorPage.tsx`, `apps/web/src/pages/teacher/components/QuestionForm.tsx`, `apps/web/src/pages/teacher/components/ImageUpload.tsx`
- Modify: `apps/web/src/App.tsx`, `TeacherLayout.tsx` (mục Chủ đề)
- Test: `apps/web/src/pages/teacher/TopicsPage.test.tsx`, `apps/web/src/pages/teacher/QuestionForm.test.tsx`

**Interfaces:**
- Consumes: API Task 3.
- `QuestionForm` có ô “Bắt buộc”, mặc định chọn khi tạo mới, nạp giá trị đã lưu khi sửa; gửi `required` qua API. Bỏ ô “chưa có đáp án” trong biểu mẫu grid; lỗi thiếu đáp án nêu đúng dòng. Test tạo mới mặc định chọn, bỏ chọn lưu false và mở lại vẫn false.
- Produces: `TopicsPage` (nút khối 3/4/5, ô tìm, bảng Chủ đề/Test/Mã/Số câu/Thao tác; hàng kho chung có nhãn "Kho chung", chỉ có "Xem" và "Sao chép"; hàng của giáo viên có "Soạn câu hỏi", "Đổi tên", "Xóa" với cảnh báo từ `usage`); `QuestionEditorPage` (`/giao-vien/chu-de/:id`: danh sách câu, thêm/sửa/xóa, nút lên/xuống để đổi thứ tự; kho chung ở chế độ chỉ xem); `QuestionForm` (chọn loại `mc`/`cb`/`grid`; câu hỏi và ảnh; đáp án có ảnh; chọn đáp án đúng bằng nút tròn hoặc ô tick; `grid` có bảng dòng × cột chọn đáp án đúng từng dòng và điểm từng dòng; ô điểm của câu; hiện lỗi `validateQuestion` từ API).

- [ ] **Step 1: Test lỗi** — (a) hàng kho chung không có nút "Xóa"/"Đổi tên"; (b) "Sao chép" gọi `POST /copy` rồi điều hướng tới trang soạn của bản sao; (c) `QuestionForm` loại `mc`: chọn hai đáp án đúng không cho (chỉ một được chọn); loại `cb` cho chọn nhiều; (d) lưu khi API trả 400 hiện nguyên văn thông báo và giữ nguyên nội dung đang soạn; (e) chọn ảnh → gọi `POST /api/teacher/images` rồi gắn `path` vào đáp án tương ứng.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Tabs`, `Table`, `RadioGroup`, `Checkbox`, `Input`, `Textarea`, `Button` của shadcn.
- [ ] **Step 4: Chạy** → PASS; thử bằng tay: tạo chủ đề, soạn một câu mỗi loại, rồi dùng nhiệm vụ (Task 5) cho học sinh làm thử.
- [ ] **Step 5: Commit** `feat: giao diện chủ đề và soạn câu hỏi`.

### Task 5: Giao bài (nhiệm vụ bài học)

**Files:**
- Create: `supabase/functions/api/routes/assignments.ts`, `apps/web/src/pages/teacher/AssignmentsPage.tsx`, `apps/web/src/pages/teacher/components/TaskDialog.tsx`
- Modify: `supabase/functions/api/app.ts`, `apps/web/src/App.tsx`, `TeacherLayout.tsx` (mục Giao bài)
- Test: `supabase/tests/api/assignments.test.ts`, `apps/web/src/pages/teacher/AssignmentsPage.test.tsx`

**Interfaces:**
- Consumes: bảng `assignments` (Kế hoạch 2), `assertTeacherOwnsClass`.
- Produces:
  - `type TaskItem = { topicId: string; times: number; thr: number }`
  - `GET /api/teacher/assignments?day=&classId=` → `{ tasks: { no: number; items: (TaskItem & { chude: string; test: string })[] }[] }`
  - `PUT /api/teacher/assignments {day: string; classIds: string[]; no: number | null; items: TaskItem[]}` → 204: với mỗi lớp tạo nhiệm vụ mới (`no = null` → số kế tiếp trong ngày của lớp đó) hoặc thay nhiệm vụ `no`. Kiểm tra: mọi `topicId` tồn tại và **cùng khối** với mọi lớp được chọn (sai → 400 nêu tên lớp), `times` nguyên 1..20, `thr` nguyên 0..1000, ít nhất một mục.
  - `DELETE /api/teacher/assignments/:classId/:day/:no` → 204 (các nhiệm vụ sau **không** đánh số lại).
  - `POST /api/teacher/assignments/copy {toDay: string; classIds: string[]; confirm?: boolean}` → `{ copied: string[]; needConfirm: string[]; nothing: string[] }`: mỗi lớp lấy nhiệm vụ **cuối cùng** của ngày gần nhất trước `toDay` có nhiệm vụ rồi **nối thêm** vào `toDay`; lớp đã có nhiệm vụ trong `toDay` mà `confirm` khác `true` vào `needConfirm` và không bị ghi; lớp không có ngày nguồn vào `nothing`.
  - Giao diện: lọc ngày và lớp; thẻ nhiệm vụ đánh số "Nhiệm vụ bài học n" với Sửa/Xóa; "+ Giao nhiệm vụ" mở `TaskDialog` (chọn test của đúng khối, nhóm theo chủ đề; mặc định **3 lần** và **900 điểm**; áp dụng cho nhiều lớp cùng khối, lớp hiện tại tick sẵn, nút "Chọn cả khối"); nút "Sao chép từ ngày dd/MM" (chọn lớp; lớp trong `needConfirm` được đánh dấu và hỏi xác nhận rồi gọi lại với `confirm: true`).

- [ ] **Step 1: Test lỗi** — API: (a) giao cho hai lớp cùng khối → mỗi lớp một nhiệm vụ số 1; giao lần hai `no = null` → số 2; (b) lớp khác khối với chủ đề → 400 nêu tên lớp; (c) `thr: 1001` và `times: 0` → 400; (d) `copy` lớp đã có nhiệm vụ không `confirm` → vào `needConfirm` và số nhiệm vụ không đổi; có `confirm` thì nối thêm; (e) giáo viên khác → 403; (f) học sinh của lớp thấy nhiệm vụ vừa giao qua `GET /api/student/today` (Kế hoạch 2). UI: (g) mở `TaskDialog` thấy mặc định 3 và 900; (h) "Chọn cả khối" tick mọi lớp cùng khối với lớp đang chọn; (i) `copy` trả `needConfirm` → hiện hộp xác nhận.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt**; mỗi lớp xử lý trong giao dịch riêng, kết quả báo từng lớp.
- [ ] **Bổ sung test đề chưa sẵn sàng:** nhập đề cũ thiếu đáp án → đề/câu vẫn còn, UI cảnh báo và không cho giao; gọi trực tiếp API giao/copy nhiệm vụ chứa đề đó → 400 nêu vấn đề, không ghi nhiệm vụ mới. Đề đủ đáp án giao được. Dùng cùng quy tắc kiểm tra sẵn sàng với API start Kế hoạch 2.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: giao bài`.

### Task 6: API theo dõi kết quả và dashboard

**Files:**
- Create: `supabase/functions/api/routes/results.ts`, `supabase/functions/api/routes/dashboard.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/results.test.ts`, `supabase/tests/api/dashboard.test.ts`

**Interfaces:**
- Consumes: `submissions`, `task_reports`, `assertTeacherOwnsClass`.
- Produces:
  - `GET /api/teacher/results?day=&classId=&task=all|none|<n>&q=` → `{ rows: { studentId: string; fullName: string; className: string; machine: string; topic: { id: string; chude: string; test: string }; attempts: { id: string; score: number | null; passed: boolean | null; at: string; taskNo: number }[] }[] }` (`task=none` ↔ `task_no = 0`; `q` lọc theo họ tên không dấu, không phân biệt hoa thường; chỉ lớp của giáo viên; `classId` rỗng = mọi lớp của giáo viên).
  - `GET /api/teacher/reports?day=&classId=` → `{ classes: { className: string; students: { fullName: string; machine: string; tasks: number[]; at: string }[] }[] }` (từ `task_reports`).
  - `GET /api/teacher/results/count?day=&classId=` → `{ count: number }`; `DELETE /api/teacher/results {day, classId}` → `{ deleted: number }` (chỉ xóa `submissions`, giữ `task_reports`; `classId` bắt buộc).
  - GET /api/teacher/dashboard/source?day=&classId=&days=7|14 trả dữ liệu giới hạn quyền như Plan 0: classes/topics/attempts/revision, không trả answers/đáp án. packages/shared buildDashboard tính cards/series/topTopics/byClass trên client; giữ định dạng view-model cũ cho DashboardPage và các quy tắc ngày trống=0, passed/failed chỉ status=done.

- [ ] **Step 1: Test lỗi** — dữ liệu dựng bằng SQL: (a) `results` nhóm đúng theo em + test, các lần nộp theo thời gian; (b) `task=none` chỉ lấy `task_no = 0`, `task=2` chỉ lấy nhiệm vụ 2; (c) `q=an` khớp "Nguyễn An" và "Ân" theo không dấu; (d) lớp của giáo viên khác không xuất hiện và truyền `classId` của họ → 403; (e) `DELETE` xóa đúng số bài nộp của ngày–lớp và `task_reports` còn nguyên; (f) `dashboard`: `series` có đúng 7 phần tử với ngày trống bằng 0; `passed + failed <= submissions` (bài `passed = null` không tính); `byClass` khớp tổng `cards`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** RPC cấp nguồn đã lọc quyền và index theo ngày/lớp; cache nguồn, nhóm dữ liệu/biểu đồ bằng shared trên client. Thay test API dashboard tính tổng bằng test cấp đúng nguồn/không lộ quyền và test thuần buildDashboard cho các phép tổng hợp.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: API kết quả và dashboard`.

### Task 7: Giao diện theo dõi kết quả và dashboard

**Files:**
- Create: `apps/web/src/pages/teacher/ResultsPage.tsx`, `apps/web/src/pages/teacher/DashboardPage.tsx`, `apps/web/src/pages/teacher/components/BarChart.tsx`
- Modify: `apps/web/src/App.tsx`, `TeacherLayout.tsx` (mục Dashboard, Theo dõi kết quả; Dashboard là trang đầu sau khi đăng nhập, thay trang Tổng quan tạm của Kế hoạch 1)
- Test: `apps/web/src/pages/teacher/ResultsPage.test.tsx`, `apps/web/src/pages/teacher/BarChart.test.tsx`

**Interfaces:**
- Consumes: API Task 6, `useAutoClass` (Kế hoạch 3).
- Produces: `ResultsPage`: bộ lọc ngày, lớp (chọn sẵn lớp đang học theo giờ bằng `useAutoClass`), ô tìm học sinh (lọc ngay trên dữ liệu đã tải), Nhiệm vụ (Tất cả / Nhiệm vụ n / Không thuộc nhiệm vụ); hai khối cạnh nhau **Kết quả làm bài** (theo học sinh; cột Lớp, Máy, Test, điểm các lần kèm giờ nộp dạng chip xanh/đỏ, nhãn NV1, NV2 khi lọc "Tất cả"; bấm tiêu đề cột Học sinh/Lớp/Máy để sắp xếp) và **Bài hoàn thành** (từ `reports`); mỗi khối có nút tải lại riêng (biểu tượng quay khi đang tải, dữ liệu đang hiện được giữ); nút "Xóa bài đã nộp" hiện số bài sẽ xóa (từ `count`) trong hộp xác nhận. `BarChart` (SVG thuần): `<BarChart data={{ label: string; value: number }[]} />` vẽ cột theo tỉ lệ, giá trị `0` vẫn vẽ trục. `DashboardPage`: bộ lọc ngày/lớp, 4 thẻ số, biểu đồ cột 7/14 ngày, bảng Top test, bảng theo lớp.

- [ ] **Step 1: Test lỗi** — (a) gõ "an" vào ô tìm → chỉ còn hàng của em khớp, không gọi lại API; (b) chip điểm đạt có `data-status="pass"`, chưa đạt `data-status="fail"`; (c) bấm tiêu đề cột "Lớp" đổi thứ tự hàng; (d) "Xóa bài đã nộp" hiện "Sẽ xóa 12 bài" lấy từ `count` và chỉ gọi `DELETE` sau khi xác nhận; (e) nút tải lại của khối "Bài hoàn thành" không làm mất bảng "Kết quả làm bài"; (f) `BarChart` với `value` lớn nhất 10 vẽ cột cao nhất bằng chiều cao tối đa và cột `0` có chiều cao 0 (`data-testid="bar"` kiểm `height`).
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt**.
- [ ] **Step 4: Chạy** → PASS; xem bằng mắt với dữ liệu nhập thật.
- [ ] **Step 5: Commit** `feat: giao diện kết quả và dashboard`.

### Task 8: Thống kê Số tiết dạy và Số lượng học sinh (quy tắc và API)

**Files:**
- Create: `packages/shared/src/stats.ts`, `supabase/functions/api/routes/stats.ts`
- Modify: `packages/shared/src/index.ts`, `supabase/functions/api/app.ts`
- Test: `packages/shared/test/stats.test.ts`, `supabase/tests/api/stats.test.ts`

**Interfaces:**
- Consumes: `isActive`, `normalizePeriods`, `versionFor`, `daySessions`, `SLOTS`, bảng `headcount_notes` (Task 3).
- CB-01 xác nhận nguồn ghi chú tháng là `stat/slhs_note_{lop}_{month} = {lop,month,v}`. NT-06 xuất `headcount-notes.json` giữ sourceKey; bộ nhập giai đoạn GV-09 ánh xạ lớp + month → headcount_notes.note = v, kiểm tra quyền và báo lớp không khớp; chạy lại không nhân đôi và không ghi đè ghi chú đã sửa ở hệ thống mới mà không báo xung đột.
- Produces (`@ic3/shared`):
  - `teachingGrid(input: { month: string; today: string; sessions: { day: string; className: string; slot: SlotCode | ''; periods: 1 | 2; makeUp: boolean }[]; versions: TimetableVersion[]; assume: boolean }): { weeks: { days: { date: string; cells: ({ className: string; makeUp: boolean } | null)[]; total: number }[]; total: number }[]; monthTotal: number }` — cột là các ngày Thứ Hai–Thứ Sáu của tháng nhóm theo tuần; `cells` có 8 phần tử theo `SLOTS`; buổi 2 tiết điền cả tiết kế tiếp; tổng cộng `periods` của mọi buổi trong tháng **kể cả** buổi bù và buổi `slot = ''` (buổi `slot = ''` không hiện trong lưới nhưng vẫn cộng); khi `assume = true`, từ `today` trở đi (T2–T6) điền thêm theo `versionFor`/`daySessions`, bỏ qua tiết đã có buổi của cùng lớp cùng ngày (buổi `slot = ''` của lớp nào coi như phủ cả ngày của lớp đó) và cộng vào tổng nhưng không đánh dấu khác.
  - `headcountReport(input: { month: string; classes: { id: string; name: string; students: { periods: Period[] }[] }[]; notes: Record<string, string> }): { rows: { classId: string; className: string; initial: number; current: number; delta: number; reasons: string[]; note: string }[]; total: { initial: number; current: number; delta: number } }` — `initial` = số em đang học vào ngày cuối tháng trước, `current` = vào ngày cuối tháng; lý do mỗi sự kiện một dòng, gộp theo (loại, ngày): `+2 bổ sung 12/10`, `-1 nghỉ học 01/10`, `+1 học lại 25/10`; giai đoạn học **đầu tiên** bắt đầu trong tháng = bổ sung, các giai đoạn sau = học lại, `off` rơi trong tháng = nghỉ học; sắp lý do theo ngày.
- Produces (API): GET /api/teacher/stats/teaching/source?month=yyyy-mm trả input teachingGrid, GET /api/teacher/stats/headcount/source?month=yyyy-mm trả input headcountReport (chỉ dữ liệu lớp giáo viên); client gọi shared để tính. PUT /api/teacher/stats/headcount-note {classId,month,note} ghi RPC, note rỗng xóa dòng. assume chỉ đổi tính toán client khi source đã cache, không gọi lại API.

- [ ] **Step 1: Test lỗi** — `stats.test.ts` (shared): `teachingGrid` với một buổi 2 tiết `S1` ngày thứ Hai → hai ô `S1`, `S2` có `className`, `total` ngày = 2; buổi bù có `makeUp: true` và vẫn cộng 2 tiết; buổi `slot ''` không có ô nhưng `monthTotal` tăng; `assume: true` với `today` giữa tháng điền thêm các ngày sau theo thời khóa biểu và **không** điền tiết đã có buổi; tháng không có buổi nào → `monthTotal = 0`, mọi `cells` là `null`. `headcountReport`: em có giai đoạn từ 12/10 → `+1 bổ sung 12/10`, hai em cùng ngày gộp `+2`; em nghỉ từ 01/10 → `-1 nghỉ học 01/10` và `current` giảm; em nghỉ rồi học lại 25/10 → có cả `nghỉ học` và `+1 học lại 25/10`; em nghỉ từ đúng ngày cuối tháng không tính vào `current`; lớp không có em → `initial = current = 0`. `stats.test.ts` (API): giáo viên chỉ thấy lớp của mình; `headcount-note` ghi rồi đọc lại; `month` sai định dạng → 400.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** (ngày so sánh bằng chuỗi; dựng ngày trong tháng bằng `Date.UTC`).
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: thống kê số tiết dạy và số lượng học sinh`.

### Task 9: Giao diện thống kê và xuất PDF

**Files:**
- Create: `apps/web/src/pages/teacher/TeachingHoursPage.tsx`, `apps/web/src/pages/teacher/HeadcountPage.tsx`, `apps/web/src/lib/printPage.ts`
- Modify: `apps/web/src/App.tsx`, `TeacherLayout.tsx` (nhóm Thống kê – Báo cáo)
- Test: `apps/web/src/pages/teacher/TeachingHoursPage.test.tsx`, `apps/web/src/pages/teacher/HeadcountPage.test.tsx`

**Interfaces:**
- Consumes: API Task 8.
- Produces: `printPage(title: string): void` (mở cửa sổ in A4 ngang rồi `window.print()`; trình duyệt chặn cửa sổ mới thì `alert('Trình duyệt đang chặn cửa sổ in, hãy cho phép rồi thử lại')`); `TeachingHoursPage` (chọn tháng từ tháng hiện tại lùi về 9/2026; bảng cột ngày nhóm theo tuần ghi đủ `dd/mm/yyyy`, hàng tiết 1–8, ô là tên lớp, buổi bù có nhãn "Bù"; chân bảng 3 hàng Số tiết (Ngày), (Tuần), (Tháng); ô tick "Giả định cho cả tháng" tính lại từ source đã cache khi đổi; nút "Xuất PDF"); `HeadcountPage` (bảng mỗi tháng: Lớp, Ban đầu, Hiện tại, Tăng/Giảm tô xanh lá/đỏ/xanh dương khi 0, Lý do, hàng TỔNG; ô ghi chú dưới Lý do lưu khi rời ô hoặc Enter; "Xuất PDF" in ghi chú thành chữ).

- [ ] **Step 1: Test lỗi** — (a) đổi ô tick "Giả định cho cả tháng" tính lại teachingGrid với assume=true từ source cache, không gọi lại API; (b) ô buổi bù hiện nhãn "Bù"; (c) chân bảng có đủ ba hàng tổng; (d) `Tăng/Giảm` của lớp giảm có `data-trend="down"`, tăng `up`, bằng 0 `zero`; (e) rời ô ghi chú gọi `PUT headcount-note` đúng `classId`, `month`, `note`; (f) `printPage` khi `window.open` trả `null` gọi `alert` với đúng câu thông báo.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** (CSS in riêng `@media print`, bỏ menu và nút).
- [ ] **Step 4: Chạy** toàn bộ `npm test` ở cả các bộ web/API/shared và RPC local → PASS; so sánh bằng mắt số tiết và sĩ số tháng này với báo cáo hiện tại của Trang giáo viên cũ.
- [ ] **Step 5: Commit** `feat: giao diện thống kê và xuất PDF`.
