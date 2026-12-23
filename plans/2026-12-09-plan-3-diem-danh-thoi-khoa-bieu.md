# IC3 Plan 3 — Điểm danh và thời khóa biểu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên điểm danh từng lớp (có mặt/vắng/nghỉ học/học lại/bổ sung/học bù), quản lý thời khóa biểu và giờ ra vào lớp; học sinh chỉ thấy tên các em được phép đăng nhập hôm nay; trang giáo viên tự chọn lớp theo giờ.

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md` (cần Kế hoạch 1–2 đã xong). Quy tắc nghiệp vụ gốc: Project `docs/05-diem-danh.md` và mục 8 của `docs/04-trang-giao-vien.md`; các nguồn docs này chưa có trong thư mục hiện tại. Xem thêm [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

## Global Constraints

- TypeScript `strict`; thông báo cho người dùng bằng tiếng Việt; ngày là chuỗi `yyyy-mm-dd` (múi giờ `Asia/Ho_Chi_Minh`).
- Chỉ ghi điểm danh cho hôm nay hoặc ngày trước đó theo `Asia/Ho_Chi_Minh`; giao diện giới hạn ngày, API và DB tự kiểm tra ngày server. Không tự xóa buổi tương lai đã có trong dữ liệu cũ.
- Tiết: `S1..S5` (sáng), `C1..C3` (chiều), hoặc rỗng `''`. Số tiết một buổi `periods` ∈ {1, 2}; buổi 2 tiết không bắt đầu ở `S5` hoặc `C3`; hai buổi cùng lớp cùng ngày không được chồng tiết.
- Mỗi em có ba trạng thái trong buổi: **Có mặt** (mặc định), **Vắng**, **Nghỉ học**. Không có "đến muộn".
- Em đang học vào ngày D khi có giai đoạn `from <= D` (hoặc `from` rỗng) và (`off` rỗng hoặc `D < off`). Em không có giai đoạn nào = học từ đầu, chưa nghỉ. "Nghỉ học 30/09" = bắt đầu nghỉ **từ** 30/09.
- Buổi bù (`makeUpFor`): ngày bù bắt buộc và trước ngày học bù; danh sách em tính theo **ngày được bù**; không có "Nghỉ học" ở buổi bù; buổi bù **được tính** vào số tiết lớp đã học.
- Thêm học sinh trực tiếp từ Điểm danh: ngày vào học lấy theo **ngày đang điểm danh**, giữ nguyên xuyên các lô và retry (chủ dự án xác nhận 23/12/2026).
- Đăng nhập theo điểm danh (cờ classes.locked): bật thì không cần PIN, lớp phải được điểm danh hôm nay và chỉ học sinh có mặt hợp lệ được vào. Tắt thì bắt buộc đúng PIN, không yêu cầu đã điểm danh. Công tắc PIN trong Cấu hình chung được bỏ theo xác nhận chủ dự án 23/12/2026.
- Giáo viên chỉ đọc/ghi điểm danh, thời khóa biểu của lớp mình phụ trách; thời khóa biểu thuộc từng giáo viên, giờ ra vào lớp thuộc từng trường.
- Giai đoạn thử nghiệm: không viết hàm sửa dữ liệu cũ.

## Review Focus

- Em nghỉ học rồi học lại 3–4 lần trong học kỳ: danh sách đăng nhập và bảng điểm danh đúng cho từng ngày, giai đoạn không chồng nhau.
- Lớp khóa, hôm nay có hai buổi (một buổi thiếu tiết): danh sách theo buổi có tiết muộn nhất; thiếu tiết thì theo giờ lưu.
- Buổi bù: danh sách theo ngày được bù, không có "Nghỉ học", có tính vào số tiết.
- "Bổ sung" lùi ngày: em bị ghi Vắng ở mọi buổi đã lưu từ ngày đó đến trước ngày thật sự đi học; không đụng buổi sau; lưu hai lần không nhân đôi.
- Buổi trùng tiết, 2 tiết bắt đầu ở `S5`/`C3`, ngày bù sau ngày học bù: bị từ chối với thông báo tiếng Việt.
- Nhập dữ liệu cũ: tên trong danh sách vắng không khớp học sinh nào được báo lại (không bỏ im lặng); chạy lại không nhân đôi buổi hay giai đoạn.
- Giáo viên A sửa điểm danh hoặc thời khóa biểu của giáo viên B: 403.

---

### Task 1: Quy tắc điểm danh và thời khóa biểu dùng chung

**Files:**
- Create: `packages/shared/package.json` (tên `@ic3/shared`), `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/periods.ts`, `packages/shared/src/roster.ts`, `packages/shared/src/timetable.ts`
- Modify: package.json gốc, apps/web/package.json và supabase/functions/deno.json để cùng dùng @ic3/shared; package shared đã có từ Plan 0 thì bổ sung module, không tạo lại workspace.
- Test: `packages/shared/test/periods.test.ts`, `roster.test.ts`, `timetable.test.ts`

**Interfaces:**
- Produces (`@ic3/shared`):
  - `type Period = { from: string | null; off: string | null }`
  - `type SlotCode = 'S1'|'S2'|'S3'|'S4'|'S5'|'C1'|'C2'|'C3'` và `SLOTS: readonly SlotCode[]` đúng thứ tự trên
  - `isActive(periods: Period[], day: string): boolean` (không có giai đoạn nào → `true`)
  - `attState(periods: Period[], day: string): { state: 'on' } | { state: 'off'; since: string } | { state: 'pre'; since: string }` — `pre` khi không giai đoạn nào có `from <= day` (kèm `from` sớm nhất); ngược lại không học thì `off` kèm `off` lớn nhất không sau `day`
  - `normalizePeriods(ps: Period[]): Period[]` (sắp xếp theo `from`, `null` trước; gộp giai đoạn chồng hoặc liền nhau, tức `off` của giai đoạn trước bằng hoặc sau `from` của giai đoạn sau)
  - `endPeriod(ps: Period[], day: string): Period[]` (đặt `off = day` cho giai đoạn đang học; ném `Error('Em này chưa đang học vào ngày đó')` nếu không đang học)
  - `startPeriod(ps: Period[], day: string): Period[]` (thêm `{ from: day, off: null }` rồi chuẩn hóa; ném `Error('Em này đang học vào ngày đó')` nếu đang học)
  - `type SessionLite = { n: number; slot: SlotCode | ''; periods: 1 | 2; makeUpFor: string | null; savedAt: number; absent: string[] }`
  - `type RosterStudent = { id: string; fullName: string; periods: Period[] }`
  - `rosterFor(input: { locked: boolean; today: string; students: RosterStudent[]; sessionsToday: SessionLite[] }): { status: 'open' | 'chua'; students: { id: string; fullName: string }[] }`
  - `validateSession(input: { day: string; slot: SlotCode | ''; periods: number; makeUpFor: string | null; others: { n: number; slot: SlotCode | ''; periods: 1 | 2 }[]; self: number }): string | null` (thông báo lỗi tiếng Việt hoặc `null`)
  - `type TimetableVersion = { name: string; from: string; cells: Record<'1'|'2'|'3'|'4'|'5', string[]> }` (mỗi mảng 8 ô theo `SLOTS`, ô là tên lớp hoặc `''`)
  - `versionFor(versions: TimetableVersion[], day: string): TimetableVersion | null` (phiên bản có `from` lớn nhất không sau `day`)
  - `daySessions(v: TimetableVersion, day: string): { cls: string; slot: SlotCode; periods: 1 | 2 }[]` (T2–T6; hai tiết liền nhau cùng buổi sáng/chiều và cùng lớp gộp thành một buổi 2 tiết)
  - `autoClassFor(versions: TimetableVersion[], times: string[], now: Date): string | null` (`times[i]` dạng `07h30-08h05`; tìm tiết mà giờ hiện tại nằm trong khoảng đó, chọn lớp của tiết đó theo thời khóa biểu áp dụng cho ngày hôm nay; ngoài giờ hoặc cuối tuần → `null`)

- [ ] **Step 1: Viết test lỗi**
  - `periods.test.ts`: `isActive([], '2026-10-01') === true`; `[{from:'2026-10-05',off:null}]` → `false` ngày `2026-10-01`, `true` ngày `2026-10-05`; `[{from:null,off:'2026-09-30'}]` → ngày `2026-09-30` là `false` và ngày `2026-09-29` là `true`; `attState` trả `pre` kèm `since:'2026-10-05'`, rồi `off` kèm `since:'2026-09-30'`; nghỉ–học lại–nghỉ–học lại (4 giai đoạn) vẫn đúng từng ngày; `normalizePeriods` gộp `[{from:null,off:'2026-10-01'},{from:'2026-10-01',off:null}]` thành một giai đoạn `{from:null,off:null}`; `endPeriod` ném lỗi khi em chưa học; `startPeriod` ném lỗi khi em đang học.
  - `roster.test.ts`: khóa tắt → mọi em đang học, kể cả em vắng; khóa bật, không buổi nào → `{ status: 'chua', students: [] }`; hai buổi `S1` và `S4` → lấy buổi `S4`; hai buổi mà một buổi `slot ''` → lấy buổi lưu muộn hơn; buổi bù `makeUpFor: '2026-10-01'` → em vào học sau `2026-10-01` không có trong danh sách và em nghỉ từ `2026-10-01` cũng không có; em vắng trong buổi được chọn không có trong danh sách.
  - `validateSession`: buổi 2 tiết bắt đầu `S5` → lỗi; `C3` → lỗi; trùng tiết với buổi khác cùng ngày (kể cả buổi 2 tiết phủ tiết kế tiếp) → lỗi; `makeUpFor` bằng hoặc sau `day` → lỗi; hợp lệ → `null`.
  - `timetable.test.ts`: `versionFor` chọn đúng phiên bản theo ngày và `null` khi ngày trước phiên bản đầu; `daySessions` gộp `S1`+`S2` cùng lớp thành `periods: 2` nhưng `S2`+`S3` (ngăn giữa hai tiết bất kỳ khác buổi) vẫn hợp lệ theo quy tắc cùng buổi; `autoClassFor` với `times[0] = '07h30-08h05'` lúc `07:40` thứ Hai trả lớp ở `S1`; `12:00` hoặc Chủ nhật trả `null`.
- [ ] **Step 2: Chạy** `npm -w packages/shared test` → FAIL.
- [ ] **Step 3: Cài đặt** như chữ ký trên (ngày so sánh bằng chuỗi `yyyy-mm-dd` theo thứ tự từ điển; thứ trong tuần tính bằng `Date.UTC` từ chuỗi ngày, không phụ thuộc múi giờ máy).
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: quy tắc điểm danh và thời khóa biểu dùng chung`.

