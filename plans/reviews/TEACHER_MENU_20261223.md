# Menu giáo viên — 23/12/2026

Đã triển khai commit 8114578 lên Cloudflare Pages, deployment f045e0f4, tại https://ic3moslearning.pages.dev/giao-vien.

## Phạm vi đã chốt

- Đủ 7 nhóm và 19 mục, đúng thứ tự/tên chủ dự án cung cấp.
- Mặc định mở HOẠT ĐỘNG GIẢNG DẠY. Nhấn tên nhóm hoặc mũi tên mở/đóng; mở nhóm khác sẽ đóng nhóm trước. Có thể đóng tất cả.
- Màn hình <=1000px ẩn sidebar, giữ nút menu góc trên trái. Nhấn nút trượt menu ra; chọn mục, nhấn ngoài, nút đóng hoặc Escape sẽ đóng lại. Giữ focus trong menu khi mở và khóa cuộn nền; hỗ trợ thay đổi kích thước màn hình và giảm chuyển động.
- Giữ trang quản lý trải hết chiều rộng. Sidebar có thanh cuộn riêng khi cần.
- Bảng điều khiển mở dashboard hiện có. Khung giờ học dùng chức năng Giờ ra vào lớp hiện có. Hai mục báo cáo hiển thị riêng bảng số tiết và sĩ số; đường dẫn thống kê cũ vẫn dùng được.
- Chế độ thi/Ôn tập và AI & Tích hợp mở riêng công tắc hiện có. Cấu hình chung giữ các cấu hình hiện hành. Đây là thay đổi điều hướng/hiển thị, không bổ sung cơ chế AI mới.

Theo quyết định của chủ dự án, 5 mục chưa có chức năng giữ trang trống: Trường/Trung tâm, Lịch học bù, Chương trình/Môn học, Chủ đề, Đăng nhập & Phân quyền. Mỗi mục có đường dẫn và tiêu đề riêng, không hiện nhầm danh sách bộ đề hoặc thêm thông báo chờ phát triển.

## Kiểm chứng

- TypeScript: npm run typecheck đạt.
- Web suite: 136/136 kiểm thử trong 33 tệp đạt, gồm 17 kiểm thử tập trung navigation/workspace/stats.
- npm run build:pages đạt, gồm biên dịch Pages Functions.
- Chrome bản cục bộ và tài nguyên production đạt ở 1440/1000/768/390px. Kiểm tra đủ nhóm/mục, mặc định và đóng hết, nhấn mũi tên, 5 trang trống, 2 cấu hình riêng, 2 báo cáo riêng; menu mobile tự đóng sau chọn, Escape, backdrop và chuyển breakpoint. Không tràn ngang hoặc lỗi JavaScript. Chiều rộng frame bằng viewport ở cả bốn kích thước.
- Kiểm thử Chrome dùng API mô phỏng trong browser context, không gọi thao tác ghi lên dữ liệu trường. Không phải nghiệm thu lại nghiệp vụ/DB của từng trang qua dữ liệu thật.
- Kiểm tra API thật chỉ đọc: GET /api/health trả HTTP 200, ok=true và db=true.
- Ảnh và kết quả máy: .superpowers/deploy-20261222/teacher-menu/results.json và các tệp PNG (cục bộ, không commit).

Đã ghi nhận bằng chứng vào GV-02 trong bảng Excel và TASK_TRACKER.md. Không đánh hoàn tất các chức năng còn thiếu, không áp migration.
