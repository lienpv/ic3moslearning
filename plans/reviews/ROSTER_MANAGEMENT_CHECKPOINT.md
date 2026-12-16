# Quản lý thiết yếu lớp/học sinh — 16/12/2026

Chủ dự án yêu cầu ưu tiên chạy sớm và hoãn chuyển lớp/chuyển trường. PEND-02 giữ đặc tả để sau; API/nút chuyển không được phát hành. Phạm vi hiện tại: CRUD lớp/học sinh, Import theo chức năng, khóa đăng nhập lớp và cấp/in PIN.

## Hành vi đã kiểm tra

- Tạo/sửa/xóa lớp, kiểm tra tên/khối/trùng tên; lớp mới mặc định khóa, có ô mở đăng nhập. Khóa lại lớp thu hồi các phiên học sinh đang có.
- Thêm học sinh bằng dán `Họ tên ; Ghi chú`, xem trước số dòng hợp lệ; giữ dấu `;` sau phần đầu trong ghi chú. Lô tối đa 5 em, tiến độ theo commit và receipt retry; không nhân bản khi mất phản hồi. Mã định danh mới tự sinh, PIN được cấp riêng.
- Tên trùng A/B/C theo thứ tự thêm; em cũ giữ ID/PIN, các lần thêm sau không đổi nhãn đã gắn. Nếu lần đầu chỉ một em, khi có em trùng sau đó chỉ thêm hậu tố A cho em cũ, không thay ID. PIN sheet cập nhật tên theo ID nếu lô sau bổ sung nhãn.
- Sửa tên/ghi chú giữ PIN/ID/lịch sử; xóa có xác nhận. Chặn xóa lớp có bài nộp/buổi điểm danh; chặn xóa học sinh có bài nộp, mark hoặc có mặt suy ra từ buổi trong giai đoạn học. Không lấy `marks` rỗng làm bằng chứng chưa có lịch sử.
- “Đặt lại PIN” gọi đúng endpoint một học sinh, PIN mới khác PIN hiện có, PIN cũ/phiên cũ hết hiệu lực; các em khác không đổi. Không có giao diện hoặc API đọc PIN cũ theo studentId.
- PIN rõ chỉ giữ trong response/RAM; không log/localStorage/Git. PIN thủ công dùng HMAC-SHA256 domain riêng theo actor/request/index/counter để khôi phục đúng response khi retry, sau đó PBKDF2+pepper như login. Receipt chỉ có ID/index/counter/kết quả, không lưu PIN rõ. Đây là replay cùng thao tác, không phải tra lại PIN của học sinh.
- In/tải Excel PIN rõ cho đúng các em vừa thêm/đặt lại. Text giữ số 0 đầu, cảnh báo khi đóng trước lưu; dialog ở ngoài nhánh refresh nên lỗi tải lại danh sách không làm mất PIN. Validation 400 trước lô đầu cho phép sửa lại danh sách, lỗi mạng không mở sửa input đang chờ xác nhận.
- Tìm kiếm/lọc/sắp xếp thực hiện ở client; bảng theo nhóm ghi chú rồi tên gọi. API kiểm tra lại quyền/phạm vi, body có giới hạn và transaction SQL có lock chung với import.

## Migration và phạm vi kế hoạch

00117 bổ sung enrollment_periods/attendance_sessions/attendance_marks với RLS/service-only trước migration 004, phục vụ ngày bắt đầu học và bảo vệ lịch sử. Chưa có UI/API nhập điểm danh hoặc lịch bù; không đóng DD-02. Migration 004 phải tái sử dụng ba bảng. GV-01/GV-02 bỏ phụ thuộc không cần thiết của phần chuyển lớp/nhúng điểm danh theo quyết định ưu tiên hiện hành; các mã task và trạng thái cũ được giữ.

## Bằng chứng

- Shared parse/sort: RED → GREEN 2 tests.
- API/Postgres: RED route/schema chưa có → GREEN 6 tests (thêm/sửa/xóa, cross-owner/must-change, tên trùng, retry, PIN, lịch sử, RLS/EXECUTE, class lock). Chuyển lớp trả 404.
- UI: RED → GREEN 4 tests ban đầu; reviewer không thấy Critical/Important, phát hiện Minor khóa input sau validation 400. Regression RED → GREEN, nay 5 tests. Không lặp review cùng phạm vi.
- Tự kiểm tra thêm lịch sử “có mặt” mặc định: RED xóa 204 → GREEN chặn 409. Bộ cuối **86/86 tests trong 21 tệp**, typecheck và Pages build qua.
- Chrome thực local qua Vite → Edge → PostgreSQL, desktop 1280×900/mobile 390×844; không pageerror/overflow. Tạo/sửa lớp, thêm/sửa/xóa học sinh, giả lập commit xong nhưng mất phản hồi, retry không trùng; PIN mới đúng một em, phiên cũ bị thu hồi, chặn xóa hồ sơ có bài nộp.
- Excel PIN tải thật đọc lại có string 4 số; Chrome xuất PDF PIN 51.685 byte. Reviewer kiểm tra riêng CSS in 130 em ra 6 trang. Screenshot desktop/mobile đã xem; PDF/ảnh/PIN fixture chỉ trong scratch bị Git bỏ qua.
- Local full stack đã phục hồi bằng container có sẵn, localhost hiện không còn bị chuyển sang ApprovedWebList. Không chỉnh/bỏ qua bộ lọc máy. Test cleanup được sửa thứ tự xóa buổi trước lớp; đã dọn đúng một trường fixture còn sót trên local, không tác động cloud.

Triển khai cloud và checkpoint Git ghi trong IMPLEMENTATION_LOG.md sau khi kiểm tra thật. Chưa nghiệm thu tải 130 em, làm/nộp bài, dữ liệu Forms/legacy thật; các việc đó tiếp tục theo ưu tiên chạy sớm.

Đã deploy migration/Edge và Pages `f4afa442` từ checkpoint `dd9970a`. HTTPS địa chỉ ổn định xác nhận health 200/DB true, frontend mới, API lớp/PIN chưa đăng nhập 401, chuyển lớp 404. Đọc cloud chỉ metadata xác nhận RPC riêng và RLS=true; không tạo dữ liệu giả hoặc đăng nhập tài khoản cá nhân. GV-01/GV-02 được đánh hoàn tất trong workbook theo phạm vi ưu tiên hiện hành; công thức phụ thuộc và các dòng kế thừa đã tái tính, tổng 12/63, không chỉ sửa nhãn phụ thuộc ở cột F.