### Task 2: Lược đồ và nhập dữ liệu điểm danh, thời khóa biểu

**Files:**
- Create: `supabase/migrations/20261215000400_attendance.sql`, `tools/import/importAttendance.ts`
- Modify: `legacy/ExportAll.gs` (xuất thêm `per`, `khoa` trong `classes.json`; `att.json`, `tkb.json`, `tgr.json`), `tools/import/importLegacy.ts` (gọi `importAttendance`)
- Test: `supabase/tests/api/importAttendance.test.ts`

**Interfaces:**
- Consumes: `normName` (Kế hoạch 1), `normalizePeriods`.
- Đối chiếu CB-01: `classes.json` là tên tệp thống nhất (không phải cls.json), giữ `per[].g` để nhập ghi chú học sinh ở NT-08. `att.t` là epoch milliseconds. Xuất meta/tkb và meta/tgr nguyên trạng; khi thiếu tài liệu, ghi rõ fallback TKB_DEF/TGR_DEF của mã nguồn để không đánh mất lịch mà giao diện cũ đang hiển thị. Theo quyết định ngày 15/12/2026, chức năng lập/duyệt lịch học bù `meta/lhb` **Pending (PEND-01)**, chờ hệ thống ổn định và chủ dự án cập nhật rule. Chỉ giữ bản xuất nguồn để đối chiếu; chưa nhập thành lịch hiệu lực hoặc làm UI/tính toán thay lịch thường. `att.bu` của buổi điểm danh đã có vẫn được bảo toàn theo hợp đồng bên dưới.
- Nếu tên nguồn khớp nhiều học sinh A/B/C trong cùng lớp, đưa dữ liệu vào báo cáo đối chiếu thay vì chọn em đầu tiên. Giữ thứ tự nguồn để hậu tố không đổi sau khi sắp xếp giao diện hoặc nhập lại.
- Produces:
  - Migration 004: **tái sử dụng** enrollment_periods/attendance_sessions/attendance_marks đã tạo sớm tại migration 00117 cho quản lý thiết yếu, không tạo trùng hoặc đánh DD-02 hoàn tất chỉ vì có bảng. Bổ sung `timetable_versions(id, owner_id → users, name text, from_date date, cells jsonb not null, unique(owner_id, from_date))`; `school_period_times(school_id → schools primary key, times jsonb not null)` (mảng 8 chuỗi). Các trường bảng đã có giữ đúng hợp đồng nguồn; import/API/quyền buổi điểm danh tiếp tục tại DD-02 trở đi.
  - `importAttendance(pool, dir, opts: { teacherUsername: string }): Promise<{ periods: number; sessions: number; marks: number; timetables: number; unmatchedNames: string[] }>`. Ánh xạ: `cls.per[].p[]` → `enrollment_periods` (`f: ''` → `from_date` rỗng; `o: ''` → `off_date` rỗng); `att.vang` → `marks 'absent'`, `att.bo` → `marks 'unknown'`; `att.so` → `periods`; `att.tiet` → `slot`; `att.bu` → `make_up_for`; `att.src` → `source`; `att.t` → `saved_at`; `cls.khoa` → `classes.locked` (không có trường = `true`); `meta/tkb`.`list` → `timetable_versions` của `teacherUsername`; `meta/tgr`.`t` → `school_period_times` của trường của giáo viên đó. Tên trong `vang`/`bo`/`per` so khớp bằng `normName` trong cùng lớp; không khớp thì vào `unmatchedNames`.

