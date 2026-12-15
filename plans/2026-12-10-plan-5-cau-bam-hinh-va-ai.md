# IC3 Plan 5 — Câu bấm vào hình và AI lời giải Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (1) Bật lại câu "bấm vào hình" cho học sinh (phát, chấm, xem lại) và cho giáo viên vẽ vùng đúng khi soạn câu riêng; (2) lời giải AI tạo sẵn bằng Gemini (API miễn phí), giáo viên tự bấm chạy, hết lượt thì hôm sau chạy tiếp, học sinh chỉ đọc lời giải đã lưu.

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md` (cần Kế hoạch 1–4 đã xong). Quy tắc gốc câu bấm vào hình cần đối chiếu `Code.gs`/`Quiz.gs`. Xem [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md), gồm tác vụ nhập vùng đúng cũ còn thiếu.

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

## Global Constraints

- TypeScript `strict`; thông báo bằng tiếng Việt.
- Nguồn cũ đã được [CB-01 đối chiếu](reviews/CB-01-legacy-contract.md): NT-06 xuất `hotspots.json = [{topicId,regions:[{q,id,opt,x,y,w,h}]}]`; AI-01 nhập theo item ID, chỉ dùng tiêu đề khi không có ID và ghép duy nhất. Vùng trùng/nhiều vùng khớp/tọa độ lỗi phải giữ nguồn, báo lỗi và khóa giao/start đề; không chọn tùy tiện một vùng. Giữ `opt` để đối chiếu đáp án Form. Mẫu số điểm luôn gồm câu hot.
- **Quy tắc chấm câu `hot`** (giữ đúng như hệ thống cũ): mỗi câu **đúng một vùng** `{x, y, w, h}` (phần trăm so với ảnh); học sinh đặt một hoặc nhiều chấm `{x, y}` (phần trăm); **mọi chấm phải có tâm nằm trong vùng** (kể cả biên) thì được đủ điểm câu, có một chấm lệch ra ngoài hoặc không có chấm nào thì 0 điểm. Bấm vào chấm đã đặt để xóa chấm.
- Câu `hot` chấm theo kiểu "đúng hết mới có điểm"; khi phát cho học sinh **không** gửi tọa độ vùng.
- AI: học sinh **chỉ đọc** lời giải đã lưu, không bao giờ gọi Gemini; giáo viên bấm chạy từng bài (không tự chạy); không gửi tên/lớp học sinh cho Gemini; lời giải không dùng nhãn A/B/C/D (thứ tự đáp án bị xáo).
- Lời giải gồm ba phần: `summary` (gợi ý ≤ 40 từ, **không** nói đáp án), `detail` (80–130 từ, giải thích, mỗi đáp án còn lại một dòng bắt đầu bằng `- `, không ghi câu "đáp án đúng là"), `answer` (nội dung đáp án đúng; nhiều ý thì mỗi ý một dòng). Chỉ dùng hai kiểu định dạng: `**đậm**` và dòng `- `.
- Giới hạn gói miễn phí là cấu hình, không viết cứng: `AI_MIN_INTERVAL_MS` (mặc định 13000), `AI_DAILY_LIMIT` (mặc định 18). Khóa và mô hình đọc từ biến môi trường `GEMINI_API_KEY`, `GEMINI_MODEL` (bắt buộc cấu hình mô hình đang được Google hỗ trợ khi triển khai, không mặc định một tên chưa xác minh), `GEMINI_THINK` (mặc định `low`; `off` = không gửi cấu hình suy nghĩ).
- Chạy nền AI không tự khởi động lại khi API khởi động lại: mọi lượt `running` đang dở chuyển thành `paused` (`stopped`), giáo viên bấm chạy lại.
- Công tắc AI theo trường (`schools.ai_enabled`, mặc định tắt); kho chung chỉ giáo viên có `role = 'admin'` được chạy tạo lời giải (để không tranh hạn mức miễn phí); chủ đề riêng do chủ sở hữu chạy.
- Khi luyện tập, học sinh được mở gợi ý ngắn ngay lúc làm; nút “Xem chi tiết” mở dialog chứa giải thích và đáp án. Khi Kế hoạch 6 bật thi, tự tắt AI và chặn API lời giải; tắt thi khôi phục trạng thái trước lúc bật, kể cả trạng thái tắt. Công tắc AI không được bật lại trong lúc thi.
- Cờ required và snapshot của Kế hoạch 2 áp dụng cho hot: chỉ hot bắt buộc mới phải có chấm để nộp; hot tùy chọn bỏ qua nhận 0 và vẫn tính điểm tối đa vào tổng.

## Review Focus

- Chấm `hot`: chấm đúng sát biên vùng (tính là đúng), một chấm lệch trong nhiều chấm (cả câu 0), danh sách chấm rỗng, tọa độ NaN/âm/lớn hơn 100, hơn 50 chấm: không lỗi 500, không điểm sai.
- Chạy AI gặp hết hạn mức ngày (HTTP 429): lượt chạy dừng với lý do `quota`, các câu đã làm xong được giữ, bấm chạy lại hôm sau làm tiếp đúng các câu còn thiếu.
- Gemini trả JSON hỏng, thiếu trường, hoặc văn bản có ```json: vẫn lưu được (hoặc ghi lỗi một câu và đi tiếp), không làm hỏng cả lượt chạy.
- Sửa câu hỏi sau khi đã có lời giải: lời giải cũ hết hiệu lực, học sinh không thấy lời giải lệch nội dung.
- Công tắc AI tắt hoặc học sinh khối khác gọi API lời giải: 403/404, không rò lời giải.
- Hai giáo viên cùng bấm chạy: chỉ một lượt chạy, người kia nhận thông báo rõ ràng.

