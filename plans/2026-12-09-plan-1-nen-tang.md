# IC3 Plan 1 — Nền tảng Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng khung dự án (API + giao diện + PostgreSQL), đăng nhập giáo viên và học sinh (PIN), và nhập dữ liệu cũ (lớp, học sinh, kho câu hỏi, bài nộp) từ Firebase/Forms.

**Architecture:** React/Vite trên Cloudflare Pages; TypeScript/Hono API trên Supabase Edge Functions, PostgreSQL RPC và Supabase Storage theo [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Client đảm nhiệm cache, giao diện, tính toán hiển thị và đồng bộ theo thay đổi; máy chủ giữ các quyết định có thẩm quyền.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage; IndexedDB/Cache Storage; Supabase CLI, Vitest và Testing Library. Node + pg chỉ cho công cụ nhập/seed cục bộ.

**Spec:** `plans/2026-12-09-ic3-nodejs-postgres-design.md`; bổ sung và các điểm còn mở: [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

**Nền tảng đã chốt:** [Cloudflare Pages + Supabase, ưu tiên client](2026-12-15-plan-0-cloudflare-supabase-client.md). Đọc Plan 0 trước khi triển khai: bảng chuyển đổi trong đó thay mọi chỉ dẫn framework/Pool/ảnh ổ đĩa/tiến trình nền cũ còn ở các tác vụ dưới đây. Chưa triển khai phần mềm.

## Global Constraints

- Mọi mã bằng **TypeScript** (`strict: true`); thông báo cho người dùng bằng **tiếng Việt**.
- Điểm bài tối đa **1000** (quy đổi làm ở kế hoạch 2; kế hoạch này chỉ lưu `points` gốc của từng câu).
- Kho câu hỏi chung (`topics.kind = 'shared'`) **không bao giờ** sửa/xóa qua API; câu riêng của giáo viên (`kind = 'teacher'`) do chủ sở hữu quản lý.
- API phát đề không chứa đáp án đúng. API xem lại được trả đáp án theo Kế hoạch 2; hỗ trợ AI khi luyện tập theo Kế hoạch 5 được trả lời giải kèm đáp án. Chế độ thi tự tắt quyền đọc AI theo Kế hoạch 6.
- Câu mới mặc định `required = true`; giáo viên được bỏ chọn. Giáo viên phải khai báo đủ đáp án đúng, kể cả từng dòng câu bảng, trước khi lưu.
- Ngoại lệ bảo toàn dữ liệu nhập cũ: vẫn nhập câu thiếu đáp án/vùng đúng và báo mã đề + câu/dòng thiếu. Đề đó chưa được giao hoặc tạo lượt mới tới khi hoàn thiện; không tự điền đáp án hoặc bỏ câu/dòng để coi là đủ. Báo cáo nhập phải liệt kê đề chưa sẵn sàng, kể cả hot còn thiếu vùng đúng trước Kế hoạch 5.
- Lớp luôn là chuỗi (`"5.10"`); ngày là `yyyy-mm-dd`; tên lớp tùy chỉnh được (không chỉ `khối.số`).
- Giai đoạn thử nghiệm: không viết hàm sửa dữ liệu cũ; bảo mật nâng cao hoãn lại (nhưng băm mật khẩu/PIN và giới hạn thử sai vẫn có).
- Mật khẩu tạm `123456` của `phamvilien` chỉ là giá trị khởi tạo truyền qua dòng lệnh; CSDL chỉ lưu bản băm.
- Phát triển local bằng Supabase CLI và Vite; CSDL thử nghiệm local tách khỏi production. Không chạy docker-compose API hoặc dựng Node server thường trực.

## Review Focus

- Hai học sinh trùng họ tên trong cùng lớp: nhập dữ liệu không được gộp hoặc làm mất một em.
- Tên có dấu/khoảng trắng thừa/viết hoa khác nhau giữa `cls`, `sub` (so khớp tên khi nhập bài nộp): so khớp bỏ khoảng trắng thừa, không phân biệt hoa thường; bài không khớp được thì báo trong báo cáo nhập, không bỏ im lặng.
- Chạy bộ nhập hai lần: không nhân đôi dữ liệu.
- Câu hỏi có hình trong đáp án hoặc hình lớn: file ảnh được tạo, trùng ảnh dùng lại một file.
- Đăng nhập học sinh sai PIN nhiều lần: bị khóa tạm, không lộ PIN đúng hay sai ở chỗ nào.
- Học sinh gọi API giáo viên (và ngược lại): luôn 401/403.

---

### Task 1: Khung Cloudflare Pages, Edge API và local Supabase

**Files:**
- Create: package.json (workspaces apps/*, packages/*), .env.example, .gitignore, tsconfig.base.json, supabase/config.toml.
- Create: apps/web/functions/api/[[path]].ts, apps/web/public/_routes.json; supabase/functions/api/{app,index}.ts và supabase/functions/_shared/{db,session,password}.ts.
- Test: supabase/tests/api/health.test.ts và proxy.test.ts.

**Interfaces:** createApi(deps: { db: ApiDb; config: ApiConfig }): Hono; ApiDb.rpc<T>(name, args): Promise<T>. GET /api/health trả {ok:true,db:true} khi RPC health thành công; lỗi DB trả 503. ApiConfig đọc SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_ORIGIN, SECRET_PEPPER tại Edge. Pages chỉ có API_ORIGIN, APP_ORIGIN và cấu hình proxy; không nhận khóa CSDL đặc quyền. Không có listen/getPool/port API thường trực.

- [ ] **Step 1: Viết test lỗi** — app.request(Request) kiểm tra health 200/503; proxy giữ query/body/Set-Cookie, không đổi đích theo dữ liệu client; bundle web không có secrets.
- [ ] **Step 2: Chạy** npm run test:api → FAIL.
- [ ] **Step 3: Cài đặt** theo Plan 0; Supabase CLI cho DB/Edge local; Vite proxy /api tới Edge local với path rewrite, Pages proxy cùng origin khi deploy. Node chỉ phục vụ công cụ và build.
- [ ] **Step 4: Chạy** npm run test:api và thử qua local Supabase → PASS.
- [ ] **Step 5: Commit** feat: Cloudflare Pages và Supabase Edge API.

### Task 2: Lược đồ CSDL và migration

**Files:**
- Create: `supabase/migrations/20261215000100_core.sql`, `supabase/tests/api/helpers/testDb.ts`
- Modify: package.json gốc (scripts migrate:local, migrate:test qua Supabase CLI; DB thử nghiệm chỉ local).
- Test: `supabase/tests/api/schema.test.ts`

**Interfaces:**
- Consumes: cấu hình Supabase local và ApiDb của Task 1.
- Produces: resetTestDb(): Promise<Pool> cho fixture/assertion SQL quản trị local sau khi CLI db reset; Pool chỉ ở công cụ/test Node, không phải phụ thuộc của API Edge. Các bảng dưới đây giữ hợp đồng nghiệp vụ, cùng bảng phiên và revision trong Plan 0.

Bảng trong `20261215000100_core.sql` (`id` là `uuid default gen_random_uuid()` trừ khi ghi khác):
- `schools(id, name text not null)`.
- `users(id, school_id → schools, username text unique not null, password_hash text not null, display_name text not null, role text check in ('admin','teacher'), must_change_password boolean not null default true)`.
- `classes(id, school_id, teacher_id → users, khoi smallint check 3..5, name text not null, note text not null default '', locked boolean not null default true, unique(school_id, name))`.
- `students(id, class_id → classes on delete cascade, full_name text not null, name_key text not null, note text not null default '', pin_hash text, unique(class_id, name_key))` — `name_key` = tên đã chuẩn hóa (`normName`, Task 7). Nhóm tên trùng trong cùng lớp thêm hậu tố A, B, C… theo thứ tự danh sách nguồn từ trên xuống; giữ ánh xạ tên nguồn để phát hiện bài nộp khớp nhiều em, không tự gán cho em A.
- `topics(id text primary key, khoi smallint, chude text, test text, kind text check in ('shared','teacher'), owner_id uuid null → users, legacy_form_id text null)` — `id` giữ nguyên Mã test cũ (`TP5CD03T01`).
- `questions(id uuid, topic_id → topics on delete cascade, position int, legacy_id text, qtype text check in ('mc','cb','grid','hot'), body text not null, options jsonb not null default '[]', rows jsonb null, answer jsonb not null, points numeric not null, image text null, required boolean not null default true, unique(topic_id, position))` — `options` là mảng `{ text: string, image?: string }`; `rows` (câu bảng) là mảng `{ text: string, correct: string|null, points: number }`; `correct: null` chỉ để phát hiện dữ liệu cũ chưa hợp lệ, không cho lưu câu mới như vậy. `answer` cho `mc`/`cb` là mảng chỉ số đáp án đúng; ảnh là đường dẫn tương đối trong `storage/`.
- `submissions(id, student_id → students, class_id, topic_id, submitted_at timestamptz, day date, score numeric null, passed boolean null, task_no int not null default 0, machine text not null default '', legacy_key text unique)`.

- [ ] **Step 1: Test lỗi** — `schema.test.ts`: (a) sau `resetTestDb()` truy vấn `information_schema` thấy đủ 7 bảng trên; (b) chèn hai `users` cùng `username` → lỗi `23505`; (c) chèn hai `students` cùng `class_id` và `name_key` → lỗi `23505`; (d) `classes.khoi = 6` → lỗi check.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết** migration timestamp Supabase và resetTestDb dùng CLI db reset trên project local. Helper từ chối URL production; fixtures có thể dùng Pool quản trị local, API chỉ dùng ApiDb/RPC. Thêm RPC health và bảng phiên theo Plan 0.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: lược đồ CSDL cốt lõi`.

### Task 3: Đăng nhập giáo viên

**Files:**
- Create: `supabase/functions/api/auth/password.ts`, `supabase/functions/api/auth/plugin.ts`, `supabase/functions/api/routes/teacherAuth.ts`, `tools/scripts/seedTeacher.ts`
- Modify: `supabase/functions/api/app.ts` (đăng ký plugin và route)
- Test: `supabase/tests/api/teacherAuth.test.ts`

**Interfaces:**
- Consumes: `createApi`, `resetTestDb`.
- Produces: `hashSecret(plain: string): Promise<string>`, `verifySecret(plain: string, hash: string): Promise<boolean>` (Web Crypto PBKDF2 + pepper theo Plan 0); middleware `requireTeacher` (Hono middleware → 401 nếu chưa đăng nhập hoặc token không phải giáo viên; gắn `context actor = { kind: 'teacher', id, schoolId, role }`); `POST /api/auth/login {username,password}` → 200 `{ displayName, mustChangePassword }` + cookie httpOnly `ic3_session`, hoặc 401 `{ error: 'Sai tên đăng nhập hoặc mật khẩu' }`; `POST /api/auth/change-password {oldPassword,newPassword}` (newPassword ≥ 8 ký tự, khác mật khẩu cũ) → 204 và xóa `must_change_password`; `GET /api/auth/me` → thông tin người dùng; `POST /api/auth/logout`; `seedTeacher(pool, { school: string, username: string, password: string, displayName: string }): Promise<void>` (idempotent theo `username`) và lệnh `npm run seed:teacher -- phamvilien 123456 "Phạm Vĩ Liên" "Trường mặc định"`.

- [ ] **Step 1: Test lỗi** — `teacherAuth.test.ts`: seed `phamvilien/123456`; đăng nhập đúng → 200, `mustChangePassword: true`, có cookie; sai mật khẩu và tên không tồn tại cùng trả 401 cùng nội dung; `/api/auth/me` không cookie → 401, có cookie → 200; đổi mật khẩu với `newPassword: '123'` → 400; đổi hợp lệ → 204, đăng nhập lại bằng mật khẩu mới thì `mustChangePassword: false`; seed hai lần không tạo bản sao.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** hashSecret/verifySecret bằng Web Crypto PBKDF2 + pepper theo Plan 0; phiên opaque 12 giờ qua cookie HttpOnly cùng origin, lưu SHA-256 token ở app_sessions. requireTeacher là Hono middleware đọc actor từ phiên. Không dùng JWT tự ký/Fastify hoặc native addon.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: đăng nhập giáo viên và lệnh seed`.

### Task 4: Đăng nhập học sinh bằng PIN

**Files:**
- Create: `supabase/functions/api/routes/studentAuth.ts`, `supabase/functions/api/routes/classPins.ts`, `supabase/functions/api/lib/pin.ts`
- Modify: `supabase/functions/api/auth/plugin.ts` (thêm `requireStudent`), `supabase/functions/api/app.ts`
- Test: `supabase/tests/api/studentAuth.test.ts`

**Interfaces:**
- Consumes: `hashSecret`, `verifySecret`, `requireTeacher`.
- Produces: `generatePin(): string` (4 chữ số, giữ cả số 0 đầu); `GET /api/public/classes` → `[{ id, name, khoi, school }]` (chỉ lớp `locked = false` hoặc mọi lớp — ở kế hoạch này trả mọi lớp; lọc theo điểm danh làm ở kế hoạch điểm danh); `GET /api/public/classes/:classId/students` → `[{ id, fullName }]` (không có PIN, không có ghi chú); `POST /api/student/login {studentId, pin}` → 200 `{ fullName, classId }` + cookie `ic3_session`, 401 `{ error: 'Sai mã PIN' }`; giới hạn 5 lần sai/phút/`studentId` rồi trả 429 `{ error: 'Em thử lại sau ít phút nhé' }`; `requireStudent` gắn `req.user = { kind: 'student', id, classId }`; `POST /api/classes/:classId/pins/reset` (giáo viên chủ lớp) → `[{ studentId, fullName, pin }]` (PIN rõ chỉ trả một lần lúc này, CSDL lưu băm).

- [ ] **Step 1: Test lỗi** — `studentAuth.test.ts`: danh sách học sinh công khai không chứa trường `pin`/`note`; đặt lại PIN trả 4 chữ số và đăng nhập được bằng đúng PIN; sai PIN 5 lần rồi lần thứ 6 (kể cả đúng PIN) → 429; học sinh gọi `/api/classes/:id/pins/reset` → 403; giáo viên lớp khác → 403; cookie học sinh gọi route `requireTeacher` → 401.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** giới hạn thử sai bằng RPC nguyên tử lưu PostgreSQL theo studentId/cửa sổ thời gian; middleware phiên opaque cho requireStudent. Không đếm bằng RAM của instance; kiểm tra roster khi POST login.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Commit** `feat: đăng nhập học sinh bằng PIN`.

### Task 5: Khung giao diện và màn hình đăng nhập

**Files:**
- Create: `apps/web/` (Vite React TS), `apps/web/src/lib/api.ts`, `apps/web/src/pages/teacher/LoginPage.tsx`, `apps/web/src/pages/student/LoginPage.tsx`, `apps/web/src/App.tsx`
- Modify: apps/web/vite.config.ts (proxy /api tới http://127.0.0.1:54321/functions/v1/api, giữ cookie cùng origin; production dùng Pages Function).
- Test: `apps/web/src/pages/student/LoginPage.test.tsx`, `apps/web/src/pages/teacher/LoginPage.test.tsx`
- Create: `apps/web/src/pages/teacher/ChangePasswordPage.tsx`; Test: `apps/web/src/pages/teacher/ChangePasswordPage.test.tsx`.

**Interfaces:**
- Consumes: các route của Task 3–4.
- Produces: `apiFetch<T>(path: string, init?: RequestInit): Promise<T>` (gửi cookie, ném `ApiError { status: number; message: string }` với `message` lấy từ `{ error }`); route `/` (học sinh), `/giao-vien` (giáo viên).

Học sinh: chọn lớp (`Select` của shadcn), chọn tên, nhập PIN 4 số (`InputOTP`), nút "Vào làm bài"; sai PIN hiện đúng thông báo từ API. Giáo viên: tên đăng nhập + mật khẩu; nếu `mustChangePassword` thì chuyển sang màn đổi mật khẩu. Cỡ chữ lớn cho học sinh tiểu học.

Trang `/giao-vien/doi-mat-khau` có mật khẩu cũ, mật khẩu mới và nhập lại mật khẩu mới; gọi API Task 3, hiện lỗi tiếng Việt, giữ trang khi lỗi và chuyển tới Tổng quan khi thành công. Không cho bỏ qua trang này để vào trang giáo viên khi `mustChangePassword = true`. Thêm kiểm thử mật khẩu mới quá ngắn, nhập lại không khớp, mật khẩu cũ sai và đổi thành công rồi đăng nhập lại.

- [ ] **Step 1: Test lỗi** — render `student/LoginPage` với `fetch` giả: danh sách lớp hiện; chọn lớp → gọi `/api/public/classes/{id}/students`; nhập PIN sai (API trả 401) → thấy chữ "Sai mã PIN"; render `teacher/LoginPage`: `mustChangePassword: true` thì điều hướng tới `/giao-vien/doi-mat-khau`.
- [ ] **Step 2: Chạy** `npm -w apps/web test` → FAIL.
- [ ] **Step 3: Cài đặt** Vite + Tailwind + `npx shadcn@latest init` rồi thêm `button`, `select`, `input`, `input-otp`, `card`, `label`; React Router; trang như trên.
- [ ] **Step 4: Chạy** test → PASS; chạy npm run dev:web và npm run dev:api rồi xác nhận luồng đổi mật khẩu lần đầu.
- [ ] **Step 5: Commit** `feat: khung giao diện và đăng nhập`.

### Task 6: Xuất dữ liệu cũ từ Apps Script

**Files:**
- Create: `legacy/ExportAll.gs` (dán vào dự án **IC3 Admin**), `legacy/README.md` (cách chạy và nơi đặt file xuất)
- Test: không có test tự động (Apps Script); kiểm tra bằng Task 7 với tệp xuất thật.

**Interfaces:**
- Produces: hàm `exportAll()` ghi vào một thư mục Drive các tệp JSON (người dùng tải về `data/export/`): `classes.json` (`[{lop,khoi,students:string[],ghichu?,per?,khoa?,days?}]` từ `cls/*`, giữ ghi chú lớp `ghichu` và học sinh `per[].g`), `topics.json` (từ `meta/topics`), `questions/{Mã}.json` (`{id,items:[{id,q,t:'mc'|'cb'|'grid'|'hot',o,oi,r,c,img,key,points,required}]}` — đáp án/điểm/required đọc từ Form và Forms API bằng helper riêng của bộ xuất; ảnh dạng `data:` URI), `submissions.json` (từ `sub/*`, giữ `{key,ts,name,lop,day,khoi,cd,t,id,got,thr,kq,no,may}` với `key` = mã tài liệu và `ts` = ISO UTC từ epoch milliseconds). Xuất thêm `sd.json`, `rv.json`, `hotspots.json`, `meta-ver.json` để đối chiếu, giữ khóa nguồn và trường thiếu/null; không dựng snapshot lịch sử từ đề hiện tại. Chia tệp theo từng test để không vượt giới hạn thời gian 6 phút; chạy tiếp theo exportRunId + phiên bản nguồn, không trộn các lần xuất. Manifest ghi schemaVersion/exportedAt/timezone, fingerprint mã, số lượng và warnings. `EXPORT_DONE` phải thuộc từng run và phiên bản.

- [ ] **Step 1: Viết** `ExportAll.gs` với helper tên `export*`, dùng `quizBuild`, `apiGet`, `fbQuery` có ở dự án giáo viên. **CB-01 đã xác nhận `quizRaw` và `keyOf` chỉ có ở dự án học sinh**, không gọi trực tiếp hai hàm đó ở giáo viên. Đối chiếu [hợp đồng nguồn](reviews/CB-01-legacy-contract.md); Forms API itemId hex phải đổi sang ID câu thập phân, grid giữ questionId/đáp án/điểm từng dòng. Form hoặc ảnh đọc lỗi phải nằm trong báo cáo, không âm thầm bỏ câu.
- [ ] **Step 2: Chạy** `exportAll()` trên dự án thật; tải thư mục về `data/export/` (không commit; thêm vào `.gitignore`).
- [ ] **Step 3: Xác nhận** `topics.json` có đủ test và `questions/` có một tệp cho mỗi test; ghi số lượng vào `legacy/README.md`.
- [ ] **Step 4: Commit** `feat: bộ xuất dữ liệu cũ`.

### Task 7: Bộ nhập dữ liệu cũ vào PostgreSQL

**Files:**
- Create: `tools/import/normName.ts`, `tools/import/images.ts`, `tools/import/importLegacy.ts`, `tools/scripts/import.ts`
- Create (fixture): `supabase/tests/api/fixtures/export/` (một lớp có hai em trùng tên, hai test — một có câu `grid` và hình, một có câu `cb` — và ba bài nộp, trong đó một bài có tên không khớp học sinh nào)
- Test: `supabase/tests/api/import.test.ts`

**Interfaces:**
- Consumes: `resetTestDb`, `hashSecret`, `generatePin` (Task 4), cấu trúc JSON của Task 6.
- Theo CB-01: ánh xạ `cls.ghichu` → ghi chú lớp và `cls.per[].g` → ghi chú học sinh; chấp nhận tên lớp ghép như `4.G1`. Giữ thứ tự nguồn trước khi sắp xếp. Bài cũ chỉ dùng để đối chiếu theo quyết định đã chốt; lưu got/thr/kq và bản ghi nguồn, không lấy raw_total hiện tại để quy đổi lịch sử. Chủ dự án không nhớ chắc đã đổi thang điểm; tổng điểm lịch sử coi là chưa xác định nếu không có bằng chứng riêng. CB-04 phải cụ thể hóa nơi lưu bản gốc trước NT-08.
- Bổ sung hợp đồng xuất/nhập câu: `items[].required` lấy cờ bắt buộc của câu nguồn; mặc định `true` khi tệp cũ thiếu trường. Lưu vào `questions.required`. Nhập lần hai giữ `pin_hash` của học sinh đã có và giữ tệp PIN lần đầu; không ghi đè tệp bằng PIN ngẫu nhiên mới. Bài nộp không khớp hoặc khớp nhiều học sinh giữ nguyên bản ghi nguồn trong báo cáo đối chiếu, không chỉ ghi mã rồi bỏ dữ liệu.
- Khi nhập lại mà mất tệp PIN, giữ nguyên mọi pin_hash; không phát sinh/reset PIN cho học sinh đã có và không xuất PIN giả hoặc trống như một bản PIN hợp lệ. Mở rộng ImportReport: `pinsFile: string | null`, `warnings: string[]`; không còn tệp hợp lệ để trả thì pinsFile=null và cảnh báo “Không tìm thấy tệp PIN đã cấp. Giữ nguyên PIN đang dùng; chỉ đặt lại cho từng học sinh cần cấp lại tại trang Học sinh.” Không hoàn tác việc nhập dữ liệu chỉ vì thiếu tệp PIN. Nếu tệp cũ có nhưng chứa PIN không còn khớp do giáo viên đã reset, cảnh báo tệp cũ thay vì tuyên bố đó là PIN hiện hành.
- Produces: `normName(s: string): string` (cắt khoảng trắng đầu/cuối, gộp khoảng trắng liên tiếp, `normalize('NFC')`, chữ thường); `saveImage(dataUri: string, storage: StorageGateway): Promise<string>` (lưu `images/{sha256}.{ext}`, trả đường dẫn tương đối, dùng lại tệp nếu đã có); `importLegacy(pool: Pool, dir: string, opts: { teacherUsername: string; storage: StorageGateway }): Promise<ImportReport>` với `ImportReport = { classes: number; students: number; topics: number; questions: number; submissions: number; unmatchedSubmissions: string[]; pinsFile: string | null; warnings: string[] }`; lệnh `npm run import -- data/export phamvilien` (ghi `data/pins.csv` gồm lớp, họ tên, PIN rõ để giáo viên in; mọi lớp gắn `teacher_id` của `phamvilien`; mọi test nhập vào có `kind = 'shared'`).

Quy tắc ánh xạ: `t: 'hot'` giữ `qtype = 'hot'` với `options`/`answer` rỗng (vùng đúng nhập ở kế hoạch 5); `mc`/`cb` → `answer` là chỉ số các đáp án trong `key`; `grid` → `rows[].correct` từ `key.rows[].c`, `rows[].points` từ `p`; `points` của câu = tổng điểm các dòng (câu bảng) hoặc `points` của câu; `passed` = `kq === 'Đạt'` (null nếu `kq` rỗng); `submitted_at` từ `ts`.

- [ ] **Step 1: Test lỗi** — `import.test.ts` với fixture: (a) báo cáo đúng số lớp/học sinh/test/câu/bài nộp; (b) hai em trùng tên thành `Tên A`, `Tên B` theo thứ tự nguồn, `name_key` khác nhau; bài nộp chỉ ghi `Tên` được giữ riêng để đối chiếu, không gán cho A/B; (c) bài nộp không khớp tên có trong `unmatchedSubmissions` và không có trong `submissions`; (d) câu `grid` có `rows` với `correct` và `points`; (e) ảnh cùng nội dung chỉ tạo một Storage object; (f) nhập lần hai không tăng số dòng và không đổi PIN/tệp PIN đã xuất; (g) PIN trong CSV khớp `pin_hash`; (h) mọi topic nhập có `kind = 'shared'`, `owner_id` rỗng; (i) cờ `required` được bảo toàn, thiếu trường thì `true`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** theo quy tắc ánh xạ; mỗi bảng ghi bằng `insert ... on conflict do nothing` (nhập lại không tạo bản sao); chạy trong một giao dịch cho mỗi lớp/test.
- [ ] **Bổ sung test mất tệp PIN:** nhập fixture rồi xóa riêng CSV thử nghiệm, nhập lại → số học sinh và pin_hash không đổi, PIN đã cấp vẫn đăng nhập được, pinsFile=null và có cảnh báo; không gọi reset cả lớp. Tệp CSV có PIN cũ sau khi một em được reset phải được báo là không còn khớp.
- [ ] **Step 4: Chạy** → PASS.
- [ ] **Step 5: Chạy thật** `npm run import -- data/export phamvilien`, đối chiếu số lượng với `legacy/README.md` (Task 6) và mở `data/pins.csv` kiểm tra một lớp; ghi lại bất kỳ bài nộp không khớp nào để quyết định xử lý.
- [ ] **Step 6: Commit** `feat: bộ nhập dữ liệu cũ`.

### Task 8: Màn hình giáo viên kiểm tra dữ liệu đã nhập

**Files:**
- Create: `supabase/functions/api/routes/overview.ts`, `apps/web/src/pages/teacher/OverviewPage.tsx`
- Test: `supabase/tests/api/overview.test.ts`

**Interfaces:**
- Consumes: `requireTeacher`, dữ liệu của Task 7.
- Produces: `GET /api/teacher/overview` → `{ classes: [{ id, name, khoi, students: number }], topics: number, questions: number, submissions: number }` (chỉ lớp của giáo viên đang đăng nhập; số topic/câu là của kho chung); trang `/giao-vien` sau khi đăng nhập hiển thị các số này (để xác nhận bằng mắt rằng nhập đúng).

- [ ] **Step 1: Test lỗi** — sau `importLegacy` fixture và seed hai giáo viên: giáo viên chủ lớp thấy lớp với đúng số học sinh; giáo viên khác thấy `classes: []`; chưa đăng nhập → 401.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Cài đặt** route và trang (thẻ shadcn `Card`).
- [ ] **Step 4: Chạy** test → PASS; mở `/giao-vien` bằng dữ liệu nhập thật và đối chiếu số liệu.
- [ ] **Step 5: Commit** `feat: tổng quan dữ liệu đã nhập`.