- [ ] **Step 1: Test lỗi** — fixture `att.json`, `cls.json` (có `per`, `khoa`), `tkb.json`, `tgr.json`: (a) số liệu báo cáo đúng; (b) em có hai giai đoạn (nghỉ rồi học lại) có hai dòng `enrollment_periods`; (c) `locked = false` đúng với `khoa: false`, và mặc định `true` khi thiếu; (d) tên lạ trong `vang` nằm trong `unmatchedNames` và không có `marks`; (e) chạy lần hai: số dòng mọi bảng không đổi; (f) `school_period_times.times` có 8 phần tử.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** migration, bộ nhập (`insert … on conflict do nothing` hoặc `do update` theo khóa duy nhất; giai đoạn cũ của lớp xóa rồi ghi lại trong cùng giao dịch để chạy lại không nhân đôi) và mở rộng `ExportAll.gs`.
- [ ] **Step 4: Chạy** → PASS; xuất và nhập thật, đối chiếu số buổi và số giai đoạn với Firebase; ghi lại tên không khớp để xử lý.
- [ ] **Step 5: Commit** `feat: lược đồ và nhập dữ liệu điểm danh, thời khóa biểu`.

### Task 3: Danh sách học sinh đăng nhập theo điểm danh

**Files:**
- Create: `supabase/functions/api/lib/ownsClass.ts`, `supabase/functions/api/routes/classLock.ts`
- Modify: `supabase/functions/api/routes/studentAuth.ts` (đổi `GET /api/public/classes/:classId/students`), `apps/web/src/pages/student/LoginPage.tsx`, `supabase/tests/api/studentAuth.test.ts`, `apps/web/src/pages/student/LoginPage.test.tsx`
- Test: `supabase/tests/api/roster.test.ts`

