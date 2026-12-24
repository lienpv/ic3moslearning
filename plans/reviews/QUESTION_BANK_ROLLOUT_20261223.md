# Ngân hàng đề — hoàn tất NH-01..06, triển khai 24/12/2026

Đã triển khai lên https://ic3moslearning.pages.dev. Mã chạy `f4634bd7c31abea334c0e6e01681143131b5efeb`, Cloudflare Pages `47a45090`; API Supabase `rugtzfigswpodskbqflr`, Singapore. Ba migration `00690 → 00700 → 00710` đã áp; dry-run sau triển khai không còn migration chờ.

## Chức năng đã đưa online

- Quản lý Chương trình/Môn học → Chủ đề → Bộ đề → Câu hỏi, theo khối, có CRUD và Import Excel ở từng chức năng. Giữ trình soạn MC/CB/Grid, ảnh, Bắt buộc và kết nối Forms hiện có.
- Admin thiết lập Riêng/Trong trường/Toàn hệ thống, chọn trường nhận và chia sẻ một/nhiều mục. Mặc định khi chia sẻ là Toàn hệ thống; con kế thừa phạm vi/trường của cha chung. Giáo viên chỉ sửa kho riêng và sao chép kho được phép đọc.
- Sao chép chọn chủ đề riêng cùng khối, tạo mã đề/câu mới, giữ ảnh và nội dung độc lập với nguồn. Retry cùng mã yêu cầu không nhân đôi. Bộ đề chung phải sao chép riêng trước khi giao nhiệm vụ; API và RPC cùng kiểm tra.
- Ô Môn học của học sinh dùng chương trình thực đã được giao, giữ metadata qua bộ nhớ ngoại tuyến. Không thêm bước hoặc thay bố cục học sinh.
- Đã tạo `admin` riêng, bắt đổi mật khẩu lần đầu. `lienpv` vẫn là teacher; không thay mật khẩu/quyền của tài khoản hiện hữu.

## Bằng chứng kiểm chứng

- Full suite: **397/397 tests, 88/88 files**, DB thử cô lập `127.0.0.1:65425`; typecheck và build Pages đạt.
- Review NH-01..03 và review bổ sung NH-04/05 độc lập: không Critical. Các Important đều có regression RED→GREEN: copy endpoint, đổi chủ đề để vượt quyền, giao/đọc đề khác phạm vi, dashboard/overview và nhãn đề trong lịch sử giáo viên. Full suite xanh sau lượt sửa.
- Chrome bản build và tài nguyên production: teacher/admin × desktop 1440/mobile 390, đủ chiều rộng, menu responsive, import/download Excel thật, chia sẻ chọn trường, sao chép và lọc client đạt.
- Smoke API/DB/Storage thật trên hai trường và tài khoản tổng hợp riêng: ngoài trường không thấy nguồn school; người nhận thấy và sao chép; giao thẳng nguồn bị 403; giao bản sao thành công; thu hồi nguồn không ảnh hưởng bản sao. Ảnh tải lên Storage, đọc URL ký và so byte khớp.
- Chrome production học sinh chọn chương trình thực, mở bản sao sau thu hồi nguồn, giải mã ảnh, làm/nộp đạt **1000**, xem lại bài. Không native dialog hoặc lỗi JavaScript. Ảnh và toàn bộ fixture đã dọn.
- Đối chiếu trước/sau: giữ nguyên **36 mã đề, 18 mã câu hỏi, 2 bài nộp cùng điểm và các nhiệm vụ cũ**; không có nhiệm vụ tham chiếu đề chung trước rollout. `lienpv` giữ nguyên role và trạng thái mật khẩu.
- Admin đăng nhập thật đạt 200; cookie HttpOnly/Secure; `/auth/me` trả admin/mustChangePassword=true; truy cập ngân hàng trước đổi mật khẩu bị 403. Phiên smoke đã logout. Health thật: `ok=true, db=true`.

