# IC3 Plan 6 — Chế độ thi và các quy tắc bổ sung từ bản Apps Script Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans để làm từng Task. Các bước dùng ô `- [ ]`.

**Goal:** Đưa vào bản Node.js + PostgreSQL (1) **chế độ thi** (cảnh báo vi phạm, che bài bằng màn hình trắng, hủy và khóa bài), và (2) các **quy tắc sửa đổi** rút ra khi chạy bản Apps Script ngày 13–15/12/2026, để bản nâng cấp không lặp lại các lỗi đó.

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Thứ tự:** làm **sau Kế hoạch 5** (đã có Theo dõi kết quả và hỗ trợ AI để liên kết công tắc). Migration thi dùng số 007, sau 20261215000600_ai.sql. Phần B đưa các quy tắc nộp bài/đáp án vào Kế hoạch 1, 2, 4 từ đầu; phần nhập exam/vio chỉ chạy sau khi có migration 007.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md`; bổ sung và các điểm chưa chốt: [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

**Nguồn quy tắc gốc:** bản Apps Script đang chạy (`Code.gs`, `Index.html` của trang học sinh; `Code.gs`, `Index.html` của trang giáo viên), Project `docs/03-trang-hoc-sinh.md`, `docs/04-trang-giao-vien.md`.

## Quyết định đã chốt với chủ dự án

| # | Chủ đề | Quyết định |
|---|--------|-----------|
| 1 | Hành vi bị tính vi phạm | Nhấn chuột phải; rời trang làm bài (ẩn tab/mất focus); sao chép/dán/cắt/in/phím tắt (Ctrl+C/V/X/P/S/U, F12, Ctrl+Shift+I/J/C, PrintScreen); thoát toàn màn hình (**chỉ khi giáo viên bật bắt buộc toàn màn hình**) |
| 2 | Phạm vi cấu hình | **Một công tắc chung** cho cả trường (mọi lớp, mọi bài), như công tắc AI |
| 3 | Khi đạt số lần tối đa (giáo viên chọn) | `redo`: hủy và làm lại ngay (đề xáo lại); `lock`: hủy, khóa N phút rồi mới làm lại; `close`: hủy, không cho làm lại, chỉ có nút "Đóng bài thi" |
| 4 | Lưu trữ | PostgreSQL, theo học sinh + bài + ngày; giáo viên xem nhật ký trong "Theo dõi kết quả" |
| 5 | Toàn màn hình | Giáo viên chọn bắt buộc hay không |
| 6 | Cảnh báo | Màn hình **trắng phủ kín** bài làm + "Em đã vi phạm n/max lần…" + nút "Em đã hiểu (5)" bị khóa, đếm ngược về 0 (chỉ đếm khi trang đang hiển thị), hết đếm thì sáng lên để em tự bấm |
| 7 | Bài bị hủy | Ghi là một lần làm **"Bị hủy"**, **không có điểm** (`score = null`), **không tính** vào số lần đạt của nhiệm vụ |
| 8 | Giáo viên can thiệp | Nút **"Mở khóa"**: đặt lại số lần về 0 cho một học sinh ở một bài, giữ nhật ký |
| 9 | Liên kết AI | Bật thi tự tắt AI của trường; tắt thi khôi phục đúng trạng thái AI trước lúc bật, không luôn bật AI. API lời giải cũng phải chặn khi thi |
| 10 | Câu bắt buộc | Mặc định bắt buộc, giáo viên được bỏ chọn; câu bảng bắt buộc phải trả lời đủ từng dòng. Câu tùy chọn bỏ qua nhận 0 nhưng vẫn tính trong tổng điểm |
| 11 | Phiên bản đề | Giữ nguyên đề, đáp án, điểm và required của mỗi lượt như Kế hoạch 2; sửa/xóa câu gốc không đổi lượt đã bắt đầu |
| 12 | Ngày nhiệm vụ | Chỉ nhận bài mới trước 00:00 ngày kế tiếp theo giờ máy chủ Việt Nam; đúng hạn hoặc trễ dù 1 giây đều từ chối. Không nhận bù/đổi nhiệm vụ ngày mới. Gửi lại bài đã lưu đúng hạn chỉ đọc kết quả cũ |
| 13 | Tắt thi sau khi đã hủy bài | Giữ bài cũ cancelled và nhật ký; học sinh bắt đầu lượt mới với attemptId/seed mới và đáp án trống. Không khôi phục bài đã hủy để làm tiếp |

## Global Constraints

- TypeScript `strict`; thông báo tiếng Việt; thời gian khóa tính theo **giờ máy chủ** (trả `now` kèm phản hồi để máy học sinh tính lệch giờ).
- `max_violations` 1–20 (mặc định 3); `lock_minutes` 1–120 (mặc định 5); `action ∈ {redo, lock, close}`; giá trị ngoài khoảng bị cắt về khoảng hợp lệ, không báo lỗi.
- Chống trùng vi phạm ở **máy chủ**: hai sự kiện của cùng học sinh + bài cách nhau dưới **1,5 giây** chỉ tính một lần (trình duyệt cũng chống trùng 1,5 giây). Ghi vi phạm phải tuần tự theo từng học sinh + bài (khóa dòng `for update`).
- Lượt đã bị hủy thì máy chủ từ chối nộp 409 “Bài làm này đã bị hủy do vi phạm quy chế thi”, kể cả sau khi tắt thi, mở khóa hoặc bắt đầu lượt mới. Kiểm tra bản ghi cancelled theo attemptId, không chỉ exam_state hiện tại. Nộp thành công một lượt hợp lệ đặt lại số lần về 0.
- Khi thi còn bật, làm lại theo action=redo, lock đã hết hạn hoặc giáo viên mở khóa; close chưa mở khóa thì bị chặn. Khi thi tắt, học sinh được bắt đầu lượt luyện tập mới, không phải chờ lock/close cũ. Lượt mới có attemptId/seed mới và đáp án trống; bài cancelled cũ và exam_log giữ nguyên. Mọi lượt mới vẫn tuân thủ ngày nhiệm vụ và hạn nộp.
- `score = null` cho bài hủy. Mọi truy vấn đếm "đạt" và mọi thống kê điểm phải lọc `status = 'done'`. **Không** dùng 0 để biểu diễn bài hủy (0 có thể bị tính là đạt khi ngưỡng bằng 0).
- Chế độ thi tắt → mọi route vi phạm trả `{off: true}` và giao diện học sinh bỏ che chắn ngay.
- Bật thi và tắt/khôi phục AI phải trong cùng giao dịch theo trường. Chỉ chuyển off→on mới lưu trạng thái AI trước đó; lưu lại cấu hình khi đã on không được ghi đè trạng thái cần khôi phục. Trong lúc thi, PUT bật AI bị từ chối 409; API đọc AI trả 403. Khi tắt thi, khôi phục trạng thái cũ rồi xóa giá trị tạm. Xóa cache cấu hình máy chủ sau commit.
- Hạn nộp dùng chung Kế hoạch 2: hết ngày trả 410 ATTEMPT_EXPIRED, không ghi bài done và không chuyển nhiệm vụ. Giáo viên mở khóa hoặc hết thời gian lock không gia hạn lượt cũ sang ngày mới. Sự kiện vi phạm gửi bù phải giữ ngày/lượt gốc, không áp vào lượt mới.
- Giai đoạn thử nghiệm: không viết hàm sửa dữ liệu cũ.

## Review Focus

- Hai tab / hai máy của cùng một em báo vi phạm đồng thời: số lần đúng, không vượt `max` do đua nhau.
- Em đã `dead` mở tab khác gọi nộp bài: 409; bài hủy không biến thành bài đã nộp.
- Giáo viên tắt thi giữa chừng: lượt còn run tiếp tục đúng nháp hiện có; lượt đã cancelled giữ “Bị hủy” và yêu cầu bắt đầu lượt mới. Không khôi phục đáp án cũ vào lượt mới, không đổi cancelled thành done.
- `lock`: đồng hồ khóa dùng giờ máy chủ; đổi giờ máy học sinh không rút ngắn được khóa. Giáo viên mở khóa thì nút làm lại hiện trong ≤ 10 giây.
- Bài hủy không xuất hiện trong "số lần đạt", báo cáo điểm, hay danh sách "xem lại bài".
- Nút Google Lens trên thanh công cụ Chrome: xem **Task 4** — chỉ giảm được, không chặn tuyệt đối.

---

## PHẦN A — Chế độ thi

### Task 1: Dữ liệu và quy tắc thuần

**Files:**
- Create: `supabase/migrations/20261215000700_exam.sql`, `supabase/functions/api/lib/exam.ts`
- Test: `supabase/tests/api/exam.rules.test.ts`

**Interfaces:**
- Produces migration 007:
  - `exam_settings(school_id pk → schools, on boolean not null default false, max_violations int not null default 3, action text not null default 'redo' check (action in ('redo','lock','close')), lock_minutes int not null default 5, fullscreen boolean not null default false, updated_at timestamptz)`.
  - Thêm `exam_settings.ai_enabled_before_exam boolean null`. Giữ trạng thái này trong CSDL để khôi phục đúng sau khi API khởi động lại; `schools.ai_enabled` là trạng thái AI hiệu lực trong lúc thi.
  - `exam_state(student_id → students, topic_id → topics, day date, count int not null default 0, state text not null default 'run' check (state in ('run','dead')), lock_until timestamptz null, primary key (student_id, topic_id, day))`.
  - exam_log(id bigserial pk, attempt_id → attempts, event_id uuid unique, student_id, topic_id, day date, kind check in ('chuot_phai','roi_trang','toan_man_hinh','phim_tat'), at timestamptz not null default now()); chỉ mục (day, student_id). Dữ liệu log cũ được phép attempt_id/event_id null nếu nguồn không có; sự kiện mới phải có cả hai, không bịa định danh lượt lịch sử.
  - `alter table submissions add column status text not null default 'done' check (status in ('done','cancelled'))`; `score` và `passed` vốn cho phép null.
- Produces `exam.ts`: `clampSettings(raw): Settings`; `applyViolation(state, settings, kind, now, lastAt): { state, deduped: boolean, becameDead: boolean }` (thuần, không đụng DB); `canRedo(state, settings, now): boolean`.

- [ ] **Step 1: Test lỗi** — `exam.rules.test.ts`: (a) `clampSettings({max:0,lockMin:999,action:'x'})` → `max 1`, `lockMin 120`, `action 'redo'`; (b) hai vi phạm cách 1000 ms → `deduped`, count không tăng; cách 2000 ms → tăng; (c) đủ `max` → `state 'dead'`, `becameDead true`, `lock_until = now + lockMin phút` chỉ khi `action = lock`; (d) `canRedo`: `redo` luôn true khi dead; `lock` false trước hạn, true sau hạn; `close` luôn false; (e) state đã dead thì `applyViolation` không đổi gì.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** migration và `exam.ts`.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: dữ liệu và quy tắc chế độ thi`.

