# Import Excel — bổ sung ngày 16/12/2026

Mục tiêu: giáo viên dùng file .xlsx để đưa dữ liệu vào hệ thống, có mẫu, kiểm tra và xem trước trước khi ghi. Chủ dự án chọn lớp/học sinh và bộ đề, đồng thời xác nhận câu hỏi đang ở Google Forms. Theo bổ sung mới nhất, **Import đặt trong từng chức năng quản lý**, cùng nơi với các thao tác thêm/sửa/xóa, không dùng một màn nhập tổng hợp làm luồng chính. BoDe chỉ nhập danh mục + link chỉnh sửa Forms. Cập nhật: câu hỏi/đáp án/điểm/required có luồng [Nhập từ Forms trực tiếp](FORMS_IMPORT.md) ngay từng Topic, theo phương án Google chủ dự án đã chọn. Bộ xuất Apps Script vẫn giữ cho đối chiếu lịch sử; không yêu cầu gõ lại câu trong Excel.

## Vị trí chức năng

| Màn hình | Thao tác quản lý theo kế hoạch | Import và file mẫu |
|---|---|---|
| Lớp học | Danh sách, thêm, sửa, xóa lớp theo GV-01/02 | Import lớp học → IC3_LopHoc.xlsx, chỉ sheet LopHoc |
| Học sinh | Chọn lớp, danh sách, thêm, sửa, xóa, PIN theo GV-01/02 | Import học sinh → IC3_HocSinh.xlsx, chỉ sheet HocSinh; dùng lớp đã có |
| Bộ đề | Danh sách, thêm, sửa, xóa, soạn câu theo GV-03/04; kho chung chỉ đọc/sao chép | Import bộ đề → IC3_BoDe.xlsx, chỉ sheet BoDe; câu/đáp án từ Forms |

Các chức năng có import về sau theo cùng quy tắc vị trí này. API/parser có thể dùng chung nhưng bắt buộc kiểm tra scope trên server, không chỉ ẩn sheet ở client. File có dữ liệu thuộc chức năng khác bị báo lỗi, không tự ghi hoặc bỏ qua. Mẫu tổng cũ giữ tương thích với phiên nhập đã mở, không còn là nút chính ở Tổng quan. Cập nhật sau mốc này: CRUD lớp/học sinh và cấp/in PIN đã xong tại [checkpoint quản lý](reviews/ROSTER_MANAGEMENT_CHECKPOINT.md); chuyển lớp/trường PEND-02 theo quyết định mới, CRUD bộ đề còn ở GV-03/04.

Hiện đã có danh sách/tìm kiếm/lọc, Import theo chức năng và CRUD lớp/học sinh/cấp-in PIN tại GV-01/02. CRUD bộ đề tiếp tục tại GV-03/04; chuyển lớp/trường PEND-02. Không hiển thị nút giả cho phần chưa làm.

## Cấu trúc V1

| Sheet | Cột |
|---|---|
| LopHoc | Mã lớp, Khối, Ghi chú |
| HocSinh | Mã lớp, Mã học sinh, Họ và tên, Ghi chú |
| BoDe | Mã đề, Khối, Chủ đề, Tên bộ đề, Link chỉnh sửa Google Forms |

Mã học sinh ổn định trong cùng lớp, có thể dùng mã đang có/STT và phải giữ nguyên khi nhập lại. Cột mã định dạng Text để giữ số 0 đầu. Tên trùng được gắn A/B/C theo thứ tự nguồn lần đầu; danh tính đã có không đổi nhãn do sắp xếp file. Dữ liệu làm thay đổi định danh/tên đã có được báo xung đột, không tự hợp nhất theo tên.

Chỉ nhận link chỉnh sửa docs.google.com/forms/d/.../edit; link rút gọn forms.gle và link phát /d/e/.../viewform không cung cấp đúng ID tài liệu cho bộ xuất. Danh mục Form mới có trạng thái chưa sẵn sàng cho đến khi nhận câu/đáp án từ JSON xuất và qua readiness. V1 chưa nhập bài nộp/điểm cũ từ Excel.

## Luồng thao tác

