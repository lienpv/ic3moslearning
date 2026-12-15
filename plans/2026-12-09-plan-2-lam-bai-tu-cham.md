# IC3 Plan 2 — Làm bài và tự chấm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Học sinh đăng nhập bằng PIN rồi chọn bài, làm bài, nộp, nhận điểm (thang 1000), xem lại bài hôm nay, theo dõi nhiệm vụ bài học; bài làm dở được lưu nháp trên máy chủ và bài nộp lúc mất mạng tự gửi lại.

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md` (cần Kế hoạch 1 đã xong); bổ sung và các điểm còn mở: [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

## Global Constraints

- Mọi mã bằng TypeScript `strict`; thông báo cho học sinh bằng tiếng Việt, chữ lớn dễ đọc (học sinh khối 3–5).
- Điểm bài tối đa **1000**; mỗi câu có trọng số `points`, điểm bài = `round(earned / rawMax * 1000)`.
- Chấm: câu `mc`/`cb`: đúng hết mới có điểm; câu `grid`: chấm từng dòng; dòng không có đáp án đúng (`correct = null`) **không tính vào tổng** và không cộng điểm.
- Câu hot chưa được phát/chấm trước Kế hoạch 5. Đề có hot chưa hỗ trợ hoặc thiếu vùng đúng chưa được tạo lượt mới; không bỏ hot rồi chấm phần còn lại thành 1000. Đề chỉ có mc/cb/grid đủ đáp án được dùng bình thường.
- Đáp án đúng, `correct`, `answer`, `points` không có trong phản hồi `start`; xem lại và hỗ trợ AI luyện tập (Kế hoạch 5) được trả theo quyền tương ứng. Thi bật thì AI bị tắt ở máy chủ và giao diện.
- `required` mặc định `true`. API và giao diện chỉ cho nộp khi mọi câu bắt buộc đã được trả lời: mc chọn một, cb chọn ít nhất một, grid chọn đủ từng dòng; hot có ít nhất một chấm khi Kế hoạch 5 bật. Câu không bắt buộc bỏ qua nhận 0 và vẫn giữ điểm tối đa trong tổng; grid không bắt buộc chấm từng dòng, dòng bỏ trống nhận 0.
- Đề, đáp án, trọng số và cờ bắt buộc được chụp khi start. Tiếp tục nháp, chấm và xem lại không đọc nội dung mới để thay thế bản chụp này.
- Kiểm tra đề trước khi tạo lượt mới: có câu, đủ đáp án/điểm hợp lệ từng câu và dòng bảng, hot có vùng đúng. Đề cũ thiếu đáp án chưa được phát để làm; trả 409 kèm thông báo đề chưa sẵn sàng. Không loại câu/dòng thiếu đáp án để coi đề hợp lệ. Nháp hợp lệ đã tạo trước khi giáo viên sửa đề vẫn theo snapshot cũ. Thay điều kiện start “trả đủ câu không phải hot” bằng “chỉ tạo lượt khi toàn bộ đề được hỗ trợ và đủ đáp án”.
- Bài chỉ tính vào ngày/nhiệm vụ gốc. Hạn nộp là 00:00 ngày kế tiếp theo Asia/Ho_Chi_Minh, giờ máy chủ: chỉ nhận bài mới khi thời điểm máy chủ ghi nhận nhỏ hơn hạn, đúng hạn hoặc trễ dù 1 giây trả 410 ATTEMPT_EXPIRED. Bấm nộp trước hạn khi mất mạng không được miễn hạn. Gửi lại một bài đã lưu đúng hạn chỉ trả kết quả cũ, không ghi bài mới và không đổi ngày.
- Đạt = `score >= ngưỡng` của nhiệm vụ (so sánh tuyệt đối trên thang 1000); không có ngưỡng thì `passed = null`.
- Ngày tính theo múi giờ `Asia/Ho_Chi_Minh`, dạng `yyyy-mm-dd`.
- Câu hỏi và đáp án xáo trộn theo `seed` lưu trong bản nháp (xáo ở máy khách, gửi lại chỉ số gốc); lời giải AI không dùng nhãn A/B/C/D.
- Máy phòng lab có thể xóa `localStorage` khi khởi động lại: mọi thứ cần giữ lâu nằm ở máy chủ (bản nháp), `localStorage` chỉ giữ hàng đợi nộp tạm.

## Review Focus

- Nộp hai lần cùng `attemptId` (bấm đúp, mất mạng rồi gửi lại): đúng một dòng `submissions`, cùng kết quả trả về.
- Câu `grid` có dòng không có đáp án đúng: điểm không NaN, không vượt 1000, không chia cho 0 khi cả bài không có điểm.
- Đáp án gửi lên sai định dạng, chỉ số ngoài phạm vi, thiếu câu, câu thừa: 400 hoặc tính 0 cho câu đó, không bao giờ lỗi 500, không bao giờ cao hơn 1000.
- Học sinh A xem lại bài của B, hoặc bài hôm qua: 403.
- Làm dở hai bài khác nhau luân phiên: bản nháp không lẫn nhau; mở lại đúng thứ tự xáo trộn cũ.
- Mất mạng lúc bấm nộp rồi có mạng lại (kể cả tải lại trang): bài tự được gửi và hiển thị kết quả, không thấy "chưa nộp".

---

### Task 1: Bộ chấm điểm thang 1000

**Files:**
- Create: `supabase/functions/api/grading/grade.ts`
- Test: `supabase/tests/api/grade.test.ts`

**Interfaces:**
- Produces:
  - `type QuestionRow = { id: string; qtype: 'mc'|'cb'|'grid'; required: boolean; options: { text: string }[]; rows: { text: string; correct: string|null; points: number }[] | null; answer: number[]; points: number }`
  - `type StudentAnswer = number[]` (mc/cb: chỉ số đáp án đã chọn theo thứ tự gốc trong CSDL; grid: mảng độ dài số dòng, mỗi phần tử là chỉ số cột đã chọn hoặc `-1` nếu bỏ trống)
  - `type QuestionResult = { questionId: string; earned: number; max: number }` (đơn vị thô)
  - `gradeQuestion(q: QuestionRow, a: unknown): QuestionResult` — `a` sai định dạng thì `earned = 0`
  - `gradeAttempt(questions: QuestionRow[], answers: Record<string, unknown>): { score: number; perQuestion: { questionId: string; earned1000: number; max1000: number }[] }` — `earned1000`, `max1000` làm tròn 1 chữ số thập phân; `score` là số nguyên 0..1000 (0 khi tổng điểm thô bằng 0).

- [ ] **Step 1: Viết test lỗi** — `grade.test.ts`:
  - `mc` đúng → `earned = points`; chọn sai hoặc chọn hai → 0.
  - `cb` đáp án đúng `[0,2]`: chọn `[2,0]` → đủ điểm; `[0]` → 0; `[0,1,2]` → 0.
  - `grid` 3 dòng (điểm 10 mỗi dòng), trong đó dòng 3 có `correct: null`: trả lời đúng dòng 1–2 → `earned = 20`, `max = 20`.
  - `a` là chuỗi, `null`, hoặc mảng có `-5`, `9999`, `1.5` → `earned = 0`, không ném lỗi.
  - `gradeAttempt` bài 2 câu (điểm 30 và 70) đúng câu thứ nhất → `score = 300`; không có câu nào có điểm → `score = 0`; câu thiếu trong `answers` → 0 điểm cho câu đó; `id` thừa trong `answers` bị bỏ qua.
- [ ] **Step 2: Chạy** `npm run test:api -- grade` → FAIL.
- [ ] **Step 3: Cài đặt** như chữ ký trên; kiểm tra kiểu từng phần tử bằng `Number.isInteger` và phạm vi `0 ≤ i < options.length` (cột của `grid`: `0 ≤ i < options.length` vì `options` của câu bảng là danh sách cột; dòng đúng khi `options[i].text === rows[r].correct`).
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: bộ chấm điểm thang 1000`.