### Task 2: API học sinh và giáo viên

**Files:**
- Create: `supabase/functions/api/routes/studentExam.ts`, `supabase/functions/api/routes/teacherExam.ts`
- Modify: `supabase/functions/api/app.ts`, `supabase/functions/api/routes/studentAttempts.ts` (chặn nộp khi dead, đặt lại count khi nộp được), `supabase/functions/api/routes/studentQuiz.ts` (trả `exam` trong phản hồi khởi động; `start` từ chối khi dead chưa được làm lại)
- Test: `supabase/tests/api/exam.api.test.ts`

**Interfaces:**
- Produces:
  - GET /api/student/exam tương thích được cung cấp từ runtime công khai của trường theo Plan 0; Pages cache tối đa 5 giây, client hỏi mỗi 60 giây khi đang hiển thị và khi focus. RPC nghiệp vụ luôn đọc cấu hình thật; cache không quyết định quyền.
  - `GET /api/student/exam/state?topicId=` → `{ off:true }` hoặc `{ count, max, state, lockUntil, action, now }`.
  - POST /api/student/exam/violation {eventId, attemptId, topicId, kind} → như state. RPC xác minh phiên và lượt, khóa cùng attempt như submit, lấy ngày/nhiệm vụ từ attempts; dedupe eventId trước rồi áp khoảng 1,5 giây. Nếu lượt đã done/cancelled/expired không hủy lại hoặc áp vào lượt mới. Nếu becameDead, ghi submissions cancelled với score/passed null, đổi attempts cancelled và xóa đúng nháp trong cùng giao dịch. Lượt canceled cũ không phụ thuộc trạng thái của bản nháp hiện tại.
  - `POST /api/student/exam/redo {topicId}` → `{ok:true}` hoặc 409 (`"Bài đang bị khóa…"` / `"Bài thi này đã đóng…"`); khi cho phép: `count = 0`, `state = 'run'`, `lock_until = null`, xóa bản nháp (lần `start` kế tiếp tạo `seed` mới → đề xáo lại).
  - Khi thi tắt, start không khôi phục lượt cancelled và không bị chặn bởi lock/close cũ: tạo lượt mới, đặt count=0/state=run/lock_until=null trong giao dịch, giữ nguyên submissions cancelled và exam_log. Nếu nháp vẫn run thì tiếp tục nháp đó. API nộp luôn kiểm tra trạng thái của chính attemptId, kể cả trường hợp đọc lại bản ghi đã có: cancelled trả 409, chỉ done mới trả lại điểm. Sự kiện hoặc bài chờ gửi của lượt cũ không tác động lượt mới.
  - `GET/PUT /api/teacher/exam` — đọc/ghi `exam_settings` của trường (qua `clampSettings`).
  - PUT cấu hình thi khóa dòng trường và cấu hình thi; off→on lưu `schools.ai_enabled` vào `ai_enabled_before_exam`, đặt AI false; on→off khôi phục giá trị đã lưu, xóa giá trị tạm. PUT lặp cùng trạng thái không thay giá trị trước thi. Điều chỉnh route AI Kế hoạch 5 để không cho bật AI khi đang thi và trả 403 cho API học sinh ngay cả khi ai_enabled bị đặt sai ngoài ứng dụng.
  - `GET /api/teacher/exam/violations?day=&classId=` → `[{ studentId, name, classId, topicId, count, state, lockUntil, log: [{kind, at}] }]` (chỉ những em có `count > 0` hoặc có log).
  - `POST /api/teacher/exam/reset {studentId, topicId, day}` → đặt `count 0`, `state 'run'`, `lock_until null`, **giữ `exam_log`**; kiểm tra quyền giáo viên với lớp của em (403 nếu sai).

