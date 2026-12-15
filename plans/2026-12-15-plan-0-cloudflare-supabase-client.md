# IC3 Plan 0 — Cloudflare Pages + Supabase, ưu tiên client

> Cập nhật ngày 15/12/2026 theo lựa chọn của chủ dự án. Đây là kế hoạch chuyển nền tảng, chưa có mã triển khai. Dùng writing-plans khi cập nhật và thực hiện các tác vụ theo thứ tự dưới đây trước tác vụ tương ứng của Kế hoạch 1–6.

**Goal:** Triển khai miễn phí trong hạn mức cho một trường, khoảng 130 học sinh đồng thời, dùng cache và xử lý tại client để giảm số lần gọi máy chủ.

**Architecture:** React/Vite trên Cloudflare Pages; một Pages Function làm cổng cùng origin cho /api; API TypeScript/Hono chạy bằng Supabase Edge Functions, PostgreSQL và Supabase Storage. Các giao dịch nhạy cảm nằm trong PostgreSQL RPC. Node chỉ dùng cho công cụ xuất/nhập và phát triển cục bộ.

**Tech Stack:** Vite + React + TypeScript + Tailwind + shadcn/ui; IndexedDB + Cache Storage + service worker; Hono + Supabase Edge Functions; supabase-js; PostgreSQL RPC; Supabase CLI; Vitest và Testing Library. Không dựng dịch vụ Node chạy thường trực.

**Spec:** [Thiết kế](2026-12-09-ic3-nodejs-postgres-design.md), [quyết định nghiệp vụ](2026-12-15-quyet-dinh-va-ra-soat.md).

## Phạm vi và cách đọc Kế hoạch 1–6

Tài liệu này quyết định cách triển khai hạ tầng và thay thế chỉ dẫn cũ về Fastify, Pool trong API, cookie JWT, ổ đĩa ảnh và vòng lặp nền. Các luồng nghiệp vụ, nội dung màn hình, URL /api, thông báo và các trường hợp kiểm thử của Kế hoạch 1–6 vẫn áp dụng, cùng các quyết định mới đã chốt.

| Tham chiếu cũ | Thực hiện trên nền tảng đã chọn |
|---|---|
| apps/api/src/routes, auth, lib, grading | supabase/functions/api/routes, auth, lib, grading |
| apps/api/src/app.ts / buildApp / app.inject | supabase/functions/api/app.ts / createApi(deps): Hono / app.request(Request) |
| server.ts và listen | supabase/functions/api/index.ts dùng Deno.serve; không có server.ts |
| Fastify plugin, preHandler, decorator | Hono middleware requireTeacher/requireStudent; actor lấy từ phiên đã xác thực |
| Pool/getPool trong API | ApiDb.rpc(name, args); một RPC cho một thay đổi nghiệp vụ cần giao dịch |
| apps/api/src/import, scripts | tools/import và tools/scripts, Node + pg chỉ cho nhập/seed do người vận hành chạy |
| apps/api/test | supabase/tests/api; test HTTP bằng Hono, kiểm thử RPC bằng CSDL Supabase cục bộ |
| apps/api/migrations/001…007 | supabase/migrations/20261215000100_core.sql … 20261215000700_exam.sql, giữ thứ tự 001–007 |
| node-pg-migrate, docker-compose của API | Supabase CLI start/db reset cho local; db push có bước kiểm tra đích khi triển khai |
| npm -w apps/api test | npm run test:api ở gốc; npm run test:db cho tích hợp local |
| npm -w apps/api run import/seed:teacher | npm run import / npm run seed:teacher ở gốc; chỉ công cụ Node nhận DATABASE_URL |
| storageDir, saveImage ghi đĩa | bucket question-images; StorageGateway.put/get, khóa ảnh theo SHA-256 |
| biến mô-đun khóa AI, sleep kéo dài | ai_jobs + lease/next_run_at trong PostgreSQL, ai-worker ngắn được gọi theo lịch |

