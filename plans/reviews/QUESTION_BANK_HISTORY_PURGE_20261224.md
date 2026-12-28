# Xóa lịch sử bộ đề — bản triển khai 24/12/2026

Quyền do chủ dự án chốt: giáo viên với đề riêng và dữ liệu các lớp mình quản lý; admin quản trị toàn bộ. Thao tác nằm ở Ngân hàng đề → Bộ đề → Xóa lịch sử.

Luồng: mở thống kê, xem số lượt làm/đang làm/bài nộp/nháp/bản lưu/báo hoàn thành/học sinh/lớp, tick xác nhận xóa vĩnh viễn rồi xóa. Sau đó bộ đề tạm dừng; đề/câu hỏi/nhiệm vụ và điểm của đề khác được giữ. Các báo hoàn thành phụ thuộc được đặt lại. Muốn xóa cả bộ đề, dùng nút Xóa bình thường sau bước này; muốn dùng lại, mở luyện tập lại.

DB/API: migration 00730 kiểm tra quyền trước preview và kiểm tra lại sau khóa; từ chối giáo viên nếu có lịch sử/nhiệm vụ thuộc lớp khác. Xóa theo đúng ID, transaction giữ nguyên dữ liệu khác. Fingerprint đòi xem lại nếu dữ liệu đổi; receipt trả lại kết quả đã xác nhận khi mất phản hồi và không xóa dữ liệu mới phát sinh. Khóa chung theo mã đề ở start/draft/submit chặn request đang chờ ghi lại lịch sử trong khi purge. Tất cả helper/RPC chỉ cấp service_role.

Review độc lập phát hiện một Important: học sinh offline có bài chờ gửi tới lượt đã bị xóa nhận 404 nhưng không có cách bắt đầu lại. Đã có ba regression RED→GREEN: trạng thái removed kết thúc retry, giữ bản lưu cũ và dùng nút Bắt đầu lượt mới hiện có. Bản lưu trên thiết bị không bị xóa từ xa; kết quả và tiến độ trên server đã bị xóa đúng phạm vi. Khi giáo viên mở lại, lượt mới trống đáp án; dữ liệu cũ chỉ để đối chiếu.

Kiểm thử Chrome lần đầu phát hiện có thể bấm Xóa bộ đề trước khi danh mục nhận phiên bản mới sau purge. Đã thêm regression RED→GREEN và tạm khóa các thao tác dùng phiên bản trong lúc tải lại danh mục, tránh lỗi CONFLICT khi đi tiếp ngay.

Các giới hạn đã rà soát: chưa benchmark dữ liệu production lớn; không cam kết xóa cache trên thiết bị đang offline. Giáo viên chủ động mở lại cho phép lượt mới trống; payload nháp/bài nộp của ID đã xóa không được nhận lại. Reviewer không chạy browser/production; phần này được kiểm chứng bằng fixture riêng bên dưới.

## Bằng chứng hoàn tất

- Mã ứng dụng `44030a9`; Pages `45f6a8e1`, Supabase Singapore `rugtzfigswpodskbqflr`. Migration 00730/API/Pages đã online; dry-run không còn migration chờ; health `ok=true, db=true`.
- Typecheck/build Pages đạt; full suite **423/423 tests, 92/92 files** sau các sửa lỗi. Các regression quyền, stale preview, retry và offline đã chạy trên DB thử cô lập 65425.
- Chrome teacher/admin × desktop/mobile: dialog trong viewport, chưa tick không ghi; có thông báo hoàn tất.
- Chrome/API/DB production trên fixture riêng: preview đúng số liệu; thay đổi nháp bắt xem lại; mất phản hồi sau commit rồi retry cùng requestId chỉ xóa một lần; giữ câu hỏi/nhiệm vụ và điểm 800 của đề khác; bài offline cũ nhận trạng thái đã xóa, mở lại bắt đầu lượt mới trống đáp án; sau purge xóa bộ đề bình thường. Không lỗi JavaScript/native dialog. Fixture đã dọn.
- Kiểm tra thật có hai receipt của `lienpv` lúc **09:24:02 và 09:24:06 (24/12, giờ Việt Nam)**: xác nhận xóa lịch sử của Test 1 (5 lượt, 3 nháp, 2 bài nộp, 1 snapshot, 1 báo hoàn thành), rồi xóa bộ đề. Vì vậy inventory hiện còn 35 đề metadata; sự thay đổi này khớp thao tác đã xác nhận của người dùng, không phải fixture. Dữ liệu ngoài phạm vi đối chiếu giữ nguyên. Không phục hồi lại dữ liệu người dùng đã chủ động xóa.
- Đã khôi phục bốn ô ghi chú bằng chứng GV-03/GV-04 trong workbook bằng artifact-tool, kiểm tra giá trị sau export, render trực quan và giữ nguyên mọi phần archive không liên quan. Giữ trạng thái tổng theo phụ thuộc/nghiệm thu.

## Sử dụng

1. Tải lại trang giáo viên, vào **Ngân hàng đề → Bộ đề**.
2. Bấm **Xóa lịch sử** ở đề cần xử lý, xem số liệu và tick xác nhận.
3. Sau khi xóa xong, dùng **Xóa** để xóa bộ đề, hoặc **Mở luyện tập** nếu muốn tiếp tục sử dụng.

Thao tác xóa lịch sử không thể hoàn tác qua giao diện. Giáo viên không được xử lý đề chung hoặc dữ liệu/nhiệm vụ của lớp ngoài quyền quản lý; admin được quản trị toàn bộ theo xác nhận của chủ dự án.
