# CB-02 — Môi trường và triển khai

Ngày 15/12/2026. Trạng thái: local đã chạy Supabase và migration core; đã xác minh tài khoản Cloudflare/Supabase và project Singapore. Còn cấu hình triển khai cloud/remote và môi trường tách riêng; chưa hoàn tất CB-02.

| Môi trường | Dữ liệu | Secret | Cách chạy |
|---|---|---|---|
| Local | Supabase local riêng project_id ic3moslearning, fixture giả | .env.local/.dev.vars bị Git ignore | npm run supabase:start; npm run dev:api; npm run dev:web |
| Preview/staging | Fixture và dữ liệu thử được cho phép | Cloudflare Pages preview + Edge staging riêng, chưa cấu hình | Tài khoản đã có; chưa deploy, không dùng DB/secrets production |
| Production | Dữ liệu thật đã đối chiếu | Supabase Edge secrets; Pages chỉ API_ORIGIN/APP_ORIGIN | Project mới Healthy tại Singapore; chưa cấu hình secret/migration/deploy |

Kho Git: https://github.com/lienpv/ic3moslearning, nhánh feat/first-playable kế thừa main ban đầu. Chủ dự án yêu cầu lưu checkpoint rồi tạm dừng; không triển khai online trong bước bàn giao. package-lock khóa phiên bản thư viện, .env.example chỉ tên biến/giá trị local không đặc quyền. Export/PIN/outputs không vào Git; bảng tiến độ hiện hành được lưu tại plans/tracking/IC3_Task_Tracker.xlsx. Hợp đồng RPC và quyền: [CB-04](RPC_AND_ACCESS.md).

Môi trường không được chia sẻ cookie hoặc CSDL. API local là Supabase Edge; Vite chỉ proxy phát triển, không dùng API Node thường trực. Việc UI/build/test local chạy được không được ghi thành đã deploy staging/production. Còn làm: Pages project, Cloudflare CLI và secret/migration/Edge riêng cho cloud. Không lưu mật khẩu, access token hoặc service key vào tài liệu.

## Project mới đã xác minh

Chủ dự án đã đăng nhập Supabase CLI 3.6.0 trên máy cơ quan; link project mới thành công. Đọc metadata từ xa xác nhận ACTIVE_HEALTHY/ap-southeast-1; truy vấn chỉ đọc trả public base tables rỗng và functions list rỗng. `db push --remote=rugtzfigswpodskbqflr --dry-run --skip-vault` chỉ liệt kê migration core, không áp migration. Wrangler chưa đăng nhập. Máy nhà cần đăng nhập CLI riêng khi tiếp tục cloud; không gửi token hoặc mật khẩu vào chat. Chưa triển khai ứng dụng lên project cloud mới.

- Chủ dự án tự xóa project Ireland và tạo lại cùng tên tại Singapore. Đã đọc dashboard xác nhận region **ap-southeast-1**, trạng thái **Healthy** ngày 15/12/2026.
- [Dashboard mới](https://supabase.com/dashboard/project/rugtzfigswpodskbqflr); API origin `https://rugtzfigswpodskbqflr.supabase.co`. Mã project cũ không dùng trong cấu hình hiện hành.
- [Danh mục môi trường không chứa secret](../../supabase/environments.json). Cấu hình local dùng cổng 65420–65423 vì Windows chặn cổng DB mặc định; không thay cấu hình mạng của Windows.
