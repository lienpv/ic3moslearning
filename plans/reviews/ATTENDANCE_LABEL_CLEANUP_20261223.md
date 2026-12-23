# Lược bỏ nhãn và chỉnh cột Điểm danh — 23/12/2026

Đã online commit 21b0eb3, Pages 8c11f0c2, tại https://ic3moslearning.pages.dev.

- Bỏ KHÔNG GIAN GIẢNG DẠY khỏi header dùng chung của các trang giáo viên.
- Bỏ trạng thái Đã sẵn sàng cùng khung/đường phân cách của nó khi kết nối bình thường. Các thông báo kết nối lỗi hiện có vẫn hoạt động.
- Dải bóng cột trạng thái bắt đầu ở hàng tiêu đề ngày, ngay dưới hàng tổng số tiết; clip theo chiều dọc để bóng không lan lên hàng tổng.
- Tổng số tiết dùng font-weight 600; Đăng nhập theo điểm danh dùng 400, gồm cả nhãn ở dialog lớp.

Typecheck, build Pages và 35/35 kiểm thử App/TeacherWorkspace/AttendancePage đạt. Chrome trên bản build production cục bộ và tài nguyên online đạt 4 tổ hợp: 1440/390px với lịch sử dài/ngắn. Xác nhận hai nhãn không hiện ở Điểm danh và Cấu hình; khung trạng thái không còn khi kết nối tốt. Vị trí đầu bóng khớp mép dưới hàng tổng, chân bóng khớp cuối bảng; clip-path inset(0px -6px), font tổng 600 và checkbox 400. Không tràn ngang hoặc lỗi JavaScript. API online thật health ok/db=true.

Các thao tác Chrome dùng dữ liệu tổng hợp và API mô phỏng. Ảnh/kết quả máy nằm trong .superpowers/deploy-20261222/attendance-label-cleanup và attendance-label-cleanup-short, ngoài Git.

Quy tắc đăng nhập đã chốt: [Điểm danh/PIN](ATTENDANCE_LOGIN_POLICY_20261223.md).
