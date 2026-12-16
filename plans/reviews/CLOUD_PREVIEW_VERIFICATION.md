# Bản chạy thử online — 16/12/2026

- Trang chính: https://ic3moslearning.pages.dev ; giáo viên: https://ic3moslearning.pages.dev/giao-vien .
- Deployment đầu tiên: https://043f92aa.ic3moslearning.pages.dev ; nguồn `dcee17e`, nhánh `feat/first-playable`, direct upload thủ công. Chưa bật tự deploy GitHub.
- Supabase hiện tại: `rugtzfigswpodskbqflr`, Singapore `ap-southeast-1`, ACTIVE_HEALTHY. Chủ dự án chọn dùng trực tiếp và dừng staging riêng; local/test/demo vẫn tách hoàn toàn.
- Migration `20261215000100_core.sql` đã áp sau dry-run: 11 bảng, 11 bật RLS. Quyền anon SELECT students và EXECUTE auth_teacher_lookup đều false. Không reset CSDL cloud hoặc nhập fixture demo.
- Edge API đã deploy cùng import map Deno, verify_jwt=false riêng function api vì route dùng phiên opaque của ứng dụng. APP_ORIGIN/SECRET_PEPPER ở Edge secrets; bản pepper vận hành ở Windows Credential Manager. Pages chỉ giữ hai origin, không có service-role key/pepper.

## Kết quả qua đường công khai Pages → Edge → DB

| Kiểm tra | Kết quả |
|---|---|
| GET `/`, `/giao-vien` | 200 HTML, SPA route hoạt động |
| GET `/api/health` | 200 `{ok:true,db:true}`, Cache-Control no-store |
| GET `/api/public/classes` trước nhập lớp | 200 `[]`, no-store |
| GET `/api/auth/me` khi chưa đăng nhập | 401 |
| POST login Origin ngoài cấu hình | 403 |
| POST login Origin hợp lệ, body rỗng | 400 |
| POST logout Origin hợp lệ, chưa có phiên | 204; cookie của ứng dụng có HttpOnly/Secure/SameSite=Lax |
| Chrome trên trang thật | Hiện “Đã sẵn sàng”; mở được form giáo viên |

Kiểm tra local trước triển khai: grader 11 test mới RED→GREEN, suite nền tảng + grader 35/35, typecheck, Vite build và Pages Function compile qua. Smoke Chrome local desktop/mobile không tràn ngang; student login/logout thực và cookie đã kiểm tra. Công cụ bootstrap giáo viên có thêm 3 kiểm thử SQL local trên schema riêng, chặn bootstrap lần hai và giữ credential đã có.

## Giới hạn và bước nối tiếp

Khung online chưa có màn làm/nộp bài, điểm danh, AI, thi hoặc dữ liệu lớp/học sinh thật. Chưa đo tải 130 em. Bộ chấm là thư viện máy chủ, shared chỉ có validator dùng public shape; HS-02/05 phải nối snapshot/submit vào bộ chấm.

Tài khoản giáo viên đầu tiên đã được tạo theo thông tin chủ dự án. Qua Pages thực: login 200, me 200/kind teacher/mustChangePassword true, overview trả 403 khi chưa đổi mật khẩu; cookie HttpOnly/Secure, phiên kiểm tra đã logout. NT-03/05 chờ chủ dự án đổi mật khẩu đầu tiên trên bản online.

Công cụ operator bootstrap chỉ thêm teacher đầu tiên nếu chưa có user, bắt buộc đổi mật khẩu và không reset tài khoản đã có. Rà soát phát hiện race giữa hai tiến trình ghi keyring; đã bổ sung khóa độc quyền theo project trong temp của cùng tài khoản máy, bao quanh đọc trạng thái/credential/ghi DB. Regression RED 2 fail/1 pass → GREEN 3/3; SQL bootstrap 3/3; **suite cuối 41/41 trong 12 tệp**, typecheck qua. Nếu process bị cưỡng bức dừng, lock còn lại phải được operator kiểm tra trước khi dọn, không tự hết hạn giữa một thao tác thật.

Mật khẩu tạm không ghi Git hoặc log mặc định; chủ máy tự xem trong terminal riêng qua chế độ opt-in. Không tự tạo lớp/đề hoặc giả dữ liệu thật để làm đầy màn hình.

Cập nhật công cụ xem mật khẩu 16/12: đã tái hiện nguyên nhân từ CLI thật — agent mode trả object rows, Terminal thường trả mảng trực tiếp. Parser nay hỗ trợ cả hai, vẫn chặn dữ liệu sai kiểu và phân biệt thiếu tài khoản/đã đổi mật khẩu. Regression RED→GREEN, suite **46/46**, typecheck qua. Kiểm tra trọn lệnh trong mode Terminal thường exit 0, đầu ra mật khẩu được hủy; DB/credential giữ nguyên.

Nghiệm thu tiếp ngày 16/12: chủ dự án xác nhận đăng nhập và đổi mật khẩu online thành công; query chỉ đọc xác nhận must_change_password=false. NT-03/05 hoàn tất. Các ghi chú chờ đổi mật khẩu ở phần lịch sử phía trên được thay bằng kết quả này.
