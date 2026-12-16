# CB-02 — Môi trường và triển khai

Cập nhật 16/12/2026: đã hoàn tất chuẩn bị local/cloud theo quyết định dùng trực tiếp project Singapore hiện tại. Chủ dự án dừng staging riêng và phê duyệt tạo Pages + triển khai bản khung. Chưa nghiệm thu toàn hệ thống; [bằng chứng online](../reviews/CLOUD_PREVIEW_VERIFICATION.md).

| Môi trường | Dữ liệu và secret | Trạng thái |
|---|---|---|
| Local | Supabase riêng ic3moslearning, fixture giả; .env.local bị Git ignore | DB 65422, API 65421, Studio 65423; API/Vite chạy riêng |
| Cloud hiện tại | Project Singapore; Edge secrets, bản vận hành ở Windows Credential Manager | Core 11 bảng bật RLS; Pages + Edge API đã deploy |
| Preview/staging | Tạm hoãn theo quyết định trực tiếp của chủ dự án | Không tạo project thứ hai; Pages preview không có API target |

## Đích đang sử dụng

- Supabase: rugtzfigswpodskbqflr, ap-southeast-1, ACTIVE_HEALTHY. [Dashboard](https://supabase.com/dashboard/project/rugtzfigswpodskbqflr).
- API origin: https://rugtzfigswpodskbqflr.supabase.co; function api dùng import map Deno và phiên opaque của ứng dụng. Chỉ function này đặt verify_jwt=false, route riêng vẫn kiểm tra phiên/quyền.
- [Trang online](https://ic3moslearning.pages.dev), [giáo viên](https://ic3moslearning.pages.dev/giao-vien). Cloudflare Pages ic3moslearning, production branch feat/first-playable, direct upload; chưa bật tự deploy GitHub.
- Kho: https://github.com/lienpv/ic3moslearning, nhánh feat/first-playable. [Danh mục không chứa secret](../../supabase/environments.json), [cấu hình Pages](../../apps/web/wrangler.jsonc).

## Thao tác và phạm vi

Cloud đã áp duy nhất 20261215000100_core.sql sau dry-run xác nhận đích và public chưa có bảng ứng dụng. Đọc lại: 11/11 bảng bật RLS; anon không SELECT students hoặc EXECUTE auth_teacher_lookup. Không reset CSDL cloud hoặc nạp fixture demo. Trường/tài khoản đầu tiên được khởi tạo theo thông tin chủ dự án cung cấp, tách khỏi dữ liệu demo local.

Pages giữ API_ORIGIN và APP_ORIGIN. SUPABASE_* đặc quyền/SECRET_PEPPER chỉ ở Edge; pepper vận hành và mật khẩu tạm đầu tiên giữ trong Windows Credential Manager, không ghi Git hoặc log mặc định. Wrangler OAuth có quyền user read/account read/pages write và background refresh bắt buộc; credential mã hóa với khóa trong Windows Credential Manager. Tài khoản CLI ở máy khác cần đăng nhập riêng.

Test, reset và seed demo vẫn chỉ loopback cổng 65422; không query/fragment override. Vite luôn proxy về Edge local. Pages config root dùng origin local, production dùng origin cloud, preview để trống đích. Nếu mở preview có dữ liệu riêng sau này phải tách cấu hình trước.

## Kiểm tra và phần còn làm

Health Pages → Edge → DB trả 200, API không cache, thiếu phiên trả 401, Origin sai trả 403; cookie ứng dụng qua Pages có HttpOnly/Secure/SameSite=Lax. Chrome thật hiện Đã sẵn sàng và form giáo viên. Khung online chưa có luồng làm/nộp bài hoặc dữ liệu lớp/học sinh thật, chưa đo tải 130 em. Việc deploy khung không thay nghiệm thu chức năng và vận hành ở VH.

Trước nhập dữ liệu thật, hoàn thiện phương án sao lưu/khôi phục secret vận hành và dữ liệu. Không lấy Git làm nơi lưu pepper, token, mật khẩu/PIN hoặc export riêng. Hợp đồng quyền: [CB-04](RPC_AND_ACCESS.md); lịch sử quyết định/thao tác: [nhật ký](../reviews/IMPLEMENTATION_LOG.md).
