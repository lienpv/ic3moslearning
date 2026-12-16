# CB-02 — Môi trường và triển khai

Ngày 15/12/2026. Trạng thái: local đã chạy Supabase và migration core; đã xác minh tài khoản Cloudflare/Supabase và project Singapore. Còn cấu hình triển khai cloud/remote và môi trường tách riêng; chưa hoàn tất CB-02.

**Trạng thái hiện hành 16/12/2026:** chủ dự án chọn dùng CSDL Singapore hiện tại, dừng tạo staging riêng. CLI kiểm tra chỉ đọc xác nhận project vẫn là `rugtzfigswpodskbqflr`, ACTIVE_HEALTHY/ap-southeast-1 và public chưa có bảng; sau dry-run chỉ liệt kê core, đã áp migration `20261215000100_core.sql` thành công, tạo 11 bảng/11 RLS. Không có reset/seed demo lên cloud. Đã cấu hình APP_ORIGIN cho địa chỉ Pages dự kiến và SECRET_PEPPER ngẫu nhiên, lưu bản vận hành trong Windows Credential Manager. Chưa deploy Edge hoặc tạo Pages; đang chờ phê duyệt bước online.

| Môi trường | Dữ liệu | Secret | Cách chạy |
|---|---|---|---|
| Local | Supabase local riêng project_id ic3moslearning, fixture giả | .env.local/.dev.vars bị Git ignore | npm run supabase:start; npm run dev:api; npm run dev:web |
| Preview/staging | Tạm hoãn theo quyết định 16/12 | Không có project riêng; Pages preview không có API target | Chưa triển khai |
| Cloud hiện tại | Chưa có tài khoản/lớp/học sinh thật | Supabase Edge secrets + bản vận hành trong keyring; Pages chỉ API_ORIGIN/APP_ORIGIN | Singapore Healthy, core migration và secrets đã áp; chờ deploy |

Kho Git: https://github.com/lienpv/ic3moslearning, nhánh feat/first-playable kế thừa main ban đầu. Chủ dự án yêu cầu lưu checkpoint rồi tạm dừng; không triển khai online trong bước bàn giao. package-lock khóa phiên bản thư viện, .env.example chỉ tên biến/giá trị local không đặc quyền. Export/PIN/outputs không vào Git; bảng tiến độ hiện hành được lưu tại plans/tracking/IC3_Task_Tracker.xlsx. Hợp đồng RPC và quyền: [CB-04](RPC_AND_ACCESS.md).

Local và cloud không chia sẻ cookie hoặc CSDL. API local là Supabase Edge; Vite chỉ proxy phát triển, không dùng API Node thường trực. Việc UI/build/test local chạy được không được ghi thành đã deploy cloud. Còn làm: Pages project/deploy và Edge deploy. Không lưu mật khẩu, access token hoặc service key vào tài liệu. Trước nhập dữ liệu thật, cần hoàn thành phương án sao lưu/khôi phục secret vận hành; file Git không chứa pepper hoặc token.

## Project mới đã xác minh

Cập nhật 16/12/2026: Wrangler đã được chủ dự án cho phép và kết nối thành công với quyền user read/account read/pages write, kèm background refresh bắt buộc. Credential mã hóa bằng khóa Windows Credential Manager; không đưa vào Git. Tổ chức Supabase đã xác nhận ở Free qua Billing dashboard. Đang chờ phê duyệt cụ thể tạo `ic3moslearning-staging` ở Singapore để tách dữ liệu thử; project này chưa tồn tại. Các câu “Wrangler chưa đăng nhập” bên dưới mô tả mốc bàn giao ngày 15/12, được thay bởi cập nhật này.

Chủ dự án đã đăng nhập Supabase CLI 3.6.0 trên máy cơ quan; link project mới thành công. Đọc metadata từ xa xác nhận ACTIVE_HEALTHY/ap-southeast-1; truy vấn chỉ đọc trả public base tables rỗng và functions list rỗng. `db push --remote=rugtzfigswpodskbqflr --dry-run --skip-vault` chỉ liệt kê migration core, không áp migration. Wrangler chưa đăng nhập. Máy nhà cần đăng nhập CLI riêng khi tiếp tục cloud; không gửi token hoặc mật khẩu vào chat. Chưa triển khai ứng dụng lên project cloud mới.

- Chủ dự án tự xóa project Ireland và tạo lại cùng tên tại Singapore. Đã đọc dashboard xác nhận region **ap-southeast-1**, trạng thái **Healthy** ngày 15/12/2026.
- [Dashboard mới](https://supabase.com/dashboard/project/rugtzfigswpodskbqflr); API origin `https://rugtzfigswpodskbqflr.supabase.co`. Mã project cũ không dùng trong cấu hình hiện hành.
- [Danh mục môi trường không chứa secret](../../supabase/environments.json). Cấu hình local dùng cổng 65420–65423 vì Windows chặn cổng DB mặc định; không thay cấu hình mạng của Windows.
