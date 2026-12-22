# Cấu hình trường và lớp

Đã triển khai trang Cấu hình tại /giao-vien/cau-hinh trong worktree tích hợp codex/teacher-integration-20261221.

| Cấu hình | Toàn trường | Từng lớp |
|---|---|---|
| Yêu cầu PIN | Tắt để bỏ yêu cầu PIN cho mọi lớp. Bật để áp dụng lựa chọn từng lớp. | Chọn yêu cầu PIN khi toàn trường cho phép. |
| Chế độ thi | Bật để áp dụng cho mọi lớp. Tắt để trở về lựa chọn từng lớp. | Lớp bật thi có trạng thái AI hiệu lực là tắt. |
| Trợ giúp với AI | Tắt để chặn mọi lớp. Bật để áp dụng lựa chọn từng lớp. | Giữ lựa chọn trước khi thi để khôi phục khi hết thi. |

API và RPC xác định trường theo phiên giáo viên, kiểm tra quyền sở hữu lớp và tính trạng thái hiệu lực trên máy chủ. Cấu hình áp dụng toàn trường dùng quyền giáo viên cùng trường, phù hợp mô hình quyền hiện tại. Cấu hình lớp chỉ dành cho giáo viên phụ trách lớp.

Khi bật lại yêu cầu PIN, phiên học sinh đã vào bằng chọn tên phải xác thực lại. PIN đang lưu được giữ nguyên. Khóa lớp và điều kiện điểm danh tiếp tục được kiểm tra trong luồng đăng nhập này.

Đã sửa xử lý lỗi lưu để giữ thông báo và tải lại trạng thái từ máy chủ. Trong lúc tải lại, các công tắc tạm khóa.

## Kiểm chứng

- Typecheck và build Cloudflare Pages đạt.
- Bộ hồi quy đạt 303 kiểm thử trong 77 tệp với PostgreSQL cục bộ riêng tại cổng 65425.
- Chrome chạy bản build qua Pages proxy, API Hono và PostgreSQL thật. Hai lớp thử xác nhận bật thi từng lớp, bật/tắt thi toàn trường, khôi phục AI theo lựa chọn cũ, tải lại trang vẫn giữ cấu hình, đăng nhập khi tắt PIN và thu hồi phiên đó khi bật PIN.
- Chrome ở chiều rộng 390 px hiển thị vừa màn hình. Không ghi nhận lỗi JavaScript.
- Dữ liệu thử được dọn sau mỗi lần chạy. Báo cáo máy và ảnh nằm trong .superpowers/sdd/teacher-abc-integration/settings-browser.

## Phạm vi còn chờ

Migration 20261215000650_school_class_settings.sql đã áp lên PostgreSQL thử nghiệm. Đã triển khai migration, API và web lên production ngày 22/12/2026, kiểm chứng Chrome online đạt. Chi tiết tại [hồ sơ triển khai](ONLINE_TEACHER_ROLLOUT.md).

Đã có công tắc và API trạng thái AI hiệu lực. Luồng sinh lời giải AI và các quy tắc giám sát thi trong Plan 5/6 vẫn thuộc các task phụ thuộc. THI-06 tiếp tục Đang làm cho đến khi các luồng đó được tích hợp và kiểm chứng.
