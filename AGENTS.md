# Workspace Rules — ic3moslearning

## Quy tắc bắt buộc sau khi hoàn thành yêu cầu (GitHub Push & Web Deploy)

Sau khi hoàn thành bất kỳ yêu cầu thay đổi mã nguồn/giao diện nào và kiểm tra (`npm run typecheck`, tests liên quan, `npm run build`) đều đạt, **bắt buộc tự động thực hiện đủ các bước sau trước khi báo cáo cho người dùng** (không chờ nhắc lại):

1. Stage và commit các thay đổi lên nhánh `main` (chỉ stage các file thuộc yêu cầu hiện tại).
2. Push lên GitHub:
   ```powershell
   git push origin main
   ```
3. Deploy web production lên Cloudflare Pages bằng đúng nhãn nhánh production `feat/first-playable` (để cập nhật trực tiếp `https://ic3moslearning.pages.dev`, tránh tạo nhánh preview `main.`):
   ```powershell
   npx wrangler --cwd apps/web pages deploy dist --project-name ic3moslearning --branch feat/first-playable --commit-hash <short-hash> --commit-dirty=false
   ```
4. Xác nhận `git status --short` sạch và chỉ báo cáo hoàn thành sau khi cả **push GitHub** lẫn **deploy production** (`https://ic3moslearning.pages.dev`) đều thành công.