---

### Task 1: Chấm và phát câu bấm vào hình (API)

**Files:**
- Modify: `supabase/functions/api/grading/grade.ts`, `supabase/functions/api/lib/questionRules.ts`, `supabase/functions/api/routes/studentQuiz.ts`, `supabase/functions/api/routes/studentReview.ts`
- Test: `supabase/tests/api/gradeHot.test.ts`, mở rộng `supabase/tests/api/studentQuiz.test.ts`, `supabase/tests/api/studentReview.test.ts`

**Interfaces:**
- Consumes: `gradeQuestion`, `gradeAttempt` (Kế hoạch 2), `validateQuestion` (Kế hoạch 4).
- Produces:
  - `type HotRegion = { x: number; y: number; w: number; h: number }`; `type Dot = { x: number; y: number }`.
  - `QuestionRow` (Kế hoạch 2) mở rộng: `qtype` thêm `'hot'`, `answer: number[] | HotRegion`. `gradeHot(region: HotRegion, a: unknown, points: number): QuestionResult` — `a` phải là mảng 1..50 chấm `{x, y}` số hữu hạn trong `[0, 100]`; mọi chấm thỏa `x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h` thì `earned = points`, ngược lại 0 (sai định dạng → 0, không ném lỗi). `gradeQuestion` gọi `gradeHot` cho `qtype = 'hot'`.
  - `validateQuestion` (Kế hoạch 4) thêm quy tắc `hot`: có `image`, `answer` là `HotRegion` với `x, y ≥ 0`, `w, h > 0`, `x + w ≤ 100`, `y + h ≤ 100`; `points > 0`; không có `options`.
  - `POST /api/student/topics/:id/start` không còn lọc hot: trả `{ id, qtype: 'hot', required, body, image, options: [], rows: null }` từ snapshot (không có answer/vùng). Nộp bài chấp nhận Dot[]; thiếu hot bắt buộc → 400, hot không bắt buộc bỏ qua → 0. Snapshot lưu cả HotRegion để chấm và xem lại đúng đề lúc bắt đầu.
  - `GET /api/student/attempts/:id/review` (Kế hoạch 2) với câu `hot`: `{ ..., qtype: 'hot', region: HotRegion, chosen: Dot[] | null, correct: [] }`.
  - Bỏ ràng buộc "Câu `hot` chưa phát/chưa chấm" của Kế hoạch 2: thang 1000 và ngưỡng quy đổi từ `topics.raw_total` nay khớp với tổng điểm thật.

