# Kiểm thử Chrome cho luồng giao bài và làm bài

Trên bản tích hợp cục bộ, giáo viên dùng màn Giao bài để giao nhiệm vụ một lần, điểm yêu cầu 700. Học sinh làm bài, nộp, xem đáp án và báo giáo viên đã hoàn thành. Kiểm thử dùng Chrome, giao diện web đã build, Pages proxy, API Hono và PostgreSQL thử nghiệm tại cổng 65425.

| Tình huống | Kết quả quan sát |
|---|---|
| Nộp bài có ba dạng câu, hủy lần xác nhận đầu | Hủy không ghi bài. Khi gửi và mô phỏng mất phản hồi, DB chỉ có một bài nộp, điểm 700/1000. |
| Kết quả và nhiệm vụ | Học sinh mở được Xem lại bài làm và báo giáo viên. Màn kết quả của giáo viên nhận được bài. |
| Mất mạng, đổi học sinh và hết hạn | Nháp mở lại được sau khi tải lại. Hàng đợi không gửi bài sang tài khoản khác. Bài quá hạn bị từ chối, lượt mới có đáp án trống. |
| Đề có ảnh | Giáo viên tạo đề, tải ảnh, mở luyện tập và giao qua màn Giao bài. Học sinh thấy ảnh trong đề, khi tải lại ngoại tuyến và trong bài xem lại đạt 1000/1000. |

Ảnh dùng gateway Storage giả lập cục bộ và metadata lưu trong PostgreSQL. Đã kiểm tra riêng bucket private Supabase Storage online bằng PNG tổng hợp, gồm upload, URL ký, đối chiếu byte, Chrome giải mã và xóa đối tượng thử đã xác nhận. Toàn luồng tạo đề, giao và làm bài có ảnh đã đạt kiểm thử Chrome trên production ngày 22/12/2026, gồm tải lại ngoại tuyến, nộp và xem lại 1000/1000. [Hồ sơ triển khai](ONLINE_TEACHER_ROLLOUT.md). Typecheck đạt. Các lần chạy chỉ sử dụng dữ liệu tổng hợp.

Kết quả máy và ảnh chụp được lưu trong `.superpowers/sdd/teacher-abc-integration/assignment-chrome` và `.superpowers/sdd/teacher-abc-integration/assignment-media` của worktree tích hợp.