## Cách lấy mật khẩu admin lần đầu

Chủ dự án chạy tại terminal riêng trên máy này:

```powershell
npm --prefix "C:\Users\HI\.codex\worktrees\student-ui-20261218\ic3moslearning" run bootstrap:admin -- --username admin --show-temporary-password
```

Mật khẩu tạm nằm trong Windows Credential Manager, không có trong Git/log/trao đổi. Đăng nhập `admin` rồi đổi mật khẩu; lệnh không đặt lại tài khoản đã đổi mật khẩu. Máy khác không tự có credential này.

## Quyết định thực hiện và giới hạn

Các quyết định được ghi theo thứ tự trong ledger thực thi:

1. Giữ chủ sở hữu độc lập với phạm vi, cha chung quyết định phạm vi hiệu lực; đổi phạm vi cha xóa override con. Điều này bảo đảm cả cây cùng trường nhận. Nếu cần chia sẻ chọn lọc con sau này phải thay quy tắc sản phẩm.
2. Đường ghi cũ dùng trigger gắn vào chương trình mặc định duy nhất theo owner/khối; API mới dùng ID chủ đề. Giữ mã cũ và tương thích import; tham chiếu cũ mơ hồ phải bị từ chối, không đoán.
3. Khối/kind/owner là trường tương thích được chiếu từ cây cha. Fixture chuyển khối/công khai phải chuyển đúng cha; operator cũ không được ép metadata mâu thuẫn.
4. Import Ngân hàng đề dùng API theo chức năng và ID cha; giữ nguyên import lớp/học sinh/PIN cũ. File BoDe cũ qua bộ ánh xạ vào cha được chọn.
5. Lịch sử có snapshot giữ nhãn snapshot; lịch sử cũ không có snapshot vẫn giữ điểm và hiện mã đề khi mất quyền đọc nguồn. Đánh đổi: nhãn cũ kém mô tả hơn.
6. Thêm migration 00710, không viết lại 00700 đã commit; giao bài dùng cùng khóa cây với ghi ngân hàng. Cần triển khai đủ ba migration theo thứ tự.
7. Đề riêng đã được giao vẫn dùng được nếu admin công khai chính đề thuộc giáo viên đó; chỉ thao tác giao/sao chép nhiệm vụ mới bắt buộc private. Giữ mã nhiệm vụ và buổi học đang hoạt động; công khai không tự thu hồi nhiệm vụ đã giao của chủ sở hữu.
8. Reviewer để kiểm tra triển khai/Storage/bootstrap thật cho người triển khai. Đã thực hiện smoke thật trước bàn giao; cấu hình production không chỉ được suy từ test mock.
9. Review bổ sung dựa trên review trước cho NH-01..03 không đổi. Hai lượt phủ đủ phạm vi; hồi quy và full suite kiểm tra các lỗi đã sửa, không có lượt review lại trùng lặp.
10. Workbook được soạn/render bốn ô bằng artifact-tool. Chỉ đóng gói bốn giá trị đã soạn vào archive gốc để giữ nguyên byte các phần không liên quan, công thức/định dạng/đối tượng native. Không đổi trạng thái tổng hoặc giả lập nghiệm thu NT-07.

Hai Minor còn lại: đường create/copy/update kiểu cũ vẫn có thể tạo đề trùng tên trong cùng chủ đề (ID độc lập; API ngân hàng mới đã chặn); một số module còn định dạng một dòng, khó bảo trì. Không ảnh hưởng các kiểm chứng đã nêu.

34 Forms còn lại chưa được nhập theo quyết định trước. GV-03/GV-04 tổng giữ Đang làm vì NT-07/chờ nghiệm thu dữ liệu thật; **sáu task NH đã hoàn tất online**, không tăng mẫu số 63 task. Ghi chú JSON/workbook đã cập nhật; các tính năng khác ngoài đợt này không tự được đánh dấu hoàn tất.
