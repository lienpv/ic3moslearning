# Điểm danh: hàng nghỉ học, thanh thao tác và giới hạn ngày

Ngày: 23/12/2026. Mã: 9ed9b58. Pages: 2c6bb544. Migration: 20261215000680_attendance_day_limit.sql.

Đã triển khai trên https://ic3moslearning.pages.dev:

- Chọn Nghỉ học làm cả hàng chuyển nền xám nhạt và chữ mờ ngay trong bản nháp; ô Có mặt bị khóa, nhấp hàng không đổi trạng thái. Bỏ nghỉ vẫn dùng được và khôi phục hàng.
- Thanh Thêm học sinh/Tất cả có mặt/Lưu điểm danh cố định ở đáy viewport, căn theo chiều rộng bảng. Chiều cao được dành sẵn trong luồng trang để không che hàng cuối; cập nhật theo resize và độ cao nội dung.
- Chỉ ghi điểm danh cho hôm nay hoặc quá khứ theo ngày Việt Nam. Hai ô ngày giới hạn max; thay đổi ngày tương lai giữ nguyên bản nháp và báo lỗi. API và hàm DB tự kiểm tra ngày server, bỏ qua ngày do client tự gửi. Buổi tương lai có sẵn vẫn xem/xóa được, không lưu sửa hay tự xóa dữ liệu cũ.

Nguyên nhân: hàng chờ nghỉ chưa được gắn kiểu inactive; sticky toolbar bị ancestor overflow giới hạn; phần ghi điểm danh trước đây chỉ kiểm tra ngày hợp lệ, chưa so với hôm nay.

Kiểm chứng:

- Hai ca UI và hai ca DB/API mới đã thất bại trên mã cũ với đúng lỗi: ngày tương lai được nhận 200, RPC vẫn ghi thành công, UI không báo lỗi và nút lưu còn bật. Chrome mã cũ cũng cho thấy hàng nghỉ vẫn nền trắng/hồng và chữ đen.
- Sau sửa: 29/29 ca điểm danh đạt, typecheck và Pages build đạt. Toàn bộ 348/348 kiểm thử trong 80 tệp đạt trên DB thử cô lập 127.0.0.1:65425. Lần chạy đầu đồng thời build/Chrome có hai timeout tải trang ở TeacherWorkspace; chạy riêng 13/13 đạt, rồi chạy lại toàn bộ đạt trong 82 giây.
- Chrome trên build cục bộ và tài nguyên production ở 1440/390px, lớp giả lập 40 học sinh: cả hàng có nền rgb(243,245,249), chữ rgb(146,156,171), khóa Có mặt và hoàn tác đúng. Footer giữ bottom=1000 tại đầu/giữa/cuối trang, đúng chiều rộng bảng, không che hàng cuối. Ngày tương lai bị chặn, không phát sinh request ghi.
- Chrome hồi quy luồng học bù, mất phản hồi/retry cùng requestId, bảo vệ bản nháp, thêm học sinh theo ngày đang điểm danh và kiểu giao diện cũ đạt ở desktop/mobile.
- Chrome dùng API mô phỏng, không ghi dữ liệu học sinh thật. Health online thật trả ok/db=true. Migration 00680 và API đã triển khai; dry-run sau đó không có migration chờ.
- Bằng chứng máy: .superpowers/deploy-20261222/attendance-final-suite.log, attendance-row-footer/results.json, attendance-row-footer-online/results.json cùng các ảnh PNG; row-footer-regression.log.

Trước đó: [Sửa chớp giật công tắc đăng nhập](ATTENDANCE_MODE_FLICKER_20261223.md).