### Task 2: Phát đề, bản nháp và bắt đầu làm bài

**Files:**
- Create: `supabase/migrations/20261215000200_attempts.sql`, `supabase/functions/api/routes/studentQuiz.ts`, `supabase/functions/api/lib/vnDay.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/studentQuiz.test.ts`

**Interfaces:**
- Consumes: `requireStudent`, `resetTestDb`, `importLegacy` fixture (Kế hoạch 1).
- Produces:
  - Migration 002: topic_versions + attempts + drafts tham chiếu attemptId; submissions thêm attempt_id unique, version_id, answers, detail, threshold theo Task 0.3. Snapshot đầy đủ chỉ lưu một lần mỗi phiên bản, không lặp lại trong mọi drafts/submissions. Nullable version_id cho dữ liệu lịch sử không có đề cũ.
  - `vnToday(): string` và `vnDayOf(d: Date): string` (múi giờ `Asia/Ho_Chi_Minh`).
  - `GET /api/student/topics` → `[{ id, chude, test }]` các test của khối lớp học sinh (kho chung).
  - `POST /api/student/topics/:id/start {fresh?: boolean}` → `{ attemptId: string; seed: number; answers: Record<string, unknown>; questions: { id: string; qtype: 'mc'|'cb'|'grid'; body: string; image: string|null; options: { i: number; text: string; image: string|null }[]; rows: { i: number; text: string }[] | null }[] }`. Có bản nháp thì trả lại bản nháp (cùng `attemptId`, `seed`, `answers`); `fresh: true` hoặc chưa có thì tạo mới (`attemptId` = `crypto.randomUUID()`, `seed` ngẫu nhiên). Không có câu `hot`; `rows` của `grid` chỉ có chữ, không có `correct`/`points`. Thứ tự câu trả theo `position`.
  - `PUT /api/student/drafts/:topicId {attemptId, answers}` → 204; `attemptId` khác bản nháp hiện tại → 409; không có bản nháp → 404.