- [ ] **Step 1: Viết test lỗi** — `gradeHot.test.ts` (vùng `{x:10,y:20,w:30,h:40}`, `points = 50`): chấm `{x:25,y:40}` → 50; `{x:10,y:20}` và `{x:40,y:60}` (đúng biên) → 50; hai chấm trong vùng và một chấm `{x:41,y:60}` → 0; `[]` → 0; `[{x:NaN,y:1}]`, `[{x:-1,y:5}]`, `[{x:101,y:5}]`, chuỗi, `null` → 0; 51 chấm hợp lệ → 0. `studentQuiz.test.ts`: phản hồi `start` có câu `hot` với `image` và **không** có `x`, `y`, `w`, `h`, `answer` (kiểm tra chuỗi JSON không chứa các khóa đó). Nộp bài có một câu `hot` đúng → điểm tăng đúng phần của câu; `studentReview.test.ts`: câu `hot` trả `region` và `chosen`. `questionRules`: câu `hot` thiếu ảnh → lỗi; vùng `x + w > 100` → lỗi.
- [ ] **Step 2: Chạy** `npm run test:api -- gradeHot studentQuiz studentReview` → FAIL.
- [ ] **Step 3: Cài đặt** như chữ ký trên.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: chấm và phát câu bấm vào hình`.

### Task 2: Giao diện làm bài và xem lại câu bấm vào hình

**Files:**
- Create: `apps/web/src/pages/student/components/QuestionHot.tsx`, `apps/web/src/pages/student/components/HotReview.tsx`
- Modify: `apps/web/src/pages/student/QuizPage.tsx`, `apps/web/src/pages/student/ReviewPage.tsx`, `apps/web/src/pages/student/components/Outline.tsx`
- Test: `apps/web/src/pages/student/QuestionHot.test.tsx`, `apps/web/src/pages/student/HotReview.test.tsx`

**Interfaces:**
- Consumes: `Dot` (Task 1), câu trả lời của `hot` là `Dot[]`.
- Produces: `<QuestionHot image: string; dots: Dot[]; onChange: (dots: Dot[]) => void />` — bấm lên ảnh đặt chấm tròn tại vị trí (phần trăm theo kích thước ảnh đang hiển thị, làm tròn 2 chữ số), bấm vào một chấm xóa chấm đó (không đặt chấm mới), hiển thị số chấm hiện có, hướng dẫn "Bấm vào đúng chỗ em chọn. Bấm vào chấm để xóa."; `QuizPage` tính câu `hot` là "đã trả lời" khi có ít nhất một chấm; `<HotReview image region dots />` vẽ vùng đúng viền xanh mảnh và các chấm của em (chấm trong vùng màu xanh, ngoài vùng màu đỏ) cùng biểu tượng ✓/✗ ở `ReviewPage`.

- [ ] **Step 1: Test lỗi** — `QuestionHot.test.tsx`: bấm tại điểm giữa ảnh 200×100 ở `(100, 50)` → `onChange` nhận `[{x:50,y:50}]`; bấm vào chấm vừa đặt → `onChange([])`; ảnh phóng to/thu nhỏ (đổi `getBoundingClientRect` giả) vẫn cho cùng phần trăm. `HotReview.test.tsx`: chấm ngoài vùng có `data-state="wrong"`, trong vùng `data-state="ok"`; vùng đúng có kích thước theo phần trăm (`style.left`, `style.width`). `QuizPage`: câu hot bắt buộc chưa có chấm → không có nút nộp; hot tùy chọn chưa có chấm không chặn nộp; có chấm → tick xanh ở Outline.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** (ảnh không dùng `object-fit` làm lệch tỉ lệ; tọa độ tính theo hộp ảnh thật).
- [ ] **Bổ sung test thay điều kiện cũ:** hot bắt buộc chưa có chấm thì chưa nộp được; hot tùy chọn chưa có chấm vẫn nộp được khi các câu bắt buộc đã đủ, điểm câu hot là 0.
- [ ] **Step 4: Chạy** → PASS; thử bằng tay một câu `hot` thật đã nhập: đặt chấm trong vùng và ngoài vùng, nộp, xem lại.
- [ ] **Step 5: Commit** `feat: giao diện câu bấm vào hình`.

### Task 3: Giáo viên vẽ vùng đúng khi soạn câu bấm vào hình

**Files:**
- Create: `apps/web/src/pages/teacher/components/RegionEditor.tsx`
- Modify: `apps/web/src/pages/teacher/components/QuestionForm.tsx` (thêm loại "Bấm vào hình")
- Test: `apps/web/src/pages/teacher/RegionEditor.test.tsx`

**Interfaces:**
- Consumes: `POST /api/teacher/images`, `POST/PUT` câu hỏi (Kế hoạch 4) với `qtype: 'hot'`, `answer: HotRegion`.
- Produces: `<RegionEditor image: string; value: HotRegion | null; onChange: (r: HotRegion | null) => void />` — kéo chuột (hoặc chạm) trên ảnh để vẽ **một** hình chữ nhật, vẽ lại thay thế vùng cũ, có nút "Xóa vùng"; tọa độ lưu theo phần trăm làm tròn 2 chữ số, kẹp trong `[0, 100]`. `QuestionForm` loại `hot`: tải ảnh, vẽ vùng, nhập điểm; không có ô đáp án; kho chung hiển thị vùng ở chế độ chỉ xem.

- [ ] **Step 1: Test lỗi** — kéo từ `(20, 10)` đến `(120, 60)` trên ảnh 200×100 → `onChange({x:10,y:10,w:50,h:50})`; kéo ngược chiều (từ phải-dưới lên trái-trên) cho cùng kết quả; kéo ra ngoài biên ảnh bị kẹp (`x + w <= 100`); vẽ lần hai thay thế vùng cũ; "Xóa vùng" → `onChange(null)`; `QuestionForm` loại `hot` không cho lưu khi `value` là `null` (hiện thông báo từ `validateQuestion`).
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** (sự kiện pointer cho cả chuột và chạm).
- [ ] **Step 4: Chạy** → PASS; thử bằng tay: soạn một câu `hot`, giao bài, làm thử và xem lại.
- [ ] **Step 5: Commit** `feat: soạn câu bấm vào hình`.

### Task 4: Lưu trữ lời giải AI và máy khách Gemini

**Files:**
- Create: `supabase/migrations/20261215000600_ai.sql`, `supabase/functions/api/ai/gemini.ts`, `supabase/functions/api/ai/prompt.ts`, `supabase/functions/api/ai/parse.ts`
- Modify: `supabase/functions/api/config.ts` (thêm `geminiKey`, `geminiModel`, `geminiThink`, `aiMinIntervalMs`, `aiDailyLimit`)
- Test: `supabase/tests/api/aiParse.test.ts`, `supabase/tests/api/aiPrompt.test.ts`, `supabase/tests/api/gemini.test.ts`

**Interfaces:**
- Produces:
  - Migration 006: `schools.ai_enabled boolean not null default false`; `ai_explanations(question_id → questions primary key on delete cascade, summary text not null default '', detail text not null, answer text not null default '', model text not null, version_hash text not null, created_at timestamptz not null default now())` — hợp lệ khi version_hash khớp contentHash của câu trong phiên bản lượt làm; `ai_usage(day date primary key, calls int not null default 0)`; `ai_runs(topic_id → topics primary key on delete cascade, state text not null check in ('running','paused','done'), paused_reason text null check in ('quota','busy','error','stopped'), last_error text null, started_by → users, updated_at timestamptz not null default now())`.
  - `type AiResult = { summary: string; detail: string; answer: string }`; `parseAi(text: string): AiResult` — bỏ rào ```json, đọc JSON `{ tomtat, chitiet, dapan }` (mảng được nối bằng xuống dòng, mỗi phần cắt còn ≤ 1500 ký tự); không đọc được JSON thì `{ summary: '', detail: <cả chuỗi cắt 1500>, answer: '' }`.
  - `buildParts(q: QuestionRow & { body: string; image: string | null; options: { text: string; image?: string | null }[] }, readImage: (path: string) => Promise<{ mime: string; data: string } | null>): Promise<GeminiPart[]>` — phần chữ gồm câu hỏi, các đáp án, đáp án đúng (`mc`/`cb`: nội dung các đáp án đúng; `grid`: mỗi dòng → cột đúng, bỏ dòng không có đáp án; `hot`: mô tả vùng đúng bằng phần trăm), kèm `inline_data` cho ảnh câu hỏi và ảnh từng đáp án (tối đa 6); không chứa tên hay lớp học sinh.
  - `class GeminiError extends Error { kind: 'quota' | 'rate' | 'busy' | 'bad' | 'nokey' }`; `createGemini(opts: { apiKey: string; model: string; think: string; fetchFn?: typeof fetch }): { generate(parts: GeminiPart[]): Promise<AiResult> }`. Gọi theo thứ tự thử: [`thinkingLevel = think` + `responseSchema`], rồi [`low` (hoặc `medium` nếu `think = 'low'`) + schema], rồi [không suy nghĩ + schema], rồi [không suy nghĩ, không schema] — chỉ sang bước kế khi nhận HTTP 400; `think = 'off'` bỏ hai bước đầu. HTTP 429: nếu thân phản hồi chứa `PerDay` thì `kind = 'quota'`, ngược lại `kind = 'rate'`; HTTP 503 → `kind = 'busy'`; mã khác không phải 200 hoặc không có chữ trả về → `kind = 'bad'`; không có khóa → `kind = 'nokey'`.
  - Hệ thống chỉ dẫn (`SYSTEM_PROMPT`) và `responseSchema` đúng như Global Constraints (ba trường `tomtat`, `chitiet`, `dapan`, cả ba bắt buộc).

