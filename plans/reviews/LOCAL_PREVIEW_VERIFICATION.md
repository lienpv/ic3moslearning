# Bản chạy thử cục bộ — nền tảng và đăng nhập

Ngày 15/12/2026. Phạm vi NT-01/02/03/04/05 đang triển khai cuốn chiếu, có kiểm tra cục bộ; trạng thái task tổng thể còn phụ thuộc CB-02/cloud theo bảng. **Chưa có luồng làm/nộp bài hoặc nhập dữ liệu thật.**

## Đã kiểm tra

- React/Vite/Tailwind và thành phần shadcn Button; form chọn lớp/tên/PIN, đăng nhập giáo viên, đổi mật khẩu lần đầu, logout, tổng quan lớp từ API. Font tự host. Không dùng localStorage để giả phiên.
- Hono Edge + Pages proxy cố định origin; health chỉ 200 khi RPC DB qua. Ghi dùng Origin, cookie HttpOnly/SameSite=Lax, Secure trên HTTPS; DB chỉ hash token, 12 giờ.
- PostgreSQL thật: core schema, FK/unique/check, RLS và quyền execute; URL reset/seed/test chỉ loopback port65422, không query/fragment override.
- PBKDF2 600000 + pepper/HMAC; PIN giữ 0 đầu. Giới hạn thử PIN trong PostgreSQL, UUID canonical; chỉ chủ lớp được reset học sinh đã chọn. Reset/đổi mật khẩu revoke phiên; login so lại hash dưới khóa actor trước khi tạo phiên.
- Các kiểm thử hồi quy có RED→GREEN cho health/proxy, hashing, schema, auth, UI và ba lỗi từ rà soát độc lập. Bộ seed được kiểm tra idempotent, không reset mật khẩu/PIN tài khoản đã có.
- Kiểm tra đường thực Vite `/api` → Supabase Edge → PostgreSQL cho health, roster, student login/me/logout; không chỉ app.request/mock.

## Rà soát độc lập

Reviewer chỉ đọc mã trong phạm vi preview đăng nhập, không sửa file. Không có Critical; ba Important đã được sửa trong một lượt:

1. Login đang xác minh secret cũ có thể tạo phiên sau reset: regression giáo viên/học sinh tái hiện 200 thay 401; nay RPC khóa actor, compare hash và tạo phiên nguyên tử.
2. UUID hoa/thường tạo nhiều limiter hoặc reset trùng: regression tái hiện 200 thay 429/400; nay canonical trước cả limiter và reset/so khớp.
3. DSN localhost có query override sang host khác: regression guard chấp nhận sai; nay từ chối search/hash trước kết nối.

Hai minor đã được hoàn thiện trước checkpoint bàn giao, có regression RED→GREEN:

- Limiter giữ reservation trước PBKDF2; đăng nhập thành công giải phóng reservation cùng cửa sổ trong transaction tạo phiên. Bảy lần đăng nhập đúng liên tiếp được chấp nhận; năm lần sai/pending vẫn khóa. Reservation cũ không giảm bộ đếm của cửa sổ mới.
- Sau đổi mật khẩu, giao diện giữ thông báo đã lưu nếu `/auth/me` lỗi; nút vào trang giáo viên chỉ thử lại lấy phiên, không gửi lại đổi mật khẩu. Thành công chuyển URL tới tổng quan.

Checkpoint: **24/24 tests trong 9 tệp, typecheck, build và verify:fixtures qua**. Tiêu chí toàn task vẫn còn phần cloud/dữ liệu thật/kiểm tra trình duyệt.

## Còn thiếu

- Cloud: Supabase CLI đã đăng nhập/link Singapore, kiểm tra chỉ đọc và dry-run thành công; chưa áp migration hoặc deploy app. Wrangler chưa đăng nhập, Pages/secret/môi trường thử riêng chưa cấu hình.
- Chưa đo 130 login/nộp đồng thời, chưa có bộ chấm/nhiệm vụ/nháp/AI/thi/điểm danh của hệ thống mới. Lịch học bù Pending.
- Chưa nghiệm thu trực quan desktop/mobile bằng trình duyệt; lần mở preview bằng công cụ bị hủy trước khi thực hiện. Test DOM/build không thay bước này.

URL thử và tài khoản giả lập: [README](../../README.md). Kết quả kiểm tra mới nhất được ghi ở [nhật ký](IMPLEMENTATION_LOG.md) và Excel; không coi tài liệu này là chứng nhận production.
