# Quy trình sao lưu và kiểm chứng khôi phục (VH-02)

Ngày kiểm chứng: 28/12/2026.

## Công cụ đã dựng
- `npm run backup:local -- --out <thư mục>`: xuất toàn bộ bảng schema `public` ra các tệp JSON cùng `manifest.json` chứa số dòng và checksum SHA-256 của từng bảng ([backupDatabase.ts](../../tools/scripts/backupDatabase.ts)).
- `npm run restore:verify -- <thư mục>`: chỉ chạy trên CSDL cô lập `127.0.0.1:65425` (chặn cứng qua `assertIsolatedTestDatabase`), kiểm tra toàn vẹn checksum SHA-256, số dòng và sự tồn tại của toàn bộ bảng ([restoreTest.ts](../../tools/scripts/restoreTest.ts)).

## Kết quả chạy kiểm chứng thực tế trên DB cô lập `127.0.0.1:65425`
- `backup:local`: `{"ok":true,"tableCount":35}` (tệp lưu tại `.superpowers/backups/verify-isolated`, bị Git ignore).
- `restore:verify`: `{"ok":true,"verifiedTables":35,"verifiedRows":15,"mismatches":[]}`.

## Danh mục secrets cần sao lưu ngoài Git
- `SECRET_PEPPER` (Supabase Edge secrets + Windows Credential Manager).
- `GEMINI_API_KEY` (khi bật sinh lời giải AI thật).
- `AI_WORKER_SECRET` (nếu cấu hình cron gọi `ai-worker`).
- Không lưu mật khẩu, PIN, hoặc dump dữ liệu học sinh vào Git.

## Lịch vận hành đề xuất trước khi chạy thử 3 lớp
1. Định kỳ hằng tuần (hoặc trước mỗi đợt cập nhật migration), xuất bản sao lưu CSDL vào kho riêng có mã hóa.
2. Chạy `restore:verify` trên DB cô lập sau khi xuất.
3. Đối chiếu danh mục ảnh Storage bằng `tools/media/inventory.ts`.