**Interfaces:**
- Consumes: `rosterFor` (Task 1), `vnToday` (Kế hoạch 2).
- Produces:
  - `assertTeacherOwnsClass(pool: Pool, teacherId: string, classId: string): Promise<void>` (ném lỗi có `statusCode = 403`; lớp không tồn tại → 404) — dùng cho mọi route lớp của giáo viên từ đây.
  - `GET /api/public/classes/:classId/students` → **đổi dạng** thành `{ status: 'open' | 'chua'; students: { id: string; fullName: string }[] }` (trước là mảng); không lộ ghi chú/PIN.
  - `PUT /api/teacher/classes/:classId/lock {locked: boolean}` → 204 (giáo viên chủ lớp).
  - Giao diện đăng nhập học sinh: `status = 'chua'` → khóa ô chọn tên và hiện "Lớp chưa được điểm danh hôm nay. Hãy báo giáo viên."; liên kết "↻ Tải lại danh sách" gọi lại API.

- [ ] **Step 1: Test lỗi** — `roster.test.ts` với dữ liệu thật trong CSDL thử: (a) lớp khóa bật chưa điểm danh → `chua`; (b) sau khi chèn một buổi hôm nay có em vắng → em đó biến mất khỏi danh sách; (c) tắt khóa → mọi em đang học xuất hiện kể cả em vắng; (d) em đã nghỉ (`off_date` hôm qua) không xuất hiện ở cả hai chế độ; (e) giáo viên khác đặt `lock` → 403. Cập nhật `studentAuth.test.ts` và `LoginPage.test.tsx` theo dạng trả về mới; thêm test giao diện: `status: 'chua'` → thấy câu thông báo và ô chọn tên `disabled`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** đọc học sinh, giai đoạn và buổi hôm nay (hai truy vấn gộp theo `class_id`) rồi gọi `rosterFor`.
- [ ] **Step 4: Chạy** `npm test` ở API và web → PASS.
- [ ] **Step 5: Commit** `feat: danh sách đăng nhập theo điểm danh`.