- [ ] **Step 1: Viết test lỗi** — `aiParse.test.ts`: JSON thường, JSON trong rào ```json, mảng thay chuỗi, thiếu `tomtat`, văn bản không phải JSON → `detail` giữ nguyên văn bản, chuỗi dài 3000 ký tự bị cắt 1500. `aiPrompt.test.ts`: câu `mc` có đáp án đúng "Chuột" → phần chữ chứa "Chuột" ở dòng đáp án đúng và không chứa "A." hoặc "B."; câu `grid` bỏ dòng `correct: null`; câu có ảnh đáp án sinh `inline_data` với `mime_type` đúng; câu `hot` mô tả vùng. `gemini.test.ts` (`fetchFn` giả): 400 ở bước đầu rồi 200 ở bước hai → thành công và hai yêu cầu có `thinkingConfig` khác nhau; 429 thân chứa `PerDay` → `kind 'quota'`, thân khác → `kind 'rate'`; 503 → `'busy'`; không có `candidates` → `'bad'`; không khóa → `'nokey'` và không gọi `fetchFn`; yêu cầu có header `x-goog-api-key` và **không** có tên học sinh.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** readImage qua StorageGateway theo object key, trả null khi thiếu; khóa Gemini/pepper nằm trong Edge secrets, không đọc filesystem trên Edge.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: lược đồ AI, máy khách Gemini và xử lý kết quả`.

