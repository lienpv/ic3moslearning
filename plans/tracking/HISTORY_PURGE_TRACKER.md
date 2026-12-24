# Xóa lịch sử theo bộ đề — theo dõi 24/12/2026

Quyền đã chốt: giáo viên chỉ với đề riêng và dữ liệu lớp mình; admin được quản trị toàn bộ. Chưa được phép xóa dữ liệu thật tự động; người dùng xác nhận trong ứng dụng. Test online chỉ dùng fixture riêng.

| Mã | Công việc | Trạng thái |
|---|---|---|
| LS-01 | Preview đúng phạm vi; giao dịch xóa lịch sử, chống retry/xung đột | Hoàn tất cục bộ |
| LS-02 | API và dialog tại Bộ đề, xem số liệu rồi xác nhận | Hoàn tất cục bộ |
| LS-03 | Review, test, Chrome, đồng bộ online và dọn fixture | Đang làm |

Quy tắc triển khai: giữ nguyên bộ đề/câu hỏi/bản sao/nhiệm vụ; xóa lượt làm, nháp, bài nộp và snapshot của đúng mã đề. Các báo hoàn thành phụ thuộc bị đặt lại. Bộ đề tạm dừng sau thao tác để lượt mở cũ không ghi trở lại; dialog nêu rõ trước xác nhận. Người dùng có thể mở lại bộ đề hoặc dùng nút Xóa bộ đề sau đó. Thay đổi dữ liệu trong lúc xem preview bắt buộc xem lại; retry mất phản hồi không được xóa thêm dữ liệu phát sinh mới.

Kiểm thử cục bộ: 422/422 tests, typecheck và build Pages đạt. Review độc lập đã sửa lỗi phục hồi lượt offline đã xóa bằng trạng thái kết thúc và nút Bắt đầu lượt mới hiện có; bản lưu cũ được giữ để đối chiếu. Chưa áp migration 00730 lên online.
