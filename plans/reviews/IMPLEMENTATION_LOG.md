# SDD ledger — plan: plans/TASK_TRACKER.md

## Cách thực hiện đã được chủ dự án cho phép

Ngày 15/12/2026: làm cuốn chiếu, tự chuyển task khi đã đạt tiêu chí và kiểm tra; ưu tiên bản chạy thử cục bộ. Chỉ hỏi từng câu khi cần quyết định nghiệp vụ hoặc thông tin chưa có. Tài khoản Cloudflare/Supabase chưa có; chủ dự án sẽ tạo sau. Không coi thiếu tài khoản cloud là lý do dừng các việc local độc lập.

## Pre-flight

| Giao diện giữa task | Đối chiếu và xử lý |
|---|---|
| CB-01 → CB-03/CB-04/NT-06 | Dùng hợp đồng nguồn đã đối chiếu, giữ điểm lịch sử gốc và lời giải theo revision; mẫu giả phải ghi rõ không phải export thật. |
| CB-02/CB-04 → NT-01/NT-02 | Khởi tạo workspace local trước; cloud/staging/production còn chờ tài khoản, CB-02 không được đánh hoàn tất toàn bộ. |
| NT-01 → NT-03/NT-04 | API Hono dùng RPC; Pages proxy cùng origin, opaque HttpOnly cookie. Không dùng API Node thường trực hoặc phiên giả ở browser. |
| NT-08 → HS-02 | Ưu tiên seed fixture cho thử nghiệm local; không coi fixture là hoàn tất nhập dữ liệu thật. |
| DD → lịch học bù | PEND-01 giữ nguồn, chưa áp dụng lịch học bù vào tính toán/giao diện. |

## Rulings

- Ruling: CB-01 được hoàn tất sau kiểm tra hồ sơ theo quyền tự chuyển task mới; các giới hạn dữ liệu thật đã ghi ở NT-06, không tuyên bố đã xuất/nhập thật — tránh chặn các task chuẩn bị độc lập; nếu mẫu thật khác mã, phải cập nhật hợp đồng và báo cáo nhập.
- Ruling: thư mục chủ dự án chưa có Git; khởi tạo nhánh phát triển riêng ngay trong thư mục được yêu cầu, không có nhánh main hiện hữu cần bảo vệ — tránh di chuyển mã nguồn/bảng theo dõi sang đường dẫn khác; chi phí là chưa có lịch sử trước lần khởi tạo này.
- Ruling: CB-02 chờ cloud; cho phép bắt đầu phần local của NT-01 khi hợp đồng CB-04 đã xong, ghi rõ phụ thuộc cloud chưa đạt — giúp chạy thử sớm; không đánh hoàn tất NT-01/CB-02 vượt bằng chứng thực tế.

## Nhật ký thực hiện