### Task 4: API điểm danh của giáo viên

**Files:**
- Create: `supabase/functions/api/routes/attendance.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/attendance.test.ts`

**Interfaces:**
- Consumes: `assertTeacherOwnsClass`, `validateSession`, `endPeriod`, `startPeriod`, `normalizePeriods`, `isActive`.
- Produces:
  - `GET /api/teacher/classes/:classId/attendance` → `{ locked: boolean; students: { id: string; fullName: string; periods: Period[] }[]; sessions: { id: string; day: string; n: number; slot: SlotCode | ''; periods: 1 | 2; makeUpFor: string | null; absent: string[]; unknown: string[]; source: 'web' | 'import'; savedAt: number }[] }` (`absent`/`unknown` là `studentId`; buổi sắp theo `day`, `n`).
  - `PUT /api/teacher/classes/:classId/attendance` body `{ day: string; n: number; slot: SlotCode | ''; periods: 1 | 2; makeUpFor: string | null; absent: string[]; off: string[]; supplement: { studentId: string; from: string }[] }` → `{ n: number; sessions: <như GET> }`. `n = 0` là buổi mới (số thứ tự kế tiếp trong ngày), `n > 0` sửa buổi đó. Trong **một giao dịch**: kiểm tra `validateSession` (lỗi → 400 với thông báo); ghi buổi và `attendance_marks` (`absent`; xóa `unknown` của em được điểm danh lại); với mỗi `off` gọi `endPeriod` tại `day` (400 nếu buổi bù có `off` không rỗng); với mỗi `supplement` lùi `from` của giai đoạn đầu tiên của em về `from` và thêm `absent` cho em ở mọi buổi đã lưu có `day >= from` và `day <` ngày bắt đầu học cũ.
  - `POST /api/teacher/classes/:classId/attendance/return {studentId: string; day: string}` → 204 (học lại từ `day`, dùng `startPeriod`); `DELETE /api/teacher/classes/:classId/attendance/:sessionId` → 204.