- [ ] **Step 1: Test lỗi** — `studentQuiz.test.ts`: sau khi nhập fixture và đăng nhập một học sinh: (a) `start` trả đủ câu không phải `hot`, **chuỗi JSON của phản hồi không chứa** `"correct"`, `"answer"`, `"points"`; (b) gọi `start` hai lần → cùng `attemptId`/`seed`; `start {fresh:true}` → `attemptId` mới; (c) `PUT` đáp án rồi `start` lại → `answers` được trả về; (d) `PUT` với `attemptId` lạ → 409; (e) nháp của hai test khác nhau độc lập; (f) test của khối khác với lớp học sinh → 404; (g) chưa đăng nhập → 401.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** migration và route; `options[i].i` là chỉ số gốc trong cột `questions.options`; `rows[i].i` là chỉ số dòng gốc.
- [ ] **Bổ sung hợp đồng và test:** mỗi câu của `start` có `required: boolean`; ngày nháp do máy chủ ghi khi tạo. Gọi start lại dùng snapshot cũ dù giáo viên sửa/xóa câu; `fresh:true` tạo snapshot mới. JSON phát đề không chứa đáp án từ snapshot.
- [ ] **Bổ sung hạn nộp:** `start` trả thêm `{ day: string; expiresAt: string; now: string }` (hai thời điểm là ISO 8601). `expiresAt` là 00:00 ngày kế tiếp của ngày nhiệm vụ gốc theo giờ Việt Nam. Máy chủ tính từ ngày đã lưu, không nhận ngày/hạn do máy khách khai. Nháp qua ngày không được tiếp tục nộp; mở bài trong ngày mới tạo attemptId/seed/ngày mới, không tự mang đáp án nháp cũ sang. PUT lưu nháp của lượt đã hết hạn trả 410, không đổi ngày nháp để gia hạn.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: phát đề và bản nháp`.

### Task 3: Nộp bài idempotent và chấm

**Files:**
- Create: `supabase/functions/api/routes/studentAttempts.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/studentAttempts.test.ts`

**Interfaces:**
- Consumes: `gradeAttempt` (Task 1), `drafts` (Task 2), `assignments` (Task 5 — ngưỡng; trước khi Task 5 xong `threshold = null`).
- Produces: `POST /api/student/attempts {attemptId: string; topicId: string; answers: Record<string, unknown>; taskNo?: number; machine?: string}` → 200 `{ attemptId, score: number, max: 1000, passed: boolean|null, threshold: number|null, submittedAt: string }`. Lưu `submissions` với `attempt_id`, `answers`, `detail` (kết quả từng câu `earned1000`/`max1000`), `score`, `threshold`, `passed`, `day` lấy từ ngày nhiệm vụ gốc đã ghi trên nháp, `task_no = taskNo ?? 0`, `machine`; xóa đúng bản nháp của attemptId đã nộp. Gửi lại cùng `attemptId` → trả đúng kết quả đã lưu (không tạo dòng mới, không chấm lại). `attemptId` không phải UUID, `answers` không phải đối tượng, hoặc `topicId` không thuộc khối của học sinh → 400/404. Khóa duy nhất `attempt_id` là chốt chống trùng khi hai yêu cầu đến cùng lúc (bắt lỗi `23505` rồi đọc lại dòng cũ).

- [ ] **Step 1: Test lỗi** — `studentAttempts.test.ts`: (a) đúng toàn bộ → 1000; (b) gửi lại cùng attemptId → cùng kết quả, một dòng; (c) 5 yêu cầu đồng thời → một dòng; (d) id thừa bị bỏ qua; thiếu câu bắt buộc hoặc grid bắt buộc thiếu dòng → 400 nêu câu cần hoàn thành, giữ nháp; câu không bắt buộc bỏ qua → 200, câu đó nhận 0 và vẫn nằm trong tổng; (e) nộp thành công xóa đúng bản nháp của attemptId đó; (f) học sinh khác dùng attemptId → 409; (g) không lộ đáp án; (h) giáo viên sửa/xóa câu sau start không đổi điểm vì chấm snapshot; (i) đề 30/70 điểm, câu 70 không bắt buộc bỏ trống và câu 30 đúng → score 300.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** Edge chấm theo phiên bản đề phía máy chủ, gọi RPC submit kiểm tra phiên/quyền/status/hạn một lần nữa và khóa lượt; ghi submissions tham chiếu version_id, chuyển attempts done và xóa đúng nháp trong giao dịch. Gửi lại done trả kết quả cũ, cancelled 409, expired 410. Chỉ báo điểm sau commit.
- [ ] **Bổ sung thứ tự kiểm tra hạn:** sau xác thực, đọc bài đã lưu theo attemptId và kiểm tra chủ bài trước; có rồi thì trả kết quả cũ. Với bài chưa lưu, khóa nháp/lượt tương ứng, kiểm tra hạn bằng đồng hồ CSDL tại thời điểm nhận ghi bài (`clock_timestamp()`, không dùng thời điểm bắt đầu giao dịch), rồi mới chèn. Nếu đã tới hạn trả 410 `{ code: 'ATTEMPT_EXPIRED', error: 'Bài làm đã hết hạn nộp trong ngày. Em không thể nộp bài này nữa.' }`; không tạo submissions, không trả điểm, không tăng số lần đạt/báo hoàn thành. Hạn và ngày lấy từ lượt gốc, không từ đồng hồ máy học sinh hay taskNo do máy khách tự đổi.
- [ ] **Bổ sung test ranh giới ngày:** ngày nhiệm vụ 15/12/2026 có hạn 00:00 ngày 16/12 giờ Việt Nam (17:00Z ngày 15/12); máy chủ nhận ghi lúc 23:59:59 được, lúc 00:00:00 và 00:00:01 trả 410. Bấm trước hạn nhưng request lần đầu đến sau hạn vẫn 410; đổi giờ máy học sinh không gia hạn; yêu cầu chờ khóa tới sau hạn cũng 410. Bài đã commit trước hạn nhưng mất phản hồi được gửi lại sau hạn để đọc đúng kết quả cũ, vẫn chỉ một dòng. Mọi trường hợp từ chối không cộng nhiệm vụ ngày cũ hoặc ngày mới.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: nộp bài và chấm điểm`.