### Task 5: Hàng đợi AI bền vững và API giáo viên

**Files:**
- Create: supabase/functions/ai-worker/index.ts, supabase/functions/api/ai/jobs.ts, supabase/functions/api/routes/teacherAi.ts.
- Modify: migration 20261215000600_ai.sql (ai_jobs, lease, next_run_at và RPC claim/complete/fail), cấu hình lịch gọi worker.
- Test: supabase/tests/api/aiJobs.test.ts, aiWorker.test.ts, teacherAi.test.ts.

**Interfaces:** giữ GET /api/teacher/ai/settings, PUT /enabled, GET /topics, POST /runs, POST /runs/:topicId/stop, GET /runs/:topicId và quyền như Plan 0. POST /runs trả 202 sau khi lưu run/jobs; không giữ request tới khi tạo hết lời giải. Job RPC claim duy nhất một câu đang đến hạn, worker xử lý một câu mỗi lần, lưu kết quả rồi thoát. Tiến độ/khóa chạy ở PostgreSQL.

- [ ] **Step 1: Viết test lỗi** — hai giáo viên start đồng thời chỉ một run; job đã có lời giải hợp lệ được bỏ qua; quota giữ câu đã xong, lần bấm sau làm tiếp; rate/busy lên lịch next_run_at thay vì sleep; quota tính từng outbound request kể cả retry/fallback; worker chết hết lease làm run paused/error; stop không claim thêm; câu đổi phiên bản giữa lúc gọi AI không được gắn lời giải cũ. Teacher thường không tạo AI kho chung, admin được; chủ đề người khác 403; không khóa 400; bật AI lúc thi 409 và không đổi trạng thái phục hồi.
- [ ] **Step 2: Chạy** npm run test:api -- aiJobs aiWorker teacherAi → FAIL.
- [ ] **Step 3: Cài đặt** ai_jobs, RPC và worker theo Task 0.5; timeout HTTP, lease 120 giây; lịch một phút chỉ phục vụ run đã được giáo viên bấm chạy. Không giữ khóa bằng biến mô-đun, không sleep dài, không reset mọi run khi một Edge instance khởi tạo.
- [ ] **Step 4: Chạy** test API/RPC local → PASS; xác nhận job không chạy khi chưa có run running.
- [ ] **Step 5: Commit** feat: AI jobs cho Supabase Edge.