- [ ] **Step 1: Test lỗi** — `attendance.test.ts`: (a) lưu buổi mới rồi `GET` thấy đúng `absent`; (b) sửa buổi `n` → không tạo buổi thứ hai; (c) buổi 2 tiết bắt đầu `S5` → 400; buổi trùng tiết → 400; `makeUpFor` sau `day` → 400; (d) tick `off` cho một em → `GET` cho thấy `periods[0].off = day`; cho em đã nghỉ nghỉ lần nữa → 400; (e) `return` rồi nghỉ rồi `return` lần nữa → giai đoạn đúng, `isActive` đúng từng ngày; (f) `supplement`: em vào học muộn bổ sung từ ngày sớm hơn → `absent` ở các buổi cũ trong khoảng, buổi sau ngày thật không đổi, lưu hai lần không tạo trùng; (g) giáo viên khác → 403 ở cả bốn route; (h) xóa buổi → các `marks` của buổi cũng mất.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** trong giao dịch; số buổi mới `n = max(n) + 1` của `(class, day)`.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: API điểm danh`.

### Task 5: API thời khóa biểu và giờ ra vào lớp

**Files:**
- Create: `supabase/functions/api/routes/timetable.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/timetable.test.ts`

**Interfaces:**
- Consumes: `requireTeacher`, `TimetableVersion`.
- Produces:
  - `GET /api/teacher/timetable` → `{ versions: TimetableVersion[] }` (của giáo viên đang đăng nhập, sắp theo `from`); `PUT /api/teacher/timetable {versions: TimetableVersion[]}` → 204, thay toàn bộ trong một giao dịch; 400 nếu có hai phiên bản trùng `from`, `from` không phải ngày hợp lệ, hoặc `cells` không đủ 5 ngày × 8 ô chuỗi.
  - `GET /api/teacher/period-times` → `{ times: string[] }` (8 chuỗi; chưa có thì 8 chuỗi rỗng); `PUT /api/teacher/period-times {times: string[]}` → 204 (400 nếu không đủ 8 chuỗi).

- [ ] **Step 1: Test lỗi** — (a) `PUT` rồi `GET` trả đúng dữ liệu theo thứ tự `from`; (b) hai phiên bản trùng `from` → 400 và dữ liệu cũ không đổi; (c) `cells` thiếu ngày `'5'` → 400; (d) hai giáo viên có thời khóa biểu độc lập (A không thấy của B); (e) `period-times` `PUT` bảy chuỗi → 400; mặc định tám chuỗi rỗng; (f) chưa đăng nhập hoặc học sinh gọi → 401.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** route.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: API thời khóa biểu và giờ ra vào lớp`.

### Task 6: Khung trang giáo viên và màn hình điểm danh

**Files:**
- Create: `apps/web/src/pages/teacher/TeacherLayout.tsx`, `apps/web/src/pages/teacher/AttendancePage.tsx`, `apps/web/src/pages/teacher/attendance/AttendanceGrid.tsx`, `apps/web/src/pages/teacher/attendance/EditColumn.tsx`, `apps/web/src/lib/useAutoClass.ts`
- Modify: `apps/web/src/App.tsx` (các route trang giáo viên đặt trong `TeacherLayout`: `/giao-vien` Tổng quan, `/giao-vien/diem-danh`)
- Test: `apps/web/src/pages/teacher/AttendancePage.test.tsx`

**Interfaces:**
- Consumes: Task 4–5, `@ic3/shared`.
- Produces: `TeacherLayout` (thanh trên có logo, tên giáo viên và nút đăng xuất; menu trái thu gọn được, nhóm mở/đóng, các mục hiện có: Tổng quan, Điểm danh, Thời gian ra vào lớp, Thời khóa biểu); `useAutoClass(): string | null` (gọi API thời khóa biểu và giờ ra vào lớp rồi `autoClassFor`, dùng để chọn sẵn lớp lúc mở trang); `AttendancePage`: hàng trên có ô Ngày, Lớp, ô "Khóa danh sách"; bảng STT + Họ tên cố định bên trái, mỗi buổi đã lưu là một cột ("dd/mm" + số tiết + tiết, nhãn "Bù dd/mm"), ô `x` (có mặt), `v` nền đỏ nhạt (vắng), `–` (chưa vào học hoặc đã nghỉ); hàng gộp "Số tiết lớp đã học: N tiết" (tổng `periods` của mọi buổi kể cả buổi bù); cột cố định bên phải là buổi đang điểm danh có ô chọn Số tiết (1, 2), Tiết bắt đầu (`-`, S1..C3), ô Bù (kèm "Bù cho ngày"), mỗi em một ô tick "Có mặt" và nút "Nghỉ học"; em đã nghỉ hiện "Nghỉ từ dd/mm" và nút "Học lại"; em chưa vào học hiện "Vào học dd/mm" và ô "Bổ sung dd/mm"; bấm tiêu đề cột cũ để sửa buổi đó; thanh dưới có "Tất cả có mặt", "Xóa buổi này", "Lưu điểm danh" (nút "+ Thêm học sinh" thuộc Kế hoạch 4). Điện thoại: ẩn STT và tổng, tên rộng 150px.