### Task 4: API xem lại bài

**Files:**
- Create: `supabase/functions/api/routes/studentReview.ts`
- Modify: `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/studentReview.test.ts`

**Interfaces:**
- Consumes: `submissions.detail`, `submissions.answers`.
- Produces: `GET /api/student/attempts/:attemptId/review` → `{ topic: { id, chude, test }, score, max: 1000, questions: { id, qtype, body, image, options: { i, text, image }[], rows: { i, text, correct: string|null }[] | null, correct: number[], chosen: unknown, earned1000: number, max1000: number }[] }`. Chỉ trả cho chủ bài nộp **và** khi `submissions.day = vnToday()`; ngược lại 403; không tồn tại 404.
- Also produces: `GET /api/student/attempts/latest?topicId=…` → `{ attemptId } | 404` (bài nộp mới nhất hôm nay của học sinh trong test đó, dùng cho nút "Xem lại bài").

- [ ] **Step 1: Test lỗi** — (a) chủ bài xem lại hôm nay → có `correct` đúng và `chosen` đúng với bài đã nộp; (b) học sinh khác → 403; (c) bài có `day` là hôm qua (cập nhật trực tiếp bằng SQL trong test) → 403; (d) `latest` trả bài mới nhất khi có hai lần nộp; chưa nộp → 404; (e) câu `grid` có dòng `correct: null` thì trả `correct: null` cho dòng đó.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** đọc topic_versions qua submissions.version_id và detail đã lưu, không ghép câu hiện tại; sửa/xóa câu gốc không đổi xem lại. Bài nhập cũ không có version_id thì không giả tạo xem lại bằng đề mới.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: xem lại bài đã nộp`.

### Task 5: Nhiệm vụ bài học và lịch sử hôm nay

**Files:**
- Create: `supabase/migrations/20261215000300_tasks.sql`, `tools/import/importTasks.ts`, `supabase/functions/api/routes/studentToday.ts`
- Modify: `legacy/ExportAll.gs` (thêm `asg.json`, `rep.json`), `tools/import/importLegacy.ts` (gọi `importTasks`), `supabase/functions/api/routes/studentAttempts.ts` (lấy `threshold`), `supabase/functions/api/routes/studentQuiz.ts` (lọc `GET /topics`)
- Test: `supabase/tests/api/studentToday.test.ts`, `supabase/tests/api/importTasks.test.ts`

**Interfaces:**
- Consumes: `topics.raw_total`, `submissions`.
- Produces:
  - Migration 003: `assignments(id, class_id → classes, day date not null, task_no int not null, items jsonb not null, unique(class_id, day, task_no))` với `items` là mảng `{ topicId: string; times: number; thr: number }` (`thr` trên thang 1000); `task_reports(id, class_id, day date, task_no int, student_id → students, machine text not null default '', reported_at timestamptz not null default now(), unique(class_id, day, task_no, student_id))`.
  - `importTasks(pool, dir): Promise<{ assignments: number; reports: number; unmatchedReports: string[] }>`: công thức `thr_new = round(thr_old * 1000 / raw_total_at_assignment)` chỉ áp dụng khi xác nhận được đúng thang điểm gốc, không dùng mặc nhiên topics.raw_total hiện tại cho nhiệm vụ lịch sử. CB-01 xác nhận nguồn không lưu lịch sử tổng điểm; nhiệm vụ/bài cũ giữ riêng để đối chiếu, không kích hoạt hoặc cộng đạt sang ngày mới. Báo cáo của học sinh không khớp tên vào `unmatchedReports`; chạy lại không nhân đôi; thiếu thang điểm có cảnh báo và giữ bản nguồn.
  - `GET /api/student/today` → `{ day, tasks: { no: number; reported: boolean; items: { topicId: string; chude: string; test: string; times: number; thr: number; done: number }[] }[]; history: { attemptId: string; topicId: string; chude: string; test: string; score: number; passed: boolean|null; submittedAt: string; taskNo: number }[] }` — `done` = số bài nộp hôm nay của học sinh ở test đó có `task_no` = số nhiệm vụ và `passed = true`, giới hạn bằng `times`.
  - `POST /api/student/tasks/:no/report {machine?}` → 204; 409 nếu chưa đủ lần đạt hoặc đã báo.
  - `GET /api/student/topics` chỉ trả các test trong **nhiệm vụ có số lớn nhất hôm nay** của lớp; chưa giao bài hôm nay → `[]`.
  - `threshold` của bài nộp (Task 3) lấy từ `items[].thr` của nhiệm vụ `taskNo` hôm nay cho test đó.

- [ ] **Step 1: Test lỗi** — `importTasks.test.ts`: fixture `asg` có `thr: 550` của test `raw_total = 1100` → `items[0].thr = 500`; chạy hai lần không đổi số dòng; báo cáo tên lạ nằm trong `unmatchedReports`. `studentToday.test.ts`: (a) giao hai nhiệm vụ → `GET /topics` chỉ trả test của nhiệm vụ số lớn; (b) nộp đạt 2 lần với `taskNo` → `done` bằng 2 và không vượt `times`; (c) `report` khi chưa đủ → 409, đủ → 204, báo lần hai → 409; (d) bài nộp có `threshold` đúng và `passed` đúng khi điểm bằng ngưỡng; (e) lớp chưa giao bài → `GET /topics` trả `[]`; (f) `history` chỉ chứa bài nộp hôm nay của chính học sinh.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** migration, bộ nhập, route; mở rộng `ExportAll.gs` xuất `asg.json` (`[{ day, lop, tasks: [{ no, items: [{ id, times, thr }] }] }]`) và `rep.json` (`[{ day, lop, no, name, may, ms }]`).
- [ ] **Step 4: Chạy** → PASS; chạy lại xuất dữ liệu thật và `npm run import` rồi so số nhiệm vụ.
- [ ] **Step 5: Commit** `feat: nhiệm vụ bài học và lịch sử hôm nay`.

### Task 6: Giao diện chọn bài, nhiệm vụ và lịch sử

**Files:**
- Create: `apps/web/src/pages/student/TopicPickPage.tsx`, `apps/web/src/pages/student/components/TaskPanel.tsx`, `apps/web/src/pages/student/components/HistoryDrawer.tsx`, `apps/web/src/lib/useStudentSession.ts`
- Modify: `apps/web/src/App.tsx` (route `/hoc-sinh/chon-bai`; đăng nhập học sinh thành công chuyển đến đây)
- Test: `apps/web/src/pages/student/TopicPickPage.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `GET /api/student/topics`, `GET /api/student/today`, `POST /api/student/tasks/:no/report`.
- Produces: trang chọn môn (IC3 GS6 Spark Level 1/2/3 ứng với khối 3/4/5) và bài test; nút "Mở bài làm" (khóa đến khi chọn đủ) chuyển tới `/hoc-sinh/lam-bai/:topicId`; khung `TaskPanel` (gập/mở, mặc định mở) hiển thị `đã đạt x/y lần` và nút "Báo giáo viên đã hoàn thành" (bật khi mọi mục `done >= times`); `HistoryDrawer` (nút ☰) liệt kê các lần làm hôm nay: hàng xanh khi `passed = true`, đỏ khi `false`, xám khi `null`, mỗi hàng có nút "Xem lại bài" → `/hoc-sinh/xem-lai/:attemptId`; chọn test đã đạt đủ `times` thì hỏi "Bạn đã hoàn thành nhiệm vụ của test này. Bạn có muốn làm thêm không?" (Làm thêm / Chọn test khác); chưa giao bài hiển thị "Hôm nay giáo viên chưa giao bài" kèm nút "Tải lại".