### Task 6: API và giao diện học sinh xem lời giải AI

**Files:**
- Create: `packages/shared/src/aiText.ts`, `supabase/functions/api/routes/studentAi.ts`, `apps/web/src/pages/student/components/AiBox.tsx`, `apps/web/src/pages/student/components/AiModal.tsx`
- Modify: `supabase/functions/api/routes/studentQuiz.ts` (mỗi câu của `start` có `ai: boolean`), `apps/web/src/pages/student/QuizPage.tsx`, `packages/shared/src/index.ts`
- Test: `packages/shared/test/aiText.test.ts`, `supabase/tests/api/studentAi.test.ts`, `apps/web/src/pages/student/AiBox.test.tsx`

**Interfaces:**
- Consumes: `ai_explanations`, `schools.ai_enabled`.
- API lời giải nhận attemptId để xác minh chủ bài và câu nằm trong phiên bản của lượt đó, rồi so version_hash với contentHash câu trong snapshot. Không chỉ kiểm tra cùng khối hoặc lấy lời giải theo questionId hiện tại; test học sinh khác/lượt khác/câu đã sửa không được đọc nhầm lời giải. Cache UI xóa khi đổi lượt hoặc runtime AI tắt.
- Produces:
  - `formatAiText(text: string): string` (`@ic3/shared`) — thoát ký tự HTML trước, rồi đổi `**đậm**` thành `<b>…</b>`, dòng bắt đầu bằng `- ` hoặc `* ` thành `<ul><li>`, các dòng khác thành `<p>`; không để lọt thẻ HTML tùy ý.
  - `GET /api/student/questions/:questionId/ai?attemptId=…` → `{ summary: string; detail: string; answer: string }`; 403 `{ error: 'Thầy cô đang khóa chức năng AI' }` khi AI tắt, kể cả do đang thi; kiểm tra ở máy chủ mỗi yêu cầu, không chỉ ẩn nút. 404 khi chưa có lời giải hợp lệ hoặc câu không được phép truy cập. Lượt làm đang dùng snapshot cũ không được nhận lời giải của bản câu đã sửa; nếu không còn lời giải khớp snapshot thì trả 404.
  - `start` (Kế hoạch 2): mỗi câu có `ai: boolean` — `true` chỉ khi công tắc bật và có lời giải hợp lệ; nút AI chỉ hiện ở câu `ai: true`. Kiểm tra AI phải khớp version_id của lượt; không gọi lại Gemini từ trình duyệt.
  - `AiBox` (dưới câu hỏi, chữ 20px): bấm nút "✨ AI" → "Đang hỏi AI, em chờ một chút nhé..." kèm biểu tượng quay, rồi hiện `summary` (`formatAiText`) hoặc "Bấm nút bên dưới để xem lời giải." khi `summary` rỗng, cùng nút "Xem chi tiết" và dòng nhỏ "AI gợi ý, em hỏi thầy cô nếu chưa rõ."; `AiModal` (chữ 21px): `detail` trước, rồi khối **Đáp án** viền xanh lá ở cuối cùng (chữ 24px); đóng bằng nút Đóng, phím Esc hoặc bấm ra ngoài.

