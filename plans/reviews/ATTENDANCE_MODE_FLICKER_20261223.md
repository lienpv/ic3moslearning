# Sửa chớp giật khi đổi chế độ đăng nhập — 23/12/2026

Đã online commit 896f817, Pages 694864e3, tại https://ic3moslearning.pages.dev/giao-vien/diem-danh.

Nguyên nhân: toggleLock dùng trạng thái saving của cả màn Điểm danh. Khi chờ API, toàn bộ control bị khóa/mờ và nút Lưu điểm danh đổi sang Đang lưu…; checkbox chỉ đổi sau khi API trả lời. Tái hiện Chrome với 12 học sinh cho thấy 49 control bị disabled, nhưng không có điều hướng hay GET điểm danh mới.

Bản sửa tách trạng thái lưu công tắc. Checkbox đổi ngay và chỉ tạm khóa riêng nó trong lúc lưu; các thao tác điểm danh vẫn hoạt động, nút Lưu điểm danh và vị trí cuộn ổn định. Khi lỗi, chỉ checkbox trở về giá trị trước và hiển thị lỗi; phần điểm danh đang nhập được giữ. Kết quả lưu chỉ cập nhật trường chế độ của snapshot mới nhất, và một lần đọc bắt đầu trước khi chế độ được lưu không ghi đè kết quả vừa xác nhận.

Kiểm chứng:

- Đã thấy 3 kiểm thử hồi quy thất bại trên mã cũ, sau sửa cả 19 kiểm thử AttendancePage đạt.
- Typecheck, Pages build và toàn bộ 344/344 kiểm thử trong 80 tệp đạt; các kiểm thử DB dùng máy thử cô lập 127.0.0.1:65425.
- Chrome bản build cục bộ và production ở 1440/390px với API giữ phản hồi chậm: chỉ 1 control bị disabled, nhãn Lưu điểm danh giữ nguyên, bảng là cùng node DOM, không điều hướng hay GET điểm danh lại, scrollLeft giữ nguyên và vẫn thay đổi Có mặt được trong khi lưu công tắc.
- Kiểm thử lỗi lưu giữ bản nháp, rollback đúng checkbox và trường hợp GET cũ hoàn tất sau PUT xác nhận đều đạt.
- Chrome dùng API mô phỏng, không ghi dữ liệu thử vào DB trường. Kiểm tra API online thật chỉ đọc health trả ok/db=true.
- Ảnh/kết quả máy cục bộ: .superpowers/deploy-20261222/mode-flicker/before.json và fixed.json cùng các PNG.

Giao diện trước: [Lược bỏ nhãn](ATTENDANCE_LABEL_CLEANUP_20261223.md).