- [ ] **Step 1: Test lỗi** — `exam.api.test.ts` (bật chế độ thi `max 2, action lock, lockMinutes 5`): (a) vi phạm 1 → `count 1, run`; gọi lại trong 1 giây → vẫn 1; (b) vi phạm 2 (cách ≥ 2 giây) → `dead`, có đúng **một** dòng `submissions` `status 'cancelled'`, bản nháp bị xóa; (c) 5 yêu cầu song song khi `count = max-1` → đúng một dòng cancelled, `count = max`; (d) nộp bài khi dead → 409; (e) `redo` trước hạn khóa → 409, sau hạn (đặt `lock_until` quá khứ) → 200, `start` trả `seed` khác lần trước; (f) `action close`: `redo` luôn 409 cho đến khi giáo viên `reset`; (g) giáo viên B gọi `reset` cho học sinh lớp giáo viên A → 403; (h) tắt chế độ thi → `state` và `violation` trả `{off:true}`, không ghi gì; (i) bài cancelled không tính vào `ok` của nhiệm vụ và không có trong API xem lại bài.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** các route; mọi thay đổi trạng thái chạy trong một giao dịch.
- [ ] **Bổ sung test liên kết AI:** (a) AI bật→bật thi→AI tắt→tắt thi→AI bật; (b) AI vốn tắt→bật/tắt thi→AI vẫn tắt; (c) lưu cấu hình thi nhiều lần không ghi đè trạng thái cần khôi phục; (d) khởi động lại API giữa lúc thi vẫn khôi phục đúng; (e) gọi bật AI khi thi→409, gọi lời giải→403; (f) thao tác ở trường A không đổi AI trường B.
- [ ] **Bổ sung test tắt thi sau hủy:** với cả redo/lock/close, sau khi bị hủy rồi tắt thi, start tạo attemptId/seed mới và answers rỗng; bài cũ vẫn cancelled, score/passed null, log còn nguyên. Gửi lại attemptId cũ sau tắt thi, sau reset và sau tạo lượt mới vẫn 409, không biến thành done/không tăng số lần đạt. Lượt chưa bị hủy thì tắt thi không đổi attemptId, seed, đáp án hoặc snapshot. Bật thi lại không phục hồi bài cancelled cũ.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: API chế độ thi`.

### Task 3: Bộ bảo vệ ở trình duyệt học sinh

**Files:**
- Create: `apps/web/src/lib/examGuard.ts`, `apps/web/src/components/ExamOverlay.tsx`
- Modify: trang làm bài (gắn guard khi `exam.on` và đang ở màn làm bài, không phải màn xem lại/kết quả)
- Test: `apps/web/src/lib/examGuard.test.ts`

**Interfaces:**
- Produces:
  - `examGuard.ts`: máy trạng thái thuần `{ phase: 'idle'|'busy'|'warn'|'dead'|'gate' }` + hàm `reduce(state, event)`; lớp gắn sự kiện: `contextmenu` (chặn mặc định), `visibilitychange` (ẩn), `blur`, `copy/cut/paste`, `beforeprint`, `keydown` (chặn mặc định các phím trong Quyết định #1), `keyup PrintScreen`, `fullscreenchange` + `resize` (thoát toàn màn hình **chỉ khi** `fullscreen` bắt buộc và trước đó đang toàn màn hình). Phát hiện toàn màn hình: `document.fullscreenElement` hoặc kích thước cửa sổ ≥ kích thước màn hình − 4 px.
  - Chống trùng 1,5 giây ở trình duyệt; khi gọi máy chủ lỗi: thử lại 1 lần sau 1,5 giây, vẫn lỗi thì đếm tạm trên máy và **lưu hàng đợi vào `localStorage`, gửi bù khi có mạng** (cải tiến so với bản Apps Script chỉ đếm tạm).
  - `ExamOverlay`: lớp trắng `position: fixed; inset: 0; z-index` cao nhất; màn "Đang ghi nhận…", màn cảnh báo (nút "Em đã hiểu (5)" khóa, đếm ngược chỉ khi `!document.hidden`), màn bài bị hủy theo `action` (`redo`: nút "Làm lại bài thi"; `lock`: đồng hồ `mm:ss` rồi nút làm lại; `close`: nút "Đóng bài thi"), màn cổng toàn màn hình ("Vào làm bài (toàn màn hình)", tự đóng khi vào được toàn màn hình, có dòng hướng dẫn F11 nếu trình duyệt từ chối). Màn `lock` và `close` hỏi `state` mỗi 10 giây để biết giáo viên đã mở khóa.
  - Khi `exam.on` và đang làm bài: CSS `user-select: none` cho khu vực làm bài.

- [ ] **Step 1: Test lỗi** — `examGuard.test.ts` (vitest, máy trạng thái thuần): (a) sự kiện `violation` khi `idle` → `busy`, phản hồi máy chủ `count<max` → `warn`, `count=max` → `dead`; (b) hai sự kiện cách 1 giây → bỏ qua sự kiện sau; (c) `off:true` từ máy chủ → về `idle`, gỡ lớp phủ; (d) `warn` hết 5 giây → nút bật; bấm → `idle` (hoặc `gate` nếu bắt buộc toàn màn hình mà chưa toàn màn hình); (e) thoát toàn màn hình khi `fullscreen=false` → **không** tính vi phạm; (f) hàng đợi lỗi mạng được gửi bù đúng thứ tự khi có mạng.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** `examGuard.ts` và `ExamOverlay`; nút "Làm lại" gọi `redo` rồi `start` (đề xáo lại, `attemptId` mới).
- [ ] **Bổ sung UI/test:** off:true gỡ guard/lớp phủ thi; nếu lượt đang hiển thị đã bị hủy thì trang giữ thông báo “Bài trước đã bị hủy” và nút “Bắt đầu lượt mới”, không cho tiếp tục đáp án cũ. Bấm nút gọi start tạo lượt mới và xóa lựa chọn trên giao diện. Nếu lượt còn run thì giữ nháp và tiếp tục. Hàng đợi gặp 409 của lượt cancelled giữ dữ liệu lỗi để đối chiếu, không gửi lại dưới attemptId mới.
- [ ] **Step 4: Chạy** → PASS. Kiểm bằng tay: Chrome thật (chuột phải, Alt+Tab, Ctrl+C, F12, thoát toàn màn hình).
- [ ] **Step 5: Commit** `feat: bộ bảo vệ chế độ thi ở trình duyệt`.

### Task 4: Che nội dung trước khi trình duyệt chụp (Google Lens)

**Files:**
- Modify: `apps/web/src/lib/examGuard.ts`
- Test: bổ sung `examGuard.test.ts`

**Bối cảnh (đã đo trên bản Apps Script):** nút Google Lens trên thanh công cụ Chrome chụp trang **trước khi** mã trang kịp chạy; lớp phủ trắng không cứu được ảnh đã chụp. Cách đã **có hiệu quả** ở bản Apps Script (chủ dự án xác nhận 14/12/2026): **che nội dung ngay khi con trỏ rời mép trên của trang hoặc cửa sổ mất focus**, không đợi máy chủ trả lời.

**Interfaces:**
- Produces: lớp CSS `exh` gắn vào `body`: `body.exh > *:not(#exam-overlay) { visibility: hidden !important }`. Bật khi `mouseleave` của `documentElement` với `clientY <= 0`, khi `blur`, khi `visibilitychange` ẩn; tắt khi `mouseenter`, `focus`, hoặc trang hiện lại. Chỉ hoạt động khi chế độ thi bật và đang ở màn làm bài. **Không** tính vi phạm riêng (vi phạm vẫn do các sự kiện ở Task 3).
- Giới hạn đã biết (ghi lại trong README vận hành): chỉ có tác dụng nếu trình duyệt báo sự kiện trước lúc chụp; không chặn được chụp bằng thiết bị khác. Biện pháp bổ sung ngoài mã: bật **bắt buộc toàn màn hình** (ẩn thanh công cụ) và/hoặc tắt Google Lens bằng chính sách Chrome của trường (nhờ quản trị mạng; tra tên chính sách hiện hành trước khi hướng dẫn).

- [ ] **Step 1: Test lỗi** — (a) `mouseleave` với `clientY = -1` → `exh` bật; `clientY = 300` (rời cạnh khác) → không bật; (b) `mouseenter` → tắt; (c) `blur` bật, `focus` tắt; (d) chế độ thi tắt → không bật; (e) khi lớp phủ `#exam-overlay` đang hiện, các phần tử con của nó vẫn nhìn thấy.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy** → PASS. Thử bằng tay với nút Lens trên Chrome thật.
- [ ] **Step 5: Commit** `feat: che nội dung khi con trỏ rời mép trên`.

### Task 5: Giao diện giáo viên

**Files:**
- Create: `apps/web/src/pages/teacher/ExamSettings.tsx`
- Modify: menu giáo viên (mục "Chế độ thi" dưới "Trợ lý AI"), trang "Theo dõi kết quả" (cột "Vi phạm", chip "Bị hủy"), `apps/web/src/lib/api.ts`
- Test: `apps/web/src/pages/teacher/ExamSettings.test.tsx`

**Interfaces:**
- Produces:
  - Trang cấu hình: công tắc bật/tắt; số lần tối đa; ba lựa chọn khi đạt tối đa (làm lại ngay / khóa N phút rồi làm lại / không cho làm lại); ô "Bắt buộc toàn màn hình"; nút Lưu và dòng trạng thái ("Đang lưu… / Đã lưu / lỗi"); ghi chú "Có hiệu lực với học sinh trong khoảng 1 phút".
  - Khi đang thi, công tắc AI hiển thị tắt, bị khóa và có dòng “AI tự tắt trong chế độ thi”. Tắt thi tải lại trạng thái AI đã khôi phục từ máy chủ. Học sinh khi nhận cấu hình thi mới phải đóng dialog AI, xóa nội dung gợi ý/lời giải đang hiện và bỏ cache; trang làm bài dùng một runtimeConfig theo Plan 0, tối đa khoảng 65 giây ở giao diện và tải lại khi trở lại tab. API bảo vệ ngay khi giáo viên lưu, không chờ trình duyệt cập nhật.
  - "Theo dõi kết quả": mỗi học sinh có ô **Vi phạm** liệt kê theo bài: `⚠ n lần · <mã bài>` hoặc `Bị hủy n lần`, chú thích tóm tắt loại vi phạm (`rời trang ×3, chuột phải ×10`), nút **"Mở khóa"** (có hộp xác nhận) gọi `reset` rồi tải lại. Chip điểm của bài hủy hiện chữ "Bị hủy" màu xám, **không** có dấu ✓/✗.
  - Lịch sử học sinh: bài hủy hiện huy hiệu xám "Bị hủy", không hiện điểm.

- [ ] **Step 1: Test lỗi** — (a) tải cấu hình rồi sửa và lưu gửi đúng JSON; (b) số ngoài khoảng hiển thị đúng giá trị đã cắt sau khi lưu; (c) danh sách vi phạm có em `dead` → hiện nút "Mở khóa", bấm xác nhận gọi `reset` một lần; (d) chip bài hủy không có ✓/✗.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Bổ sung test giao diện:** bật thi làm công tắc AI tắt và khóa; tắt thi hiển thị đúng trạng thái AI trước thi. Học sinh đang mở dialog AI nhận thi bật thì đóng dialog và không còn nội dung đáp án trên trang.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: giao diện giáo viên chế độ thi`.

---

## PHẦN B — Quy tắc bổ sung (rút ra từ sự cố 14/12/2026)

**Sự cố gốc:** thêm test mới nhưng Form chưa được nối với bảng tính kết quả. Học sinh vẫn nộp, vẫn thấy điểm, vẫn "báo hoàn thành" được, nhưng **không có dòng nào vào Firebase** và giáo viên không thấy bài. Không có lỗi hay thông báo nào, vì (1) bước nối là thao tác tay dễ quên, (2) hàm ghi (`ingest`) thoát im lặng ở các nhánh bỏ qua, (3) trang học sinh còn nhớ tạm bài vừa nộp 5 phút nên che mất sự cố.

Bản nâng cấp không còn Google Form/Sheet nên không có bước "nối tab". Các nguyên tắc rút ra vẫn phải giữ:

### Task 6: Quy tắc "không mất bài trong im lặng"

**Files:**
- Modify: Kế hoạch 2 (`studentAttempts.ts`), Kế hoạch 4 (trang giáo viên, chủ đề), Kế hoạch 1 (công cụ nhập/xuất)
- Create: `supabase/functions/api/routes/teacherHealth.ts`, `supabase/functions/api/lib/log.ts`
- Test: `supabase/tests/api/health.test.ts`, bổ sung `studentAttempts.test.ts`

**Quy tắc:**
1. **Chỉ báo "đã nộp" sau khi dòng đã nằm trong cơ sở dữ liệu.** Phản hồi nộp bài chỉ trả điểm sau khi giao dịch ghi `submissions` đã commit. **Cấm** bộ nhớ tạm kiểu "bài vừa nộp" để học sinh thấy kết quả trước khi lưu xong; ghi lỗi thì trả 5xx và học sinh nộp lại bằng hàng đợi nháp (Kế hoạch 2 Task 7).
2. **Mọi nhánh bỏ qua phải ghi log có lý do**, không `return` im lặng. `log.ts` cung cấp `logSkip(reason, ctx)` (cấp `warn`, JSON một dòng, có `studentId`, `topicId`, `attemptId`). Có test kiểm tra mỗi nhánh bỏ qua gọi `logSkip`.
3. **Một bài không chấm được thì giáo viên phải biết ngay khi tạo/sửa.** Khi lưu chủ đề/câu hỏi, kiểm tra tính chấm được (mỗi câu có đáp án đúng; câu bảng đủ đáp án từng dòng; câu bấm hình có vùng). Không chấm được → 400 với thông báo nêu rõ câu nào; **không** lưu dở.
4. **Trang sức khỏe cho giáo viên:** `GET /api/teacher/health` → danh sách vấn đề đang có: bài thuộc nhiệm vụ đang giao nhưng có câu không chấm được; bài thuộc khối mà chưa có câu; bài `cancelled` bất thường (nhiều hơn số lần vi phạm trong `exam_log`). Trang giáo viên hiện biểu ngữ đỏ khi danh sách khác rỗng.
5. **Thông báo lỗi nói rõ cách khắc phục** (ví dụ: "Test đã lưu nhưng chưa chấm được câu 5. Hãy bổ sung đáp án đúng rồi lưu lại"). Lỗi ở bước phụ không được làm mất bước chính đã thành công, và phải hiện cho giáo viên, không chỉ ghi log.
6. **Bài hủy**: `score` và `passed` là `null`; mọi bảng, biểu đồ, số lần đạt lọc `status = 'done'`. Hiển thị "0 điểm" cho học sinh là việc của giao diện, **không** lưu 0.

**Công cụ nhập dữ liệu cũ (Kế hoạch 1) cần cập nhật** — dữ liệu Firebase hiện có thêm:
- `meta/exam` → `exam_settings` (`on`, `max`, `act`, `lockMin`, `fs`).
- `vio/{ngày}_{lớp}_{mã tên}_{mã bài}` → `exam_state` + `exam_log` (trường `n`, `st`, `lockUntil`, `log[{k, ms}]`).
- CB-01 xác nhận log nguồn chỉ giữ 50 sự kiện cuối; n có thể được reset trong khi log giữ nguyên. Không suy số bài/lượt hoặc n từ log.length, không tự ghép attemptId/eventId lịch sử. Nhập lại dedupe theo khóa tài liệu/vị trí/nội dung nguồn; loại k ngoài enum mới giữ trong báo cáo, không âm thầm bỏ. Kiểm tra health về bài hủy và số log chỉ kết luận lỗi đối với bài mới có lịch sử đầy đủ; dữ liệu cũ thiếu log là giới hạn nguồn.
- Dòng `sub`/`sd` có `kq = 'Bị hủy'` → `submissions.status = 'cancelled'`, `score null`, `passed null`.
- Bài nộp trong bảng `sub` thiếu so với Google Sheet (do sự cố trên) không có cách khôi phục tự động; ghi rõ trong báo cáo nhập: "bài có trong Sheet nhưng không có trong Firebase" nếu có thể đối chiếu.

- [ ] **Step 1: Test lỗi** — (a) mô phỏng lỗi ghi cơ sở dữ liệu khi nộp → API trả 5xx, **không** trả điểm, không có dòng; nộp lại cùng `attemptId` thành công, đúng một dòng; (b) lưu câu hỏi thiếu đáp án đúng → 400 nêu số câu, không lưu; (c) mỗi nhánh bỏ qua trong lõi nộp bài gọi `logSkip` (spy); (d) `health` trả đúng một vấn đề cho bài có câu không chấm được; rỗng khi mọi thứ ổn; (e) bài `cancelled` không vào `ok` và không vào thống kê điểm; (f) nhập fixture có `vio` và `kq 'Bị hủy'` ra đúng bảng.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: quy tắc không mất bài trong im lặng`.

---

## Tự kiểm tra kế hoạch

- Quyết định 1–8 có Task tương ứng: #1 → Task 3, #2 → Task 1–2, #3 → Task 2–3, #4 → Task 1–2, #5 → Task 3–5, #6 → Task 3, #7 → Task 1–2, 6, #8 → Task 2, 5. #9 có schema/giao dịch/test tại Task 1–2, UI tại Task 5; #10–11 dùng Kế hoạch 2, 4, 5; #12 dùng hợp đồng 410 và test ranh giới ngày Kế hoạch 2, kể cả khi mở khóa thi.
- Kiểu dữ liệu nhất quán: `kind ∈ {chuot_phai, roi_trang, toan_man_hinh, phim_tat}` dùng chung ở migration, `exam.ts`, `examGuard.ts`, giao diện giáo viên.
- Việc **chưa chắc**: tên chính sách Chrome tắt Google Lens (cần tra khi triển khai); hành vi sự kiện `blur`/`mouseleave` trên các trình duyệt khác Chrome; tính vi phạm khi trang chạy trong khung nhúng (bản nâng cấp chạy trực tiếp, không có Wrapper nên ít rủi ro đếm nhầm hơn).
