# Phản hồi Điểm danh và chế độ đăng nhập — 23/12/2026

Đã online tại https://ic3moslearning.pages.dev/giao-vien/diem-danh. Mã fbd7e20 và 6c819de; Pages 464cb9c3. Migration 20261215000670_attendance_login_mode.sql và API đã triển khai trên Supabase rugtzfigswpodskbqflr.

## Các điểm đã chỉnh

- Bóng nhẹ ở hai bên cột trạng thái hiện tại, dùng một lớp phủ xuyên suốt chiều cao bảng. Từng ô không còn box-shadow. Vị trí lớp phủ cập nhật theo cuộn và kích thước bảng.
- Nút Nghỉ học hiện rõ chữ cạnh checkbox Có mặt; chọn rồi có thể Bỏ nghỉ trước khi lưu.
- Giá trị Ngày/Lớp ở thanh lọc có font-weight 400. Focus input/select/date dùng viền xanh nhẹ, bỏ outline đen mặc định; selector Lớp có độ ưu tiên CSS đủ để giữ đúng font trên bản production.
- Lớp nhóm theo khối tăng dần; trong khối sắp tự nhiên, ví dụ 4.2 trước 4.10.
- Checkbox đổi tên Đăng nhập theo điểm danh, đặt sát Lớp. Tên và mô tả cùng cờ được cập nhật ở quản lý Lớp học.

## Quy tắc đăng nhập đã được chủ dự án xác nhận

Đăng nhập theo điểm danh là nguồn quyết định yêu cầu PIN cho từng lớp:

| Trạng thái | Điều kiện đăng nhập |
| --- | --- |
| Bật | Không cần PIN. Lớp phải có buổi điểm danh hợp lệ hôm nay; học sinh thuộc danh sách có mặt hợp lệ. |
| Tắt | Bắt buộc PIN đúng. Danh sách dùng học sinh đang học, không yêu cầu buổi điểm danh hôm nay. |

Đã bỏ công tắc Yêu cầu học sinh nhập mã PIN khỏi Cấu hình chung. API và RPC cấu hình từ chối key PIN cũ; các trường require_pin cũ không tham gia tính chính sách. Public roster trả pinRequired rõ ràng. Server kiểm tra cả luồng không PIN và có PIN, kể cả khi gọi trực tiếp. Khi tắt đăng nhập theo điểm danh, phiên cũ được tạo không PIN không còn được dùng để tiếp tục truy cập. Các điều khiển thi và AI vẫn theo cơ chế toàn trường/lớp hiện hành.

## Kiểm chứng

- Typecheck và Pages build đạt; git diff check đạt.
- Toàn bộ 341/341 kiểm thử trong 80 tệp đạt với DB thử riêng 127.0.0.1:65425. Bao gồm: thiếu/sai/đúng PIN, chưa điểm danh, học sinh vắng, đăng nhập không PIN khi đủ điều kiện, đổi chế độ khi có phiên cũ, quyền lớp khác, giới hạn số lần thử và hai tab giáo viên/học sinh độc lập.
- Chrome bản cục bộ và tài nguyên production đạt 7 tổ hợp: lịch sử dài ở 1440/1024/768/390/360px và lịch sử ngắn ở 1440/390px. Xác nhận font 400 của cả hai ô, focus không có outline đen, bóng hai bên liền cột, box-shadow từng ô bằng none, nút Nghỉ học rõ chữ, thứ tự nhóm/lớp và khoảng cách checkbox sát Lớp trên desktop. Kiểm tra lớp bóng bám đúng cột sau cuộn trái/phải, không tràn ngang hoặc lỗi JavaScript.
- Các thao tác ghi trong Chrome dùng API giả lập và dữ liệu tổng hợp. Kiểm tra giao dịch/quyền thật chạy trên DB cục bộ. Không ghi dữ liệu học sinh/buổi thử lên DB trường.
- API online thật: health ok/db=true; public roster lớp 4.2 trả status=open và pinRequired=true ứng với chế độ PIN hiện tại. Dry-run sau triển khai xác nhận DB hết migration chờ.
- Bằng chứng máy/ảnh cục bộ: .superpowers/deploy-20261222/attendance-feedback và attendance-feedback-short.

Bằng chứng trước của DD-06: [Khôi phục Điểm danh](ATTENDANCE_REFERENCE_20261223.md). Đã cập nhật quyết định mới vào kế hoạch giai đoạn điểm danh và ghi chú DD-06 trong JSON/Excel.