- CB-01: hồ sơ đối chiếu 12 tệp có SHA-256, giới hạn điểm/log và PEND-01; chuyển sang kiểm tra cuối để hoàn tất.
- CB-02: đã kiểm tra Node 24.22.0, npm 11.19.1; Docker có sẵn và đã khởi động. Chưa có tài khoản cloud.
- CB-01: complete — kiểm kê lại 12 tệp, hồ sơ nguồn đủ tiêu chí; không xuất/nhập thật.
- CB-03: complete — verify:fixtures qua, 2 lớp/3 đề/5 câu/4 bài cũ giả lập, có đủ ca biên; README ghi rõ dữ liệu giả.
- CB-04: complete — RPC_AND_ACCESS.md có thứ tự 7 migration, quyền, phiên, giao dịch và lưu nguồn lịch sử; chưa coi RPC là đã triển khai.
- NT-01: health/proxy 6/6 test qua RED→GREEN; React shell test kết nối/retry 1/1 qua; build qua. Typecheck phát hiện resetLocal nhận URL thay string, đang sửa trước khi nghiệm thu. Giao diện hiện chỉ shell/kết nối, chưa có đăng nhập.
- NT-02: migration core đã chạy local; 3/3 test PostgreSQL qua sau RED (thiếu bảng) → GREEN; RLS, unique, grade check và chặn URL ngoài local được kiểm tra.
- CB-02 update: chủ dự án đã tạo tài khoản, tự xóa project Ireland/tạo project mới; dashboard xác nhận rugtzfigswpodskbqflr, Singapore ap-southeast-1, Healthy. Chưa có quyền CLI/cloud secrets hoặc Pages/remote. Cấu hình local vẫn riêng.
- Ruling: Windows chặn port 54322, chọn dải local 65420–65423 sau bind test thành công — không đổi setting mạng hoặc đụng DB khác; công cụ/test/reset phải cùng dải mới.
- NT-03: teacher login/change-password/logout/me + seed idempotent đã kiểm thử DB; chưa đóng task vì phụ thuộc cloud/NT-02 còn mở.
- NT-04: student login/roster/owner-only selected PIN reset đã kiểm thử DB. Lỗi test adapter pg truyền array như SQL array thay JSON được xác định bằng probe 22P02 và sửa serialization test; API REST dùng JSON đúng. Rate cap 5 requests/min còn chặt hơn 5 failures/min nên chưa nghiệm thu toàn task.
- NT-05: UI form login/PIN/đổi mật khẩu và API client có 4 test qua; seed demo local, Vite→Edge→PostgreSQL login/me/logout đã kiểm tra thực. Chưa có luồng làm/nộp bài; không đánh các task HS hoàn tất.
- Final review (preview slice): fresh reviewer, không Critical, ba Important. Thực hiện một fix pass; regressions teacher/student credential-reset race, UUID case/duplicate reset và local DSN query override đều thấy RED trước sửa.
- Final: fixed in-flight credential reset — auth_create_session so hash đã xác minh dưới actor row lock, cùng transaction tạo phiên; regression teacher/student 200→401.
- Final: fixed UUID alias — canonical UUID trước limiter/reset, từ chối canonical duplicates; regression 200→429/400.
- Final: fixed remote DSN overrides — guard chặn query/fragment; regression guard accept→throw.
- Final: minor (deferred): limiter đếm cả login thành công, chặt hơn hợp đồng 5 failures; tiếp tục NT-04 trước nghiệm thu toàn task.
- Final: minor (deferred): hoàn thiện đổi URL và thông báo lỗi khi reload phiên sau đổi mật khẩu trong NT-05; hiện refresh lấy lại phiên đã đổi được.
- Verification sau fix pass: 22/22 tests trong 9 tệp qua; typecheck và build qua. Seed lại demo local sau reset; cần kiểm tra lại đường REST thực trước bàn giao URL. Không reset/cloud migrate project Singapore.
- Verification REST sau fix pass: local login 200, me 200, kind student, HttpOnly; đã logout, không in token. CLI cloud còn AccessTokenRequiredError, cần chủ dự án chạy npx supabase login. Không có thay đổi trên cloud.
- Checkpoint bàn giao 15/12/2026: hai minor đã hoàn thiện, regression RED→GREEN cho 7 login đúng/phút và lỗi refresh sau đổi mật khẩu (không POST lần hai). Migration local qua; 24/24 tests trong 9 tệp và typecheck qua. Build và verify:fixtures qua.
- CB-02 update thay trạng thái CLI cũ: chủ dự án đã login Supabase CLI 3.6.0, link project Singapore; metadata ACTIVE_HEALTHY/ap-southeast-1; đọc từ xa public tables/functions rỗng, dry-run chỉ core, không áp migration/seed/Edge/secrets lên cloud. Wrangler chưa login.
- Bàn giao: chủ dự án chỉ định https://github.com/lienpv/ic3moslearning, nhánh feat/first-playable; remote ban đầu chỉ có README ở main, không có workflow trong kho. Kế thừa lịch sử đó, lưu bảng Excel hiện hành cùng Git, thêm setup local với secret riêng mỗi máy và hướng dẫn plans/HANDOFF.md. Tạm dừng sau lưu checkpoint, không tự chuyển task mới.