- [ ] **Step 1: Test lỗi** — với `fetch` giả: (a) `GET /topics` trả `[]` → thấy chữ "Hôm nay giáo viên chưa giao bài" và nút "Tải lại"; (b) có test → nút "Mở bài làm" bị `disabled` cho đến khi chọn bài; (c) mục `done: 2, times: 2` → chọn test đó hiện hộp thoại "Bạn có muốn làm thêm không?"; (d) nút "Báo giáo viên đã hoàn thành" `disabled` khi một mục `done < times`; (e) hàng lịch sử có `passed: false` có class đỏ (`data-status="fail"`).
- [ ] **Step 2: Chạy** `npm -w apps/web test -- TopicPickPage` → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Select`, `Dialog`, `Sheet`, `Collapsible`, `Button` của shadcn.
- [ ] **Step 4: Chạy** → PASS; xem bằng mắt trên `npm run dev` với dữ liệu nhập thật.
- [ ] **Step 5: Commit** `feat: giao diện chọn bài và nhiệm vụ`.

### Task 7: Giao diện làm bài, nháp và nộp lại khi có mạng

**Files:**
- Create: `apps/web/src/lib/shuffle.ts`, `apps/web/src/lib/submitQueue.ts`, `apps/web/src/pages/student/QuizPage.tsx`, `apps/web/src/pages/student/components/QuestionMC.tsx`, `QuestionCB.tsx`, `QuestionGrid.tsx`, `Outline.tsx`, `ImageZoom.tsx`
- Test: `apps/web/src/lib/shuffle.test.ts`, `apps/web/src/lib/submitQueue.test.ts`, `apps/web/src/pages/student/QuizPage.test.tsx`

**Interfaces:**
- Consumes: `POST /api/student/topics/:id/start`, `PUT /api/student/drafts/:topicId`, `POST /api/student/attempts`.
- Produces:
  - `shuffleWithSeed<T>(items: T[], seed: number): T[]` (không đổi mảng gốc, kết quả cố định theo `seed`).
  - `enqueueSubmit(payload: SubmitPayload): void`, `flushQueue(send?: (p: SubmitPayload) => Promise<Response>): Promise<{ sent: string[]; failed: string[] }>`, `pendingCount(): number`, với payload nộp giữ các trường attemptId/topicId/answers/taskNo/machine. Queue lưu chủ bài, day/expiresAt do start trả và payload trong `localStorage` khóa `ic3_queue`. 2xx xác nhận lưu xong thì bỏ khỏi queue; 410 ATTEMPT_EXPIRED chuyển sang danh sách lỗi `ic3_failed_queue` với trạng thái expired và dữ liệu gốc, dừng gửi lại, thông báo hết hạn. 400 lưu trạng thái rejected để sửa/đối chiếu; không âm thầm xóa dữ liệu. 401 chờ đăng nhập lại đúng chủ bài; 429/lỗi mạng/5xx giữ chờ trong ngày, không coi là nộp thành công. Chỉ flush cho đúng học sinh đang đăng nhập. Queue có thể đối chiếu lại attemptId sau nửa đêm để nhận kết quả đã lưu trước hạn; nếu chưa có thì API trả 410, không có quyền nhận bù. Không dùng đồng hồ máy khách để tự xác nhận quá hạn hoặc đã nộp. `flushQueue` chạy khi online và mỗi 15 giây khi còn mục chờ, dừng cho mục đã nhận 410.
  - `QuizPage` (`/hoc-sinh/lam-bai/:topicId`): gọi `start`; câu và đáp án xáo theo seed, gửi chỉ số gốc i; ghi nháp cục bộ tức thời, đồng bộ dirty theo debounce 5 giây/max-wait 15 giây của Plan 0. Giữ PREV, NEXT, OUTLINE, đánh dấu và phóng to ảnh. Nút “Nộp bài” hiện khi đủ mọi câu bắt buộc, kể cả còn câu tùy chọn chưa làm; grid bắt buộc phải đủ từng dòng. Chưa gửi được hiện “Bài đang chờ gửi, chưa nộp thành công. Bài chỉ được nhận trong ngày, trước 00:00.” Chỉ chuyển kết quả khi máy chủ xác nhận lưu xong. 410 hiện thông báo hết hạn, khóa nộp lượt cũ, không hiện điểm và không tự chuyển sang nhiệm vụ ngày mới.

- [ ] **Step 1: Test lỗi** — `shuffle.test.ts`: cùng `seed` cho cùng thứ tự; hai `seed` khác nhau cho thứ tự khác (với mảng 10 phần tử); mảng gốc không đổi. `submitQueue.test.ts` (`send` giả): lỗi mạng → vẫn còn trong hàng đợi (`pendingCount() === 1`); sau đó `send` trả 200 → `pendingCount() === 0` và `attemptId` nằm trong `sent`; 400 → bỏ khỏi hàng đợi và nằm trong `failed`; hai lần `enqueueSubmit` cùng `attemptId` chỉ giữ một. `QuizPage.test.tsx`: (a) chọn một đáp án `mc` đã xáo → gọi `PUT` với chỉ số **gốc** của đáp án đó; (b) nút "Nộp bài" không có khi còn câu bắt buộc chưa trả lời, nhưng vẫn có khi chỉ thiếu câu tùy chọn; (c) `start` trả `answers` đã có → các câu tương ứng hiện đã chọn và tick xanh ở OUTLINE; (d) `POST /attempts` lỗi mạng → thấy "Bài đang chờ gửi, chưa nộp thành công" và lưu ý hạn 00:00; (e) chọn cột trong `QuestionGrid` cập nhật đúng dòng, các ô cùng độ rộng (`data-testid="grid-cell"` cùng `style.width`).
- [ ] **Step 2: Chạy** `npm -w apps/web test -- shuffle submitQueue QuizPage` → FAIL.
- [ ] **Step 3: Cài đặt** như trên; `shuffleWithSeed` dùng bộ sinh số giả ngẫu nhiên có hạt (mulberry32) và Fisher–Yates.
- [ ] **Bổ sung test giao diện:** đủ câu bắt buộc nhưng bỏ câu tùy chọn vẫn nộp được; grid bắt buộc thiếu một dòng chưa nộp được; API trả lỗi thiếu câu thì giữ lựa chọn và đưa học sinh tới câu cần hoàn thành. Thay kiểm thử cũ “còn bất kỳ câu chưa trả lời thì không có nút nộp” bằng điều kiện “còn câu bắt buộc chưa hoàn thành”.
- [ ] **Bổ sung test queue/UI:** lỗi mạng trước hạn rồi 410 sau hạn → không còn mục gửi chủ động, payload được giữ trong failed_queue, hiện hết hạn, không báo thành công và không tăng done. Tải lại trang không gửi lại mục expired. 401 giữ bài chờ đúng chủ bài, 429/5xx không xóa dữ liệu; học sinh khác đăng nhập không gửi bài cũ. Gửi lại sau hạn nhận 200 của bài đã lưu trước hạn vẫn hiện đúng kết quả cũ.
- [ ] **Step 4: Chạy** → PASS; thử bằng tay: chọn vài đáp án, tải lại trang (đáp án còn nguyên, thứ tự xáo như cũ), tắt mạng trình duyệt rồi nộp (hiện thông báo), bật mạng (tự nộp).
- [ ] **Step 5: Commit** `feat: giao diện làm bài, nháp và nộp lại`.

### Task 8: Giao diện kết quả và xem lại bài

**Files:**
- Create: `apps/web/src/pages/student/ResultPage.tsx`, `apps/web/src/pages/student/ReviewPage.tsx`
- Modify: `apps/web/src/App.tsx` (route `/hoc-sinh/ket-qua/:attemptId`, `/hoc-sinh/xem-lai/:attemptId`), `apps/web/src/pages/student/QuizPage.tsx` (nút xanh "Xem lại bài" cạnh nút đóng bài, `disabled` nếu hôm nay chưa nộp test này, dùng `GET /api/student/attempts/latest`)
- Test: `apps/web/src/pages/student/ResultPage.test.tsx`, `apps/web/src/pages/student/ReviewPage.test.tsx`

**Interfaces:**
- Consumes: kết quả của `POST /api/student/attempts`, `GET /api/student/attempts/:id/review`, `GET /api/student/attempts/latest`.
- Produces: `ResultPage` hiển thị `score/1000`, ba trạng thái: `passed = true` ("Bạn làm rất tốt" khi `score >= threshold`, thông báo đạt), `passed = false` (chưa đạt, nút "Làm lại bài này"), `passed = null` (chỉ hiện điểm); nhấn "Làm lại bài này" khi nhiệm vụ hôm nay của test đã hoàn thành thì hỏi xác nhận trước. `ReviewPage`: tiêu đề "Câu hỏi x/y" và "Tổng điểm đạt: **{score}/1000**" cùng hàng, canh giữa khung câu hỏi; mỗi câu có biểu tượng ✓/✗ và "Đạt: {earned1000}/{max1000} điểm" ngay bên trái biểu tượng; đáp án đúng viền xanh mảnh, đáp án học sinh chọn sai viền đỏ mảnh; câu `grid` hiện ✓/✗ từng dòng, dòng `correct = null` ghi "Chưa có đáp án"; nút đỏ "Đóng chế độ Xem lại" quay về câu đang làm.

- [ ] **Step 1: Test lỗi** — `ResultPage.test.tsx`: điểm 820 với `passed: true` → thấy "820/1000" và "Bạn làm rất tốt"; `passed: null` → không có chữ "Đạt"/"Chưa đạt"; "Làm lại bài này" khi nhiệm vụ đã xong → có hộp xác nhận. `ReviewPage.test.tsx` (dữ liệu xem lại giả): thấy "Tổng điểm đạt: 820/1000"; câu sai hiện ✗ và viền đỏ cho lựa chọn sai (`data-state="wrong"`); `rows[].correct = null` hiện "Chưa có đáp án"; API trả 403 → thông báo "Bài này đã hết thời gian xem lại" và không hiện đáp án.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** bằng `Card`, `Badge`, `Button`, `AlertDialog` của shadcn; chữ thường cho "Đạt: x/y điểm".
- [ ] **Step 4: Chạy** toàn bộ `npm test` ở cả hai workspace → PASS; thử cả luồng bằng tay: đăng nhập PIN → chọn bài → làm → nộp → kết quả → xem lại.
- [ ] **Step 5: Commit** `feat: kết quả và xem lại bài`.
