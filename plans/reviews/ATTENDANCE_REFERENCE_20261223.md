# Khôi phục Điểm danh theo dự án cũ — 23/12/2026

Đã triển khai tại https://ic3moslearning.pages.dev/giao-vien/diem-danh. Mã chức năng 3616c1d, sửa căn cột mobile df715c7; Pages e731c3c7. API Supabase trên project rugtzfigswpodskbqflr đã triển khai cùng migration 20261215000660_attendance_enrollment_date.sql.

## Giao diện và thao tác

Đối chiếu trực tiếp legacy/apps-script/teacher/Index.html, CSS dòng 67–91 và hàm attV dòng 478–633.

- Một bảng chung: số thứ tự/tên cố định trái, lịch sử cuộn ngang ở giữa, cột xem trước và điều khiển điểm danh cố định phải. Bỏ hai khung lịch sử/editor tách rời của bản trước.
- Hiển thị mọi buổi đã lưu của lớp, sắp theo ngày/tiết/lần. Tổng số tiết cộng toàn bộ lịch sử, gồm buổi bù; tổng vẫn nhìn thấy khi cuộn. Chọn cột lịch sử chuyển đúng ngày và buổi sang cột sửa, không lặp thêm cột đã chọn.
- Dấu x/v/N/–, ký hiệu ? cho dữ liệu nhập cũ chưa rõ và tổng Có mặt · Vắng dưới từng cột. Ghi chú cạnh tên lấy từ catalog đã cache.
- Buổi mới chép danh sách vắng của buổi thường cuối cùng trong ngày, mặc định 2 tiết hoặc số tiết đã lưu theo lớp; buổi bù không làm nguồn chép vắng.
- Bấm dòng hoặc checkbox để đổi Có mặt/Vắng, nút Nghỉ học cho chọn/bỏ chọn trước khi lưu. Có xác nhận nghỉ học, hộp thoại chọn ngày Học lại và checkbox Bổ sung theo ngày đang xem.
- Bộ chọn ngày trên thanh lọc và đầu cột đồng bộ; đổi ngày dùng dữ liệu đã cache. Đổi ngày/lớp/buổi khi có sửa chưa lưu sẽ hỏi bằng dialog. Giữ bản sửa khi lỗi hoặc khi cập nhật danh sách vừa thêm học sinh.
- Buổi bù lấy danh sách theo ngày được bù, không có thao tác Nghỉ học, ngày được bù phải trước ngày học bù theo rule đã chốt.
- Trên điện thoại thu gọn cột và ẩn số thứ tự, giữ vùng lịch sử có thể cuộn; kiểm tra cột tên sát mép bảng khi đã ẩn số thứ tự.

## Quyết định bổ sung đã xác nhận

Thêm học sinh ngay từ Điểm danh lấy ngày đang chọn làm ngày vào học. Ngày được giữ xuyên suốt các lô và retry; lớp trong dialog được gắn với lớp đang điểm danh. API kiểm tra ngày thực, giao dịch ghi ngày vào học cùng học sinh mới. Receipt bao gồm ngày và trả lại kết quả cũ khi gửi lại; không sửa đè giai đoạn học đã được cập nhật sau lần thêm đầu. Luồng thêm thông thường dùng ngày hiện tại khi không truyền enrolledOn.

Migration chỉ thay định nghĩa hàm ghi roster hiện có; giữ khóa theo trường, kiểm quyền và quyền thực thi của hàm. Không chạy chuyển đổi dữ liệu học sinh cũ.

## Kiểm chứng

- npm run typecheck đạt.
- Web suite: 145/145 kiểm thử trong 33 tệp đạt; có kiểm thử lặp mount effect trong React StrictMode, bảo vệ bản sửa, xem lịch sử nhiều ngày, Học lại, Bổ sung, refresh sau lưu lỗi và ngày vào học xuyên retry.
- DB thử riêng 127.0.0.1:65425: rosterManagement và attendanceRegular đạt 13/13, gồm ngày vào học, ngày không hợp lệ, quyền lớp khác, receipt replay sau khi dữ liệu học đã đổi và các quy tắc điểm danh/học bù. Đã kiểm tra quyền hàm và RLS trong suite.
- npm run build:pages đạt, gồm Pages Functions; git diff --check đạt.
- Chrome trên bản cục bộ và tài nguyên production: 1440/1024/768/390/360px. Kiểm tra cột trái/phải khi cuộn, tổng lịch sử, dấu chưa rõ, click dòng, bỏ Nghỉ học, guard bản sửa, không refetch khi đổi ngày, học bù cộng tiết, retry một request sau mất phản hồi và thêm học sinh vào ngày cũ. Không tràn ngang hoặc lỗi JavaScript. Bản cuối kiểm tra thêm vị trí tuyệt đối cột tên để bắt khoảng lệch mobile.
- Các thao tác Chrome dùng API giả lập và dữ liệu tổng hợp trong từng browser context. Không tạo/xóa buổi hoặc học sinh thử trên DB trường; nghiệp vụ ghi thật được kiểm tra trên DB cục bộ.
- Kiểm tra online chỉ đọc: /api/health trả HTTP 200 với ok=true/db=true; dry-run sau triển khai xác nhận migration đã đồng bộ, không còn migration chờ.
- Kết quả máy và ảnh: .superpowers/deploy-20261222/attendance-reference/results.json và các PNG, lưu cục bộ ngoài Git.

Ghi nhận DD-06 hoàn tất trong JSON/Excel và TASK_TRACKER.md. Đây là nghiệm thu khung/màn Điểm danh; DD-08 vẫn là task nghiệm thu liên thông điểm danh–đăng nhập riêng theo bảng công việc.
