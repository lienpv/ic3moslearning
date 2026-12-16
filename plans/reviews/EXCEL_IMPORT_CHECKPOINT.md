# Import Excel V1 — 16/12/2026

Phạm vi chủ dự án chọn: lớp, học sinh, danh mục bộ đề; câu hỏi đang ở Google Forms. Không yêu cầu nhập lại câu hỏi/đáp án trong Excel.

**Bổ sung hiện hành:** chủ dự án yêu cầu Import nằm trong từng chức năng Lớp học/Học sinh/Bộ đề, cùng nơi quản lý thêm/sửa/xóa. Đã tách menu/trang danh sách và mẫu riêng; server kiểm tra scope, học sinh dùng lớp đã có mà không ghi thông tin lớp. CRUD vẫn tại GV-01–04, chưa nghiệm thu trong checkpoint này. Mô tả nút nhập tổng ở dưới là mốc triển khai đầu tiên trước điều chỉnh.

## Hành vi

- Góc giáo viên có nút **Nhập dữ liệu từ Excel**, tải mẫu trống, đọc .xlsx tại client, kiểm tra từng sheet/dòng/cột và xem trước trước khi xác nhận.
- Ba sheet dữ liệu LopHoc/HocSinh/BoDe; HuongDan chỉ có chỉ dẫn/ví dụ. Mẫu không chứa danh sách thử để tránh nhập nhầm. Text cho mã và PIN giữ số 0 đầu.
- Mã học sinh ổn định trong lớp; nhập lại giữ PIN/danh tính/nhãn tên. Tên trùng A/B/C theo thứ tự lần đầu. Thay định danh/tên hoặc va chạm tên với dữ liệu cũ bị chặn để đối chiếu, không ghép bằng đoán tên.
- Cập nhật ghi chú lớp/học sinh và metadata đề đã cùng mã; không xóa mục vắng khỏi file. Chỉ lớp của giáo viên được ghi, kể cả gọi trực tiếp API. Tài khoản chưa đổi mật khẩu bị chặn.
- Mỗi transaction tối đa 5 học sinh; receipt theo giáo viên + UUID ràng buộc với HMAC input. Mất phản hồi: gửi lại cùng lô/PIN/receipt, trả lại kết quả đã commit, không tạo trùng hay reset PIN. Không coi toàn workbook là một transaction; UI báo tiến độ các lô đã lưu.
- PIN đề xuất được client tạo bằng crypto và giữ trong bộ nhớ cho retry. Server kiểm tra, băm có pepper; SQL chỉ dùng hash khi tạo mới. Receipt chỉ giữ fingerprint + kết quả ID, không giữ PIN rõ. PIN mới chỉ xuất sau xác nhận commit, không ghi localStorage/log. Cần tải lại file PIN nếu lô sau bổ sung học sinh.
- BoDe nhận link chỉnh sửa Forms; đề mới hoặc đổi Form/khối có ready=false. Nhập lại cùng Form/khối giữ trạng thái readiness. Chưa có màn nhập nội dung Forms: NT-06/08 tiếp tục sau mốc này, chưa thể mở bài chỉ từ link.
- Giới hạn .xlsx 2 MB, 2000 dòng; server giới hạn body thực và kiểm tra lại toàn manifest. Thư viện Excel tải theo nhu cầu, không nằm trong bundle khởi động của học sinh. File PIN xuất ô String, không công thức.

## Bằng chứng kiểm tra

- Parser RED 7 fail → GREEN 7/7: cấu trúc, ID đầu 0, tên trùng, vị trí lỗi, link chỉnh sửa thay vì link phát/rút gọn.
- API/PostgreSQL RED route chưa có → GREEN 4/4: preview không ghi, auth/must-change, quyền chéo, nhập lại/concurrent receipt, PIN bảo toàn, tên giữ khi đổi thứ tự, xung đột danh tính, ready mới/cũ, quyền EXECUTE bị thu hồi.
- Reviewer độc lập phát hiện 2 lỗi Important về giữ PIN trên giao diện: tải file một phần rồi nhập tiếp chưa đánh dấu cần tải lại; refresh tổng quan lỗi làm unmount dialog. Hai regression RED 2/2 fail → GREEN 2/2 sau fix. Không gọi review lại cùng phạm vi.
- Chrome smoke được chuẩn bị tại tools/scripts/verifyExcelImport.mjs nhưng chưa nghiệm thu trên trình duyệt: phần mềm quản lý máy đã chuyển localhost sang ApprovedWebList.htm. Không thay đổi/bỏ qua bộ lọc. Kiểm tra UI tự động jsdom vẫn thực hiện luồng mất phản hồi/partial PIN/refresh lỗi; kiểm tra trực quan Chrome còn chờ máy cho phép.
- Mẫu đã render xem trực quan và đọc lại bằng reader .xlsx: đúng 4 sheet, không dữ liệu học sinh trong các sheet mẫu. Build script giữ file inspect ngoài nội dung triển khai.

## Giới hạn / tiếp theo

- Chưa có dữ liệu xuất thật. NT-08 đang làm; không đóng toàn task vì chưa nhập legacy/Forms, đối chiếu số lượng, Storage và báo cáo dữ liệu thật.
- NT-06 cần bộ xuất từ Apps Script/Google Forms, có câu/đáp án/điểm/required; NT-07 cần ảnh riêng trên Storage. Chỉ liên kết tài liệu, không gửi mật khẩu Google cho hệ thống.
- Lịch học bù vẫn PEND-01, không kích hoạt quy tắc qua Excel.

Nhật ký kiểm tra cuối, trạng thái triển khai và checkpoint Git ghi trong IMPLEMENTATION_LOG.md; số test/build chỉ cập nhật sau khi đọc kết quả thật.

Kiểm tra cuối: **59/59 tests trong 16 tệp**, typecheck, build:pages qua; npm audit --omit=dev báo 0 vulnerabilities. Migration 20261215000110_excel_import.sql và Edge API đã áp dụng thành công trên project Singapore hiện tại; không seed dữ liệu giả lên cloud. Frontend sẽ được cập nhật trong cùng checkpoint triển khai.
