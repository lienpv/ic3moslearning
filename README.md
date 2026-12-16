# IC3 Learning

Web học Tin học cho học sinh. Nền tảng đã chốt: React/Vite + Cloudflare Pages, Hono/Supabase Edge Functions + PostgreSQL RPC + Supabase Storage. [Theo dõi task](plans/TASK_TRACKER.md) · [Nhật ký](plans/reviews/IMPLEMENTATION_LOG.md) · [Tiếp tục ở máy nhà](plans/HANDOFF.md).

Bản khung online: [ic3moslearning.pages.dev](https://ic3moslearning.pages.dev), [góc giáo viên](https://ic3moslearning.pages.dev/giao-vien). Đã kết nối CSDL Singapore hiện tại theo lựa chọn chủ dự án; [bằng chứng và phạm vi](plans/reviews/CLOUD_PREVIEW_VERIFICATION.md). Chưa có luồng làm/nộp bài hoặc dữ liệu lớp/học sinh thật.

## Bản cục bộ hiện tại

Chạy được chọn lớp/tên/PIN, đăng nhập giáo viên, bắt buộc đổi mật khẩu tạm, đăng xuất và tổng quan lớp từ DB. **Chưa có luồng làm/nộp bài hoặc dữ liệu học sinh thật**. Lịch học bù Pending, chờ rule mới.

Đã cài Node.js 24 và Docker Desktop đang chạy:

```powershell
npm ci
npm run setup:local
npm run supabase:start
```

`setup:local` tạo `.env.local` với SECRET_PEPPER ngẫu nhiên và DATABASE_URL local cổng 65422; chạy lại sẽ giữ nguyên file. Không đưa service-role key/pepper vào Vite hoặc Git. Supabase CLI tự cấp biến SUPABASE_* cho Edge local.

```powershell
npm run migrate:local
npm run seed:demo
```

Mở hai terminal tại thư mục dự án:

```powershell
npm run dev:api
```

```powershell
npm run dev:web
```

Mở [http://localhost:5173](http://localhost:5173). Studio local dùng cổng 65423. Reset sẽ xóa **DB local thử nghiệm** của dự án; không chạy khi đang cần giữ bài thử. Helper từ chối URL cloud/cổng khác. Khi đã seed và thay đổi mật khẩu/PIN, chạy lại seed giữ nguyên thông tin đã đổi.

| Tài khoản giả lập mới tạo | Thông tin vào thử |
|---|---|
| Giáo viên | `giaovien.demo` / `DemoLocal123` — phải đổi lần đầu |
| Học sinh mẫu A, lớp 4.G1 | PIN `0012` |
| Học sinh mẫu B, lớp 4.G1 | PIN `0034` |

Thông tin này chỉ cho fixture trên local. Seed demo bị chặn trên cloud. Không dùng mật khẩu/PIN mẫu cho học sinh thật.

## Kiểm tra

```powershell
npm run verify:fixtures
npm run typecheck
npm test
npm run build
```

Khi hai dev server đang chạy và fixture demo còn dùng PIN mẫu, chạy `npm run verify:preview` để kiểm tra Chrome headless desktop/mobile, student login/logout thực và form giáo viên. Cần Chrome đã cài; ảnh kiểm tra ở thư mục scratch bị Git ignore. Bộ chấm thang 1000 và kiểm tra câu bắt buộc đã có thư viện/kiểm thử, chưa được nối thành luồng làm/nộp bài; [bằng chứng HS-01](plans/reviews/HS-01-grading-checkpoint.md).

Test DB kết nối PostgreSQL local thực, tạo dữ liệu riêng và dọn sau kiểm tra; không dùng DB production. Trạng thái kiểm tra được ghi theo từng task, không coi test mock là đã nghiệm thu SQL.

## Cloud

Pages/Edge API đã deploy vào project Singapore hiện tại; core có 11 bảng bật RLS. Staging riêng tạm hoãn theo quyết định ngày 16/12. [Môi trường và phần còn làm](plans/contracts/LOCAL_AND_CLOUD.md). Kiểm thử/reset/seed demo chỉ dùng local; bản online chưa phải nghiệm thu toàn hệ thống.

Sau khi operator khởi tạo tài khoản đầu tiên, chủ máy tự xem mật khẩu tạm trong terminal riêng (không gửi lên chat): `npm run bootstrap:teacher -- --username lienpv --show-temporary-password`. Công cụ cần Supabase CLI đã login và keyring của máy khởi tạo; không phục hồi mật khẩu đã đổi hoặc đặt lại tài khoản. Đăng nhập online sẽ yêu cầu đổi mật khẩu lần đầu.
