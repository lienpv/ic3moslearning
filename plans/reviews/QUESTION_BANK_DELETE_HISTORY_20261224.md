# Xóa Bộ đề riêng — thông báo bảo vệ lịch sử, 24/12/2026

Nguyên nhân: `teacher_topic_delete` dùng chung mã CONFLICT cho phiên bản cũ và trường hợp đã có submission/attempt/topic_version; API đổi CONFLICT thành thông báo chung “Yêu cầu chưa hợp lệ. Hãy tải lại và thử lại.” Vì vậy người dùng không biết rằng việc xóa đang bị chặn để giữ lịch sử.

Kiểm tra chỉ đọc production: bộ đề riêng Test 1 của lienpv có 18 câu, 5 lượt làm, 2 bài nộp, 1 snapshot và 3 nhiệm vụ tham chiếu. Các số lượng và content_version=2 giữ nguyên sau bản sửa. Không thử xóa bộ đề thật.

Bản sửa `62a0e57`:

- Migration 00720 đổi riêng lỗi bảo vệ lịch sử thành BANK_TEST_HAS_HISTORY; giữ nguyên kiểm tra quyền, phiên bản và điều kiện chặn xóa.
- DB adapter chuyển tiếp đúng mã lỗi an toàn; API mới và API xóa kiểu cũ cùng trả 409 với thông báo “Bộ đề đã có lượt làm hoặc bài nộp nên không thể xóa, để giữ lịch sử học sinh.”
- Đề chưa có lịch sử vẫn xóa được; không gỡ bảo vệ dữ liệu, không thêm quyền xóa lịch sử hay thay giao diện.

Kiểm chứng:

- Trước sửa: 4 regression thất bại đúng lỗi thông báo/adapter; 2 test xóa đề chưa dùng và quyền/phiên bản đã đạt.
- Sau sửa: typecheck và full suite **403/403 tests, 90/90 files** đạt.
- Chrome production trên trường/lớp/tài khoản thử riêng: hộp thoại xóa đề có bài nộp hiển thị đúng lý do, điểm 900/câu hỏi/đề giữ nguyên; đề chưa có lịch sử xóa được và biến mất khỏi danh sách. Không native dialog hay lỗi JavaScript. Fixture đã dọn.
- Migration 00720 và API đã triển khai lên Supabase hiện tại. Không cần deploy lại Pages vì mã giao diện không đổi; Pages tiếp tục 47a45090. Dry-run hết migration chờ; health ok/db=true.

Bộ đề có lịch sử tiếp tục không được xóa theo quy tắc đã chốt. Tải lại trang không thay đổi điều kiện bảo vệ này.