Không tạo song song hai API hoặc hai bộ migration. Ví dụ Fastify hoặc chữ ký Pool còn nằm trong tác vụ cũ phải được chuyển theo bảng này; không cài phụ thuộc cũ chỉ để làm đúng ví dụ đó.

## Phân chia công việc

| Client xử lý | Máy chủ quyết định |
|---|---|
| Render, chuyển câu, chọn đáp án, outline, đánh dấu, phóng ảnh | Xác thực, quyền theo trường/giáo viên/lớp, danh sách được đăng nhập |
| Xáo câu/đáp án theo seed; kiểm tra đủ câu bắt buộc trước khi gửi | Kiểm tra lại câu bắt buộc, chấm theo đề đã cố định, ghi bài và chống trùng |
| Cache đề không có đáp án; lưu lựa chọn tức thời vào IndexedDB | Đáp án đúng, điểm, trạng thái đạt, hạn nộp theo giờ CSDL |
| Lọc/sắp xếp dữ liệu đã tải; tính biểu đồ, tổng thống kê và in/PDF | Cấp dữ liệu đúng phạm vi, phiên bản dữ liệu và kiểm tra thay đổi trước khi ghi |
| Đếm ngược cảnh báo/khóa, nhận biết blur/phím, chống trùng sơ bộ | Đếm vi phạm cuối cùng, hủy/mở khóa, khóa ngày và nhật ký |
| Hiển thị gợi ý/lời giải AI đã được cấp, quản lý dialog | Giữ khóa Gemini, cấp quyền đọc AI, tạo lời giải và hạn mức |
| Tiền xử lý ảnh, giới hạn kích thước và xem trước | Kiểm tra lại loại/kích thước ảnh, cấp quyền và lưu Storage |

Client chỉ được dùng dữ liệu đã được máy chủ cấp. Không tải toàn bộ trường hay đáp án đúng về chỉ để lọc/chấm trên trình duyệt. Các phép tổng hợp thuần dùng packages/shared để có một quy tắc duy nhất.

## Task 0.1: Khung triển khai và phiên đăng nhập

**Files:** apps/web/functions/api/[[path]].ts; apps/web/public/_routes.json; supabase/functions/api/{index,app}.ts; supabase/functions/_shared/{db,session,password}.ts; supabase/config.toml; .env.example.

