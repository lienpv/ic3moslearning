# Kiểm tra tích hợp giáo viên — 18/12/2026

Phạm vi GV-05–GV-10 từ snapshot 31 tệp của agent trong checkout D:, tích hợp trên base `67aa7bc`, nhánh `codex/teacher-sync-20261217`. Không ghi đè checkout đang có thay đổi của agent khác. Phần student offline/X-Study-Owner giữ nguyên.

Đã sửa: nhiệm vụ nhiều bộ đề/ngưỡng 0, modal thực, chống tạo/sao chép trùng khi mất phản hồi, số nhiệm vụ không tái sử dụng; kiểm tra quyền/khối/đáp án ở DB; all-class rows giữ classId; report gộp đúng học sinh; xóa có preview/count, hủy lượt đã xóa và xóa report cùng phạm vi. Kết quả/thống kê không để response tháng/lớp cũ ghi đè. PDF dùng giá trị textarea hiện tại, escape tiêu đề, đợi font; toolbar mobile xuống dòng.

Nối giao bài với học sinh: API today/topics/history chỉ ngày máy chủ; start chốt taskNo/ngưỡng; tiến độ đếm bài đạt cùng task/ngày; đủ số lần mới báo hoàn thành, báo một lần, chỉ nhiệm vụ mới nhất như nguồn cũ. Dữ liệu offline vẫn theo owner; ACK mới ghi thành công. Các nhãn nhiệm vụ lấy từ mã Apps Script cũ. Chưa tuyên bố hoàn tất giao diện học sinh: sau rollout sẽ đối chiếu mẫu https://lienpv.github.io/ic3learning/index.html theo yêu cầu, không thêm text/tính năng ngoài mẫu nếu chưa hỏi.

## Bằng chứng local

PostgreSQL 17 thử riêng, loopback65425; guard từ chối cổng khác, khởi tạo chỉ khi public rỗng. Đã chạy toàn bộ12 migrations từ đầu trên container mới `ic3-teacher-sync-fresh-20261218`; không reset DB dùng chung65422 hoặc cloud. Storage.buckets chỉ stub phục vụ schema test, không nghiệm thu tải ảnh.

`npm test`:185/185 trong53 tệp. `npm run typecheck`, `npm run build:pages`:qua. Chrome local thực Pages proxy→Hono→Postgres: giao nhiệm vụ, publish, học sinh đạt700 ở ngưỡng700, báo hoàn thành, kết quả/dashboard; thống kê3tiết, ghi chú literalHTML, PDF60032bytes, xóa count1→0 và retry409. Offline/reload/owner-cookie switch/worker waiting/410/new attempt/queue frozen đều qua,0pageerror; không dữ liệu cloud. Lượt Chrome trên DB mới sau chỉnh toolbar và review cuối còn chờ, sẽ cập nhật trước triển khai.

RED→GREEN được ghi cho validation11, integration5, grid readiness, copy scope/class identity/concurrency9, stale UI responses4, assignment UI2, legacy rejoin period, today/report client11, task UI và all-class delete. Không dựa trên nhãn hoàn tất của agent để nghiệm thu.

## Quyết định phạm vi

- Hoàn thiện giao bài→học sinh trước rollout để tránh màn giao bài không tạo nhiệm vụ thực. Người dùng yêu cầu tự chuyển task và tiếp tục; câu hỏi ưu tiên là lựa chọn tùy ý, không thêm cổng phê duyệt mới.
- Bài ngày nào chỉ tính nhiệm vụ ngày đó, server quyết định ngày/hạn; lượt cũ giữ snapshot/ngưỡng cũ, không chuyển kết quả sang nhiệm vụ mới. Xóa kết quả hủy attempt để retry không hồi sinh bài đã xóa.
- 34Forms, nhập kết quả cũ/ngưỡng lịch sử chưa chắc, ảnh NT-07 và quy tắc lịch bù tiếp tục để sau. Thống kê chỉ đọc fact có sẵn, không triển khai thêm rules bù.
- HS-07/08 và GV-09/10 chưa đủ toàn bộ tiêu chí/phụ thuộc nên giữ Đang làm. Các task giao bài/kết quả đủ phần độc lập sẽ nghiệm thu theo tiêu chí đã điều chỉnh rõ trong tracker; không nhận đã thử130 em.

Chưa triển khai server tại checkpoint này. Cần review cuối, xử lý phát hiện, rồi migration/API/Pages và kiểm tra HTTPS; không tạo fixture hoặc mở lớp/bộ đề thật tự động.