- [ ] **Step 1: Test lỗi** — `fetch` giả với dữ liệu 3 em, 2 buổi (một buổi bù): (a) ô của em vắng có `data-cell="absent"` và em chưa vào học có `data-cell="none"`; (b) "Số tiết lớp đã học: 3 tiết" khi hai buổi có `periods` 2 và 1 (kể cả buổi bù); (c) bỏ tick một em rồi "Lưu điểm danh" → `PUT` có `absent` chứa đúng `studentId` đó; (d) bấm "Nghỉ học" của một em → `PUT` có `off` chứa em đó; (e) chọn "Bù" thì nút "Nghỉ học" biến mất; (f) lỗi 400 từ API hiện đúng thông báo tiếng Việt và không đóng cột đang sửa; (g) `useAutoClass` trả `'4.6'` khi `autoClassFor` trả `'4.6'` và lớp được chọn sẵn trong bộ chọn.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Table`, `Select`, `Checkbox`, `Button`, `Dialog` của shadcn; trạng thái từng em tính bằng `attState` của `@ic3/shared` (không viết lại quy tắc ở giao diện).
- [ ] **Step 4: Chạy** → PASS; xem bằng mắt với dữ liệu nhập thật: lớp có em nghỉ/học lại và buổi bù.
- [ ] **Step 5: Commit** `feat: màn hình điểm danh`.

### Task 7: Màn hình thời khóa biểu và giờ ra vào lớp

**Files:**
- Create: `apps/web/src/pages/teacher/TimetablePage.tsx`, `apps/web/src/pages/teacher/PeriodTimesPage.tsx`
- Modify: `apps/web/src/App.tsx` (route `/giao-vien/thoi-khoa-bieu`, `/giao-vien/gio-ra-vao`)
- Test: `apps/web/src/pages/teacher/TimetablePage.test.tsx`, `apps/web/src/pages/teacher/PeriodTimesPage.test.tsx`

**Interfaces:**
- Consumes: `GET/PUT /api/teacher/timetable`, `GET/PUT /api/teacher/period-times`, danh sách lớp của giáo viên (từ `GET /api/teacher/overview`, Kế hoạch 1).
- Produces: `TimetablePage`: nhiều phiên bản, mỗi phiên bản có tên và ngày bắt đầu áp dụng; lưới 8 tiết × Thứ Hai–Sáu; mỗi ô là **danh sách chọn lớp** của giáo viên cho phép nhập tên lớp tùy ý dài hơn 5 ký tự (không cắt ngắn), nút "+ Phiên bản mới (sao chép)", "Xóa phiên bản", chỉ có hiệu lực sau khi bấm "Lưu"; `PeriodTimesPage`: 8 ô chữ giờ vào–ra (ví dụ `07h30-08h05`) và nút "Lưu".

- [ ] **Step 1: Test lỗi** — (a) sao chép phiên bản tạo phiên bản mới có `from` khác và cùng `cells`; (b) chọn lớp `4.G3469` trong một ô rồi "Lưu" → `PUT` gửi đúng chuỗi đầy đủ (không bị cắt); (c) hai phiên bản trùng ngày áp dụng → không gọi `PUT`, hiện thông báo lỗi; (d) chưa bấm "Lưu" thì chưa có `PUT`; (e) `PeriodTimesPage` hiển thị 8 ô và `PUT` gửi mảng 8 chuỗi.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Select` có ô nhập (combobox) của shadcn.
- [ ] **Step 4: Chạy** toàn bộ `npm test` ở cả ba workspace → PASS; thử bằng tay: điểm danh một buổi, tắt khóa và bật khóa, vào trang đăng nhập học sinh kiểm tra danh sách.
- [ ] **Step 5: Commit** `feat: thời khóa biểu và giờ ra vào lớp`.
