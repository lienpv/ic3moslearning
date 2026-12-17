# Cache giao diện và phục hồi offline — 17/12/2026

Phạm vi theo STUDENT_OFFLINE.md trên nhánh codex/student-release-20261217. Agent khác tiếp tục nhiệm vụ/kết quả trong checkout D:. Mốc này không triển khai NT-07 Storage ảnh hoặc nhập34Forms.

- Build sinh service worker theo hash manifest, precache HTML/JS/CSS/font công khai. API và ảnh riêng không nằm trong cache; không dùng cache trả thành công cho auth/nháp/nộp. Worker không skipWaiting/claim hoặc tự reload; cập nhật đợi tất cả tab cũ đóng. Cần đã vào app online để tải xong worker/bundle, không hỗ trợ lần truy cập đầu tiên khi hoàn toàn offline.
- Metadata student tối thiểu ở sessionStorage cùng tab, không PIN/token/teacher. Nếu bootstrap lỗi mạng, học sinh chủ động chọn tiếp tục bản lưu.401/403 không phục hồi, xóa hint. Local resume không xác thực server và không mở lượt mới nếu chưa có bản đã lưu.
- Gate gộp kiểm tra /auth/me khi khởi tạo/reconnect; trước mọi POST bài nộp luôn xác nhận lại cookie đúng school/student. Sai chủ trả401 và giữ queue chờ chủ cũ, không gửi payload của B dưới cookieA. Không dùng actor metadata làm credential; cookie/API vẫn quyết định quyền.
- Queue giữ public snapshot đúng attempt và payload đã đóng băng. Xem bản lưu mở dialog chỉ đọc, không mở nhầm lượt mới cùng topic. Bản queue cũ thiếu snapshot vẫn giữ payload và báo chưa có nội dung câu hỏi. Nháp409/410 có nút đọc máy chủ/lượt mới trực tiếp; giữ local đối chiếu theo controller hiện hành.

Bằng chứng RED→GREEN: session2; worker1fail→2pass; App2fail+4pass→6pass; queue snapshot/terminal2fail+11pass→13pass; dialog1fail→1pass. Full suite144/144 trong38files. Typecheck/build:pages qua trước Chrome, sẽ ghi kết quả cuối/review ở nhật ký.

Chrome từ dist qua Hono/PostgreSQL local thật (server fixture cổng5175, không phụ thuộc API server của agent kia): context.setOffline(true), reload shell lẫn API bị ngắt, khôi phục nháp và pending. Cập nhật worker được cài nhưng waiting/controller giữ nguyên giữa bài. Đổi cookie sangA khiB đangoffline: reconnect chuyển đúngA, quan sát không POST attemptB; B đăng nhập lại mới gửi và nhận410. Lost response replay một submission700/1000; freshtrống; Xem bản lưu cũ vẫn đáp án cũ; desktop/mobile không overflow/pageerror. Lệnh npm run verify:offline, chỉ localhost/DB65422, dọn fixture. Không fixture cloud/không đọc tài khoản thật/không đo tải130 em.

Tiến độ: HS-03 còn NT-07 ảnh; HS-04 và HS-06 cần đối chiếu tiêu chí/phụ thuộc và review cuối trước đóng. Không ghi đè workbook checkout của agent khác. Rollout/push và quyết định review ghi ở IMPLEMENTATION_LOG.md.