- [ ] **Step 1: Test lỗi** — `aiText.test.ts`: `<script>x</script>` thành chữ thường đã thoát; `**a**` → `<b>a</b>`; hai dòng `- x`, `- y` → một `<ul>` hai `<li>`; dòng trống bị bỏ. `studentAi.test.ts`: công tắc tắt → 403; chưa có lời giải → 404 đúng câu thông báo; sửa câu (cập nhật `questions.updated_at`) → 404; học sinh khối khác → 404; hợp lệ → 3 trường; `start` đặt `ai: true` đúng câu có lời giải khi công tắc bật và toàn bộ `false` khi tắt. `AiBox.test.tsx`: câu `ai: false` không có nút AI; bấm nút → thấy chữ "Đang hỏi AI, em chờ một chút nhé..."; có `summary` → thấy `summary` và nút "Xem chi tiết"; bấm nút → hộp thoại, trong DOM khối "Đáp án" nằm **sau** phần chi tiết (`compareDocumentPosition`); Esc đóng hộp thoại; API trả 404 → thấy câu thông báo lỗi trong hộp xanh đỏ nhạt, nút AI bật lại.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** (`AiBox` nhớ kết quả theo attemptId/questionId/contentHash trong bộ nhớ trang để bấm lại không gọi lại API).
- [ ] **Bổ sung UI/test:** nhãn nút chi tiết là “Xem chi tiết”; dialog hiện detail rồi đáp án. Khi nhận trạng thái thi bật, đóng dialog, bỏ gợi ý/cache AI đang hiển thị và ẩn nút; gọi API trực tiếp cũng 403. Lời giải cũ trong bộ nhớ không được xuất hiện cho snapshot khác.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: học sinh xem lời giải AI`.

### Task 7: Trang AI của giáo viên và nhập lời giải cũ

**Files:**
- Create: `apps/web/src/pages/teacher/AiPage.tsx`, `tools/import/importAi.ts`
- Modify: `apps/web/src/App.tsx`, `TeacherLayout.tsx` (mục Trợ lý AI), `legacy/ExportAll.gs` (xuất `ai.json`), `tools/import/importLegacy.ts` (gọi `importAi`)
- Test: `apps/web/src/pages/teacher/AiPage.test.tsx`, `supabase/tests/api/importAi.test.ts`

**Interfaces:**
- Consumes: API Task 5; `ai.json = [{sourceKey,topicId,qid,ver,expectedVer,s,d,a,at}]` xuất từ Firebase `ai/{Mã}_{câu}` và `meta-ver.json`. Bộ xuất ghép bằng topicId/itemId đã biết, giữ cả bản lệch phiên bản để báo cáo; không tách khóa tùy tiện theo dấu gạch dưới. `expectedVer = quizVerOf(metaVer,topicId) + 'b'`; nếu revision đổi giữa lúc xuất, xuất lại phần bị ảnh hưởng.
- Produces: `importAi(pool, dir): Promise<{ imported: number; skipped: number }>` — ghép theo `questions.legacy_id = qid` trong chủ đề, chỉ kích hoạt khi `d` không rỗng, `ver === expectedVer`, đúng dạng câu nguồn hỗ trợ và dữ liệu đề/ảnh/đáp án cùng lần xuất nhất quán. Sau đó mới lưu `summary = s`, `detail = d`, `answer = a`, `model = 'legacy'`, version_hash khớp contentHash của câu. Bản thiếu/lệch version, câu không khớp hoặc ảnh/đáp án nguồn lỗi giữ trong báo cáo có sourceKey/lý do; không gắn hash mới để hợp thức hóa bản stale; chạy lại không nhân đôi. `AiPage`: công tắc bật/tắt AI của trường kèm dòng "Hôm nay đã dùng x/y lượt" (từ `usage`), bảng chủ đề (chọn khối) với cột Đã có/Tổng và nút **Tạo lời giải** / **Dừng**; khi `state = 'running'` hỏi `GET /api/teacher/ai/runs/:topicId` mỗi 3 giây và cập nhật số liệu, hiện ký tự quay; khi `paused` hiện lý do: `quota` → "Hết hạn mức hôm nay, mai bấm chạy tiếp", `busy` → "Gemini đang quá tải, thử lại sau ít phút", `error` → lời nhắn lỗi, `stopped` → "Đã dừng"; giáo viên thường không thấy nút "Tạo lời giải" ở chủ đề chung (chỉ trạng thái).
- Bổ sung nghiệm thu nhập AI: cùng qid nhưng ver cũ không được hiện cho học sinh; thiếu expectedVer cũng không được tự coi là hợp lệ. Báo cáo nhập phân biệt lệch phiên bản/không khớp câu/thiếu nội dung/nguồn đề lỗi.

- [ ] **Step 1: Test lỗi** — `importAi.test.ts`: một bản ghi khớp `legacy_id` được nhập, một bản ghi không khớp tính vào `skipped`, chạy lần hai `imported` vẫn là tổng số dòng (không nhân đôi). `AiPage.test.tsx` (hẹn giờ giả): (a) bấm "Tạo lời giải" gọi `POST /runs`; (b) khi trạng thái `running` số "Đã có" tăng sau mỗi lần hỏi 3 giây; (c) `pausedReason: 'quota'` hiện đúng câu "Hết hạn mức hôm nay, mai bấm chạy tiếp" và nút "Tạo lời giải" bật lại; (d) API trả 409 hiện thông báo "Đang tạo lời giải cho bài khác"; (e) công tắc đổi gọi `PUT /enabled`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt**.
- [ ] **Step 4: Chạy** toàn bộ `npm test` ở mọi workspace → PASS; thử bằng tay với khóa thật: đặt `AI_DAILY_LIMIT=3`, chạy một chủ đề nhỏ, thấy dừng ở `quota`, rồi đọc thử lời giải ở trang học sinh; đọc kỹ chất lượng lời giải, đặc biệt câu có hình và câu `hot`.
- [ ] **Step 5: Commit** `feat: trang AI của giáo viên và nhập lời giải cũ`.
