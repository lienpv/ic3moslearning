# Cache giao diện và phục hồi offline — 17/12/2026

Phạm vi theo STUDENT_OFFLINE.md trên nhánh codex/student-release-20261217. Agent khác tiếp tục nhiệm vụ/kết quả trong checkout D:. Mốc này không triển khai NT-07 Storage ảnh hoặc nhập34Forms.

- Build sinh service worker theo hash manifest, precache HTML/JS/CSS/font công khai. API và ảnh riêng không nằm trong cache; không dùng cache trả thành công cho auth/nháp/nộp. Worker không skipWaiting/claim hoặc tự reload; cập nhật đợi tất cả tab cũ đóng. Cần đã vào app online để tải xong worker/bundle, không hỗ trợ lần truy cập đầu tiên khi hoàn toàn offline.
- Metadata student tối thiểu ở sessionStorage cùng tab, không PIN/token/teacher. Nếu bootstrap lỗi mạng, học sinh chủ động chọn tiếp tục bản lưu.401/403 không phục hồi, xóa hint. Local resume không xác thực server và không mở lượt mới nếu chưa có bản đã lưu.
- Gate gộp kiểm tra /auth/me khi khởi tạo/reconnect; trước mọi POST bài nộp luôn xác nhận lại cookie đúng school/student. Sai chủ trả401 và giữ queue chờ chủ cũ, không gửi payload của B dưới cookieA. Không dùng actor metadata làm credential; cookie/API vẫn quyết định quyền.
- Queue giữ public snapshot đúng attempt và payload đã đóng băng. Xem bản lưu mở dialog chỉ đọc, không mở nhầm lượt mới cùng topic. Bản queue cũ thiếu snapshot vẫn giữ payload và báo chưa có nội dung câu hỏi. Nháp409/410 có nút đọc máy chủ/lượt mới trực tiếp; giữ local đối chiếu theo controller hiện hành.

Bằng chứng RED→GREEN: session2; worker1fail→2pass; App2fail+4pass→6pass; queue snapshot/terminal2fail+11pass→13pass; dialog1fail→1pass. Full suite144/144 trong38files. Typecheck/build:pages qua trước Chrome, sẽ ghi kết quả cuối/review ở nhật ký.

Chrome từ dist qua Hono/PostgreSQL local thật (server fixture cổng5175, không phụ thuộc API server của agent kia): context.setOffline(true), reload shell lẫn API bị ngắt, khôi phục nháp và pending. Cập nhật worker được cài nhưng waiting/controller giữ nguyên giữa bài. Đổi cookie sangA khiB đangoffline: reconnect chuyển đúngA, quan sát không POST attemptB; B đăng nhập lại mới gửi và nhận410. Lost response replay một submission700/1000; freshtrống; Xem bản lưu cũ vẫn đáp án cũ; desktop/mobile không overflow/pageerror. Lệnh npm run verify:offline, chỉ localhost/DB65422, dọn fixture. Không fixture cloud/không đọc tài khoản thật/không đo tải130 em.

Tiến độ: HS-03 còn NT-07 ảnh; HS-04 và HS-06 cần đối chiếu tiêu chí/phụ thuộc và review cuối trước đóng. Không ghi đè workbook checkout của agent khác. Rollout/push và quyết định review ghi ở IMPLEMENTATION_LOG.md.
## Review cuối và quyết định

Một reviewer cuối range7e541c7..22a5ec6, không review lặp:0Critical,2Important,0Minor. Cả hai Important được chấp nhận và sửa trong một pass:

1. Gate đã xác minh có thể cũ khi tab khác đổi cookie online. Mỗi request data nay mang X-Study-Owner; API so với auth_session của chính token hash bất biến trong request trước mọi RPC đọc/start/draft/submit. Kiểm tra lại trước POST vẫn giữ, header không phải credential và không cấp quyền. Client cũ không gửi header vẫn theo quyền RPC cũ để tương thích; client mới luôn gửi. Có thêm1RPC xác minh trong request, tránh thêm GET trình duyệt cho từng lựa chọn. Proxy Pages thêm allowlist header sau regression RED→GREEN; không truyền Authorization/apikey từ client. Regression warm-gate/topic/start/draft/submit RED→GREEN và Chrome online-cookie-switch chặn trước tạo lượt.
2. Worker-only update từng có thể trùng cache identity rồi xóa cache active khi install lỗi. Identity nay gồm runtime implementation; tải đủ responses trước khi ghi, catch chỉ xóa cache mới, giữ cache có sẵn. Regression đổi worker cùng build rồi fetch lỗi RED→GREEN, shell cũ vẫn mở offline.

Rulings declined-to-judge: NT07 ảnh/34Forms để sau theo phạm vi; tải130 em chưa có bằng chứng; runtime/archive rộng của milestone trước không đổi. Không bỏ phát hiện chưa xét.

Full suite sau fix146/146 trong39files; typecheck/build:pages qua. Chrome qua proxyApi Pages thật + Hono/Postgres local: full offline reload, queued-owner reconnect và online, updatewaiting, một submission,410/fresh/viewer đều qua;0pageerror/overflow. Probe ban đầu chờ câu hỏi trong ca cố ý trả401; sửa barrier expectReady=false để chờ đúng lỗi, không đổi product để chữa probe.

Ruling HS04: cần HS02+NT05 và IndexedDB owner/version/seq đã có bằng chứng; bỏ việc phần ảnh chưa xong của HS03 chặn hoàn tất nháp. Giữ HS03/NT07 mở; không nhận đã cache ảnh. Scope JSON/Markdown/workbook cập nhật đồng bộ, công thức kế thừa tái sinh. HS04 và HS06 đủ tiêu chí đóng; snapshot tiến độ16/63, không ghi đè workbook của agent kia. Chỉ lưu metadata tối thiểu cùng tab, không PIN/token.

## Rollout offline đã xác minh — 17/12/2026

Code015cceb (kèm22a5ec6) đã push nhánh codex/student-release-20261217. Sau guard Pages b73f764e/APIv7 không thay đổi, triển khai API owner rồi Pages e0ca4469 từ015cceb; không migration mới, không thay đổi lớp/PIN/bộ đề thật.

HTTPS địa chỉ chính https://ic3moslearning.pages.dev: home/teacher/student routes200,16JS/CSS khớp build; offline-worker.js khớp SHA256 và Cache-Control no-cache; health200/db=true. Cookie giả không có phiên +X-Study-Owner nhận401 đúng thông báo guard mới, chứng minh header qua Pages tới API. Student/topics và availability chưa đăng nhập401, Origin sai403, chuyển lớp/trường404. Không dùng tài khoản thật hoặc tạo fixture cloud.

HS04/06 hoàn tất, snapshot workbook16/63,8đang làm,0lỗi công thức. HS03 còn ảnh NT07. Để thử offline: vào online cùng tab, đăng nhập/mở bài đã được giáo viên mở, chờ thông báo giao diện đã sẵn sàng; tắt mạng, reload và chọn Tiếp tục bài đã lưu. Không cấp đăng nhập mới khi mất mạng. Cập nhật worker sau này chờ tất cả tab cũ đóng; không tự reload giữa bài.

Khi tích hợp nhánh nhiệm vụ/kết quả của agent khác, cần giữ thay đổi X-Study-Owner ở transport/proxy/studentQuiz.ts; không triển khai mã API cũ làm mất guard. Không merge hoặc ghi đè checkout agent kia trong mốc này.