- Pages Function chỉ chạy cho /api/*, không bắt mọi request tệp tĩnh. Proxy tới /functions/v1/api; giữ method, body, query và các header cho phép, chuyển đúng Set-Cookie, không làm open proxy. Chặn đích ngoài project đã cấu hình.
- API giữ đường dẫn nghiệp vụ /api của các kế hoạch. createApi(deps) tạo Hono app; ApiDb có rpc<T>(name: string, args: Record<string,unknown>): Promise<T>. Không dùng Supabase-js nhiều bước để giả lập một giao dịch.
- supabase/config.toml đặt verify_jwt=false riêng function api vì ứng dụng dùng phiên opaque; từng route riêng bắt buộc middleware phiên của ứng dụng, chỉ health/login/public được miễn. ai-worker dùng AI_WORKER_SECRET, từ chối request thiếu/sai secret; lịch gọi dùng secret từ Vault, không chép key vào SQL được commit. Không mở một API service-role dùng chung không kiểm tra danh tính.
- Khai báo @ic3/shared tại supabase/functions/deno.json trỏ packages/shared/src/index.ts; Vite và công cụ Node dùng cùng workspace. Module shared không phụ thuộc DOM/Deno/Node riêng; không sao chép hai bản quy tắc.
- Dùng phiên opaque thay JWT tự ký: token ngẫu nhiên 32 byte, cookie ic3_session, HttpOnly, Secure trên HTTPS, SameSite=Lax, Path=/, hạn 12 giờ. Chỉ lưu SHA-256 token ở bảng app_sessions; actor kind/id được lấy từ phiên ở máy chủ, không từ request body. Cookie đi qua origin Pages để không phụ thuộc cookie bên thứ ba.
- Migration 001 thêm app_sessions(id, token_hash unique, kind, user_id nullable, student_id nullable, expires_at, revoked_at); check đúng một actor; phiên học sinh tham chiếu studentId, không chốt vĩnh viễn quyền lớp trong cookie. Logout thu hồi phiên; đổi mật khẩu thu hồi phiên khác.
- Giữ username/mật khẩu giáo viên và chọn lớp/tên/PIN học sinh; không bắt học sinh có email hay tài khoản Google. Không tạo tài khoản Auth mới cho mỗi lần vào lớp. Tất cả dữ liệu ứng dụng đi qua API; không dùng Supabase Auth hoặc Realtime như một điều kiện để học sinh đăng nhập.
- Băm secret bằng PBKDF2-HMAC-SHA256 qua Web Crypto, 600.000 vòng, salt ngẫu nhiên 16 byte; dùng HMAC với SECRET_PEPPER trước PBKDF2 để bảo vệ PIN ngắn khi chỉ CSDL bị lộ. Lưu định dạng có phiên bản/iterations/salt/hash. tools Node dùng cùng thuật toán; không dùng @node-rs/argon2 trong Edge. Pepper chỉ ở Edge và môi trường nhập có bảo vệ, không ở browser/CSV/log.
- Rate limit và số lần sai lưu PostgreSQL, cập nhật nguyên tử theo studentId và cửa sổ 60 giây; không dùng biến RAM từng instance. Kiểm tra lại điểm danh khi POST login. Mật khẩu/PIN không được đưa vào log.
- Bảng có RLS; anon/authenticated không được đọc bảng người dùng, câu có đáp án, phiên, bài làm, PIN hay gọi RPC đặc quyền. API dùng service-role secret ở Edge. RPC nghiệp vụ kiểm tra token_hash, actor, quyền sở hữu; revoke quyền execute của public/anon/authenticated. Pages và bundle web không có service-role/DATABASE_URL/GEMINI_API_KEY/SECRET_PEPPER.
- API ghi kiểm tra Origin cho các thao tác dùng cookie; preview không được dùng secret hoặc CSDL production. RPC dùng giờ CSDL, không tin day/score/role từ client.
- Scripts gốc: dev:web, dev:api, test:api, test:db, test:web, seed:teacher, import. Local dùng Supabase CLI; resetTestDb chỉ được chạy khi DB local ở loopback, phải từ chối URL production. Preview mặc định dùng dữ liệu giả, không tạo thêm cloud project cho từng nhánh.

**Nghiệm thu dự kiến:** đăng nhập đúng/sai, đổi mật khẩu bắt buộc, logout, cookie cùng origin; học sinh không truy cập được dữ liệu em khác; key đặc quyền không nằm trong dist; 5 lần sai được chặn dù request vào các instance khác nhau. Kiểm thử 130 đăng nhập gần nhau trước khi đánh giá tốc độ băm; không tự giảm work factor để vượt bài đo.

## Task 0.2: Cache và làm bài tại client

**Files:** apps/web/src/lib/{cacheDb,resourceCache,draftSync,runtimeConfig}.ts; apps/web/src/sw.ts; packages/shared/src/{students,periods,stats}.ts.

- IndexedDB lưu metadata/cache theo schemaVersion, deploymentId, actorId, resourceId, revision. Đề cache theo versionId; nháp/queue theo studentId + attemptId. Cache không có đáp án/vùng đúng/PIN/hash/key. Hủy phiên xóa dữ liệu riêng đã cache; queue chưa gửi của tài khoản cũ được cách ly, không chuyển cho người tiếp theo. Cho phép giáo viên thấy số bài chờ trước khi đăng xuất.
- Tệp JS/CSS/ảnh có hash dùng cache dài; service worker cập nhật sau khi lượt làm kết thúc hoặc người dùng xác nhận, không reload giữa bài. API xác thực/nộp/điểm danh không được service worker trả thành công giả từ cache.
- Đăng nhập tải danh sách lớp một lần. Chọn lớp tải tên một lần; Tải lại/điểm danh thay đổi làm mới cache. POST login luôn kiểm tra danh sách được phép ở máy chủ. Nội dung đề tải một lần sau start; có versionId rồi chỉ lấy blob đề khi máy chưa có. Không mở sẵn attempt cho mọi đề chỉ để prefetch.
- Giao diện giáo viên tải dữ liệu trong phạm vi lớp/tháng/ngày đã chọn; lọc/sắp xếp/tính bảng/biểu đồ/in trên client. RPC read trả dữ liệu đầu vào đã giới hạn quyền và revision. Nếu dùng ETag, 304 giảm dữ liệu truyền nhưng vẫn tính request; không ghi “cache nghĩa là không tốn request” cho cache máy chủ.
- Migration 001 thêm resource_revisions(school_id, resource_key, revision bigint, primary key(school_id,resource_key)). RPC ghi tăng revision của roster/class/topic/assignment/settings tương ứng trong cùng giao dịch. API read có ETag theo actor/scope/revision; browser chỉ cache đúng scope, phản hồi ghi thành công làm invalidation ngay. runtime công khai trả các revision không chứa dữ liệu cá nhân; client thấy revision đổi thì đánh dấu tài nguyên liên quan stale và tải khi màn đó cần. Tải lại khi đổi focus; danh sách tên cache không quyết định quyền đăng nhập.
- Mỗi lần chọn đáp án ghi IndexedDB ngay và cập nhật UI ngay. Dirty draft gộp thay đổi, debounce 5 giây, max-wait 15 giây khi còn thay đổi; không gửi nếu không có dirty. Tối đa một PUT đang chạy mỗi attempt, seq tăng để phản hồi cũ không ghi đè lựa chọn mới. Mất mạng giữ draft cục bộ; khi có mạng chỉ đồng bộ đúng actor và lượt còn hạn.
- PUT draft kèm seq; SQL chỉ áp dụng seq mới hơn. Nộp lấy trạng thái mới nhất ngay trên client, không chờ debounce, payload answers gửi đầy đủ; chỉ máy chủ xác nhận commit mới là đã nộp. 401 giữ chờ đúng người, 429/5xx retry có backoff; 410/409-cancelled dừng retry chủ động và giữ mục lỗi để đối chiếu.
- /api/public/runtime?schoolId trả duy nhất cấu hình thi/AI hiệu lực, revision, serverNow; không PII/đáp án/token. Pages cache tối đa 5 giây; client một bộ đồng bộ dùng chung cho cả app, đọc lúc mở/đổi focus và mỗi 60 giây khi trang hiển thị, lệch pha ngẫu nhiên giữa các máy. Gửi thao tác start/nộp/readAI luôn dùng trạng thái thật ở Supabase, không tin runtime cache.
- Cấu hình thi ở client có thể cập nhật trong tối đa khoảng 65 giây sau khi lưu; kiểm tra API có hiệu lực ngay. Quy tắc này thay polling 10 giây liên tục của cấu hình chung trong plan-6. Chỉ màn học sinh đang bị lock/close mới hỏi trạng thái cá nhân mỗi 10 giây; chỉ giáo viên đang mở lượt chạy AI mới hỏi tiến độ mỗi 3 giây. Tab ẩn dừng polling và tải lại khi hiện.
- Bật thi gỡ gợi ý/dialog/cache AI khi client nhận cấu hình; API readAI bị chặn ngay khi bật thi. Không lưu lời giải AI vào cache offline lâu dài. Giữ quy tắc tắt thi khôi phục AI cũ.
- Ảnh lưu Storage bằng hash, client/cache ảnh đã tải để dùng lại. URL ký cho ảnh riêng chỉ cấp sau kiểm tra quyền; không đưa ảnh riêng hay phản hồi API cá nhân vào shared cache công khai. Không base64 ảnh trong JSON đề/nháp/snapshot. Theo dõi riêng băng thông ảnh; chỉ thêm cache ảnh ở cổng Cloudflare sau khi kiểm thử quyền và cache key, không mặc định free tier đủ ảnh.

**Nghiệm thu dự kiến:** mở lại đề không tải lại blob đã cache; chọn 10 đáp án gần nhau không gửi 10 PUT; sau đồng bộ hết dirty không còn timer gọi PUT; cache bị xóa vẫn phục hồi nháp máy chủ; A logout/B login không thấy đề riêng/bài làm A; cập nhật runtime không cần tải lại đề; tab ẩn không polling.

## Task 0.3: PostgreSQL giữ quyền và tính nguyên tử

**Files:** supabase/migrations/20261215000200_attempts.sql và các migration nghiệp vụ tiếp theo; supabase/functions/api/grading/grade.ts.

- Migration 002 dùng topic_versions(id, topic_id, content_hash, question_snapshot, created_at, unique(topic_id,content_hash)); JSON có đủ câu/đáp án/required/points/thứ tự, chỉ máy chủ đọc. Canonical hash đổi khi nội dung/đáp án/điểm/required/thứ tự đổi, không đổi do thời điểm serialize.
- Mỗi câu trong snapshot có contentHash riêng để gắn lời giải. Thay question_updated_at trong ai_explanations của plan-5 bằng version_hash text; so khớp contentHash câu của lượt được xem, không dùng timestamp của câu hiện tại hoặc hash toàn đề để giả định lời giải còn đúng. ai_jobs gắn questionId + version_hash.
- attempts(id pk, student_id, class_id, topic_id, version_id, day, task_no, threshold, seed, status active|done|cancelled|expired, expires_at); giữ bản ghi sau khi nộp/hủy. drafts tham chiếu attempt_id, chứa answers/seq/updated_at. submissions giữ attempt_id unique và version_id cùng kết quả; không sao chép nguyên JSON đề cho từng bài nộp.
- Hai bảng phiên bản/lượt thay thiết kế question_snapshot lặp lại trong drafts/submissions của plan-2. Bài cũ không có phiên bản lịch sử để version_id null và không giả tạo xem lại bằng đề hiện tại.
- RPC start kiểm tra session, lớp/khối/đề được giao và đề sẵn sàng, tạo/reuse phiên bản + attempt + draft trong giao dịch; id/seed/day/expiresAt do máy chủ cấp. Đề đang làm không bị thay vì giáo viên sửa đề gốc.
- Edge chấm hàm thuần dựa trên version_id phía máy chủ. RPC submit nhận kết quả từ API đặc quyền, tự kiểm tra session/quyền/ngày/status lần nữa, khóa cùng attempt với RPC vi phạm, ghi submissions/chuyển status/xóa draft trong một giao dịch. Client không gửi điểm/thr/passed có thẩm quyền. Tất cả đường ghi khóa theo cùng thứ tự để tránh deadlock.
- Chỉ nhận bài mới trước 00:00 ngày kế tiếp giờ Việt Nam bằng clock_timestamp tại bước nhận ghi. Bài done gửi lại chỉ đọc kết quả cũ; cancelled luôn 409; expired 410. Reset/tắt thi không hồi sinh attemptId cũ.
- exam_log thêm attempt_id và event_id unique; request violation chứa eventId,attemptId,topicId,kind. RPC xác thực đúng chủ/lượt, dedupe eventId trước, sau đó áp ngưỡng 1,5 giây; giờ tính là giờ CSDL. Event cũ giữ ngày/lượt cũ, không áp vào lượt mới. Ghi vi phạm và nộp khóa cùng attempt; done không bị đổi thành cancelled. Hàng đợi gửi bù không có quyền sửa lịch sử của lượt đã kết thúc.
- Giao dịch điểm danh/enrollment, giao bài nhiều dòng, sao chép đề, reset PIN và bật thi/tắt AI đặt trong RPC riêng, có check actor. Client tính preview, SQL kiểm tra các bất biến trước commit. Không truyền một chuỗi SQL bất kỳ từ browser hoặc từ API proxy.
- RPC thống kê cấp dữ liệu đã lọc theo quyền; tính isActive/normalizePeriods/teachingGrid/headcountReport trên client bằng shared. Khi kiểm tra đăng nhập/ghi, máy chủ vẫn thực hiện lại quy tắc cần thiết. CSDL có index cho class/day/student/topic để không quét mọi bài làm.
- Hợp đồng báo cáo: GET /api/teacher/dashboard/source trả {classes, topics, attempts, revision}, attempts chỉ gồm studentId/classId/topicId/day/submittedAt/score/passed/status của khoảng 7 hoặc 14 ngày đã chọn. GET /api/teacher/stats/teaching/source trả đúng input của teachingGrid; GET /api/teacher/stats/headcount/source trả đúng input của headcountReport. API lọc quyền/phạm vi; packages/shared buildDashboard/teachingGrid/headcountReport tính kết quả cũ ở browser. Không tải answers/snapshot để vẽ dashboard. Nguồn lớn phải phân trang và chỉ tính tổng khi tải đủ, không hiển thị tổng một trang như toàn bộ.

**Nghiệm thu dự kiến:** sửa/xóa câu gốc vẫn xem lại đúng phiên bản; 100 lượt cùng đề chỉ dùng một version; 130 nộp đồng thời không mất bài/trùng; cuộc đua nộp/hủy có một trạng thái cuối; RPC bị gọi với actor giả không được; đúng 00:00 bị từ chối; request bị chặn ở client vẫn bị chặn khi gọi API trực tiếp.

## Task 0.4: Công cụ nhập và ảnh

- Công cụ Node tools/import dùng pg với DATABASE_URL do người vận hành cung cấp, giao dịch mỗi lớp/đề; không có direct Pool trong API Edge. Kết quả nhập có cảnh báo, bài không khớp/khớp nhiều em và đề chưa sẵn sàng; giữ nguyên dữ liệu nguồn, PIN và hậu tố đã chốt.
- StorageGateway.put(bytes,mime): Promise<string> dùng bucket question-images, key images/{sha256}.{ext}; get(key) trả bytes/mime hoặc null. API kiểm tra lại loại/kích thước; client nén/thu nhỏ ảnh tùy chọn trước khi gửi, không sửa file gốc trong kho chung.
- Công cụ nhập upload Storage rồi ghi khóa trong CSDL; không lưu đường dẫn ổ đĩa, không commit export/PIN/secrets. Import retry dùng hash để không nhân đôi ảnh. tools được phép dùng filesystem để đọc export/ghi báo cáo và CSV.
- Migration 001/003 thêm raw_total cho phiên bản đề hiện tại; đề thiếu đáp án/vùng đúng nhập được nhưng chưa được giao/start. Không hợp thức hóa bằng bỏ câu. [CB-01 đã đối chiếu mã nguồn](reviews/CB-01-legacy-contract.md): sub/sd không lưu tổng điểm tối đa, thang điểm có thể từng thay đổi. Bài cũ giữ điểm/ngưỡng/kết quả gốc để đối chiếu, không áp tổng điểm hiện tại hoặc cộng vào nhiệm vụ mới. Ngưỡng nhiệm vụ cũ chỉ quy đổi khi biết đúng thang điểm của thời điểm tương ứng; thiếu bằng chứng thì giữ nguồn và cảnh báo, không kích hoạt nhiệm vụ cũ. Số lượng và chất lượng bản ghi thật kiểm chứng ở NT-06.

## Task 0.5: AI chạy từng việc, không giữ tiến trình

**Files:** supabase/functions/ai-worker/index.ts; supabase/functions/api/ai/jobs.ts; migration 006_ai.sql theo tên timestamp ở trên.

- ai_runs lưu lượt do giáo viên bấm start; ai_jobs(question_id, version_hash, state, next_run_at, lease_until, retries, last_error); một run hoạt động toàn hệ thống được khóa ở PostgreSQL. Không dùng biến mô-đun để chống hai người chạy.
- Worker xử lý một câu mỗi invocation: RPC claim job đến hạn, giữ lease 120 giây; gọi Gemini với timeout 60 giây, ghi kết quả/usage rồi thoát. next_run_at quyết định lần sau; không sleep 13/30/65 giây trong hàm. Retry rate/busy giữ các khoảng nghỉ và số lần tối đa của plan-5 bằng timestamp.
- Teacher start tạo run/jobs và gọi worker một lần. Lịch mỗi phút gọi worker chỉ khi có run running và job đến hạn; không tự tạo run. Stop đặt paused/stopped, không claim câu mới. Job chưa chạy chờ lượt; worker hết lease do lỗi thì run paused/error để giáo viên bấm tiếp, không reset mọi run mỗi lần Edge khởi tạo.
- Trước mọi lần gọi Gemini, kể cả thử lại/HTTP400 đổi cấu hình, đặt chỗ một lượt hạn mức trong CSDL; không chỉ đếm lần thành công. Mỗi lần sinh lời giải kiểm tra version_hash trước khi ghi; đề bị sửa giữa lúc chạy không được gắn lời giải cũ như mới.
- Khóa Gemini ở Edge secrets; ảnh đọc từ Storage; UI chỉ đọc tiến độ và lời giải đã được cấp. Bật/tắt AI học sinh không làm lộ key; AI nội dung theo trạng thái thi như đã chốt.
- Clock/cron có thể làm khoảng cách giữa hai câu dài hơn minIntervalMs; không hứa tạo 18 lời giải trong vài giây. Dữ liệu tiến độ không phụ thuộc tab giáo viên còn mở.

**Nghiệm thu dự kiến:** hai start đồng thời chỉ một run; worker chết không mất câu đã lưu; stop không claim tiếp; quota tính cả retry; không stale explanation; lịch không tự chạy run mới; secrets không nằm trong bundle.

## Task 0.6: Triển khai và đo tải trước giờ học

- Build React lên Pages, dùng địa chỉ *.pages.dev; chưa cần mua tên miền. Supabase giữ CSDL/Storage; region chọn gần Việt Nam từ danh sách đang hỗ trợ khi tạo project. Production/preview/local có cấu hình riêng.
- Ghi lại phiên bản Supabase CLI/Deno/dependencies và schema trong repo khi triển khai; không coi quota miễn phí là cam kết hiệu năng. Dùng DB local cho development/test để dành project cloud cho production và staging nếu có.
- Đo kịch bản 130 em: đăng nhập gần nhau; tải đề lần đầu có ảnh; cache ấm; 30 lần chọn đáp án/em; đồng bộ nháp; nộp đồng thời; đổi thi/AI; offline rồi reconnect cùng ngày và qua hạn. Báo p50/p95, lỗi, request Cloudflare/Edge, truy vấn DB và byte ảnh, phân biệt cache lạnh/ấm.
- Mục tiêu nghiệm thu: không mất/trùng/gán nhầm bài, không lộ đáp án/PII qua cache; không hiện đã nộp trước commit; yêu cầu quá hạn bị từ chối; không polling nháp khi không có thay đổi. Nếu chưa đo tải thì chưa khẳng định Free đủ ổn định.
- Xuất backup dữ liệu và danh mục ảnh định kỳ bằng công cụ vận hành; không dựa vào quota Free như một cơ chế backup. Theo dõi dung lượng DB/Storage/egress và số function invocation trong giờ dùng thật.

## Nguồn đối chiếu nền tảng

- [Cloudflare Pages Functions](https://developers.cloudflare.com/pages/functions/): Pages Functions có thể làm proxy cùng origin; cần tính quota riêng với tệp tĩnh.
- [Supabase routing](https://supabase.com/docs/guides/functions/routing), [Database functions](https://supabase.com/docs/guides/database/functions): API HTTP và RPC phía PostgreSQL.
- [Edge limits](https://supabase.com/docs/guides/functions/limits), [Background tasks](https://supabase.com/docs/guides/functions/background-tasks): tác vụ nền vẫn có thời gian sống hữu hạn.
- [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html): tham khảo cấu hình PBKDF2 và pepper; đo hiệu năng trên Edge trước triển khai.