1. Mở chức năng cần nhập, tải file mẫu riêng có hướng dẫn/cột bắt buộc/ví dụ. Ví dụ chỉ ở HuongDan; sheet dữ liệu để trống để tránh nhập nhầm. Khi nhập học sinh, lớp phải được tạo/nhập ở Lớp học trước.
2. Chọn file .xlsx. Client đọc và kiểm tra định dạng, dòng trống, trường bắt buộc, mã tham chiếu, dữ liệu trùng và kiểu ngày/số. Hiển thị lỗi theo sheet + số dòng + cột, cho sửa file rồi chọn lại.
3. Xem trước các mục sẽ thêm, giữ nguyên, cập nhật hoặc không thể ghép. Không ghi DB khi vừa chọn file. Chỉ mở nút xác nhận khi không còn lỗi chặn.
4. Xác nhận nhập. Client gửi các lô nhỏ có khóa idempotency, hiển thị tiến độ theo dữ liệu đã commit, giữ dữ liệu chưa gửi khi mạng lỗi và cho thử lại.
5. Hiển thị kết quả/cảnh báo và tải báo cáo. PIN rõ chỉ xuất cho học sinh vừa được cấp mới; học sinh đã có giữ PIN hiện tại.

## Phân chia client/server

- Client đọc workbook, kiểm tra cấu trúc và tính bản xem trước; thư viện Excel được tải theo nhu cầu trên màn giáo viên để không tăng bundle khởi động của học sinh.
- API kiểm tra lại toàn bộ dữ liệu, phiên/role/mustChangePassword, phạm vi trường/lớp/đề; không tin số liệu, quyền hoặc điểm client gửi. Các transaction nằm trong PostgreSQL RPC.
- Lô tạo học sinh tối đa 5 em vì băm PIN phải thực hiện ở Edge với pepper; không gửi một yêu cầu băm hàng trăm em. Client tạo trước PIN đề xuất bằng crypto an toàn, giữ trong phiên nhập để retry khi mất phản hồi. Server kiểm tra/hash và chỉ cấp cho bản ghi mới; SQL không thay PIN bản ghi đã có. PIN chỉ hiện/xuất sau khi server xác nhận commit, không log hoặc đưa vào localStorage.
- Chống nhập trùng bằng định danh ổn định và kiểm tra trạng thái DB. Dữ liệu xung đột không tự ghi đè; nhập lại không đặt lại PIN hoặc làm mất lịch sử.
- File gốc và thông tin riêng không vào Git/telemetry. Không dùng công thức/macro trong file làm mã thực thi. Ô bắt đầu bằng ký tự công thức được xử lý như dữ liệu khi xuất báo cáo/PIN.

## Quy tắc nghiệp vụ cần bảo toàn

- Lớp và học sinh thuộc giáo viên đang nhập. Tên chuẩn hóa Unicode/khoảng trắng; tên trùng có hậu tố A/B/C theo thứ tự nguồn đã chốt, không tự đổi định danh khi sắp xếp bảng xem trước.
- Câu hỏi giữ cờ Bắt buộc, đáp án và điểm từng dòng bảng. Thiếu đáp án/ảnh/vùng đúng không được hợp thức hóa bằng bỏ câu để phát đề.
- Bài nộp/điểm cũ, nếu thuộc phạm vi nhập sau này, giữ ngày/điểm/ngưỡng/kết quả nguồn; không áp thang điểm hiện tại hoặc cộng vào nhiệm vụ mới. Trường hợp danh tính mơ hồ giữ riêng để đối chiếu.
- Lịch học bù vẫn PEND-01; không kích hoạt rule chưa được chủ dự án chốt qua file Excel.

## Nghiệm thu

File mẫu nhập được; lỗi chỉ đúng sheet/dòng/cột; chọn file chưa ghi dữ liệu; quyền chéo bị chặn dù gọi API trực tiếp; nhập lại không tăng số bản ghi/đổi PIN; gửi lại lô đã commit không nhân bản; lỗi/mất mạng có báo cáo rõ; file có macro/công thức không thực thi; không lộ dữ liệu riêng sang tài khoản khác.

## Trạng thái triển khai

Đã có giao diện + API/RPC, [mẫu lớp](../apps/web/public/templates/IC3_LopHoc.xlsx), [mẫu học sinh](../apps/web/public/templates/IC3_HocSinh.xlsx), [mẫu bộ đề](../apps/web/public/templates/IC3_BoDe.xlsx). Xem [bằng chứng và giới hạn](reviews/EXCEL_IMPORT_CHECKPOINT.md). Nhập danh mục BoDe chưa lấy nội dung từ Forms; [bộ xuất nguồn Forms](../legacy/GOOGLE_FORMS_EXPORT.md) đã chuẩn bị, cần chủ dự án chạy trong Google. NT-06/08 còn tiếp tục, không coi link là bộ câu hỏi đã phát được.
