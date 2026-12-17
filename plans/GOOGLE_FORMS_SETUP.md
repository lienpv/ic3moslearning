# Cấu hình kết nối Google Forms một lần

Đã hoàn thành trên bản online ngày 17/12/2026: dùng Web client trong project Google cũ, Forms API Enabled, tài khoản chủ dự án là Test user; đã nhập bộ đề thật đầu tiên. Các bước dưới giữ để vận hành/cấu hình lại khi cần, không phải yêu cầu tạo client thêm lần nữa.

Chức năng ở **Bộ đề → Nhập từ Forms**. Tài khoản giáo viên của web vẫn dùng tên đăng nhập/mật khẩu hiện tại. Google chỉ cấp quyền đọc Forms khi giáo viên bấm kết nối; không nhập mật khẩu Google vào web IC3.

1. Mở [Google Cloud Console](https://console.cloud.google.com/), chọn project dùng cho IC3 (hoặc tạo project riêng nếu chưa có).
2. Trong API Library, bật **Google Forms API**.
3. Trong **Google Auth Platform**, cấu hình tên ứng dụng `IC3 Learning` và thông tin liên hệ của chủ dự án. Nếu đang thử nghiệm, thêm tài khoản Google của giáo viên vào Test users. Chọn quyền `https://www.googleapis.com/auth/forms.body.readonly`; chưa cần quyền ghi Forms hoặc đọc bài trả lời.
4. Tạo OAuth client loại **Web application**, đặt Authorized JavaScript origins:
   - `https://ic3moslearning.pages.dev`
   - `http://localhost:5173` nếu cần thử local.
5. Luồng popup token model không dùng callback URL của Supabase Auth và không cần Client Secret. Lấy **Client ID** kết thúc bằng `.apps.googleusercontent.com`; đây là mã công khai.
6. Người vận hành đặt `GOOGLE_FORMS_CLIENT_ID` vào Supabase Edge Function secrets của đúng project `rugtzfigswpodskbqflr`, hoặc `.env.local` khi thử local. Không thay `SECRET_PEPPER` hay các khóa xác thực hiện có. Ví dụ CLI, thay giá trị mẫu trước khi chạy:

```powershell
npx supabase secrets set --remote=rugtzfigswpodskbqflr GOOGLE_FORMS_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com --yes
```

7. Tải lại trang giáo viên, mở Bộ đề, chọn Nhập từ Forms và chọn tài khoản có quyền chỉnh sửa Form đó. Kiểm tra câu hỏi/đáp án/điểm/required/ảnh rồi xác nhận. Bộ đề nhập vẫn chờ kiểm tra, chưa tự mở cho học sinh.

Chỉ origin ổn định được khai báo ở trên có thể mở Google popup. URL preview ngẫu nhiên của Pages phải được cấu hình riêng nếu dùng. Form chưa được chia sẻ cho tài khoản đã chọn sẽ báo lỗi quyền; dùng tài khoản đúng hoặc chỉnh chia sẻ tại Google theo quyết định của chủ Form.

Nguồn: [token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [Forms get/scopes](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms/get).
