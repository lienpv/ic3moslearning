# Review sơ bộ của phiên chính — tích hợp UI học sinh

Đây là review từ mã hiện có, trước bàn giao A/B/C. Không phải kết quả kiểm thử tổng hay nghiệm thu hoàn tất. Phiên chính chưa sửa các tệp đang giao agent, tránh xung đột. Các ca dưới đây cần tái hiện và sửa gộp trong đợt của B; C chạy tổng sau khi nguồn ổn định.

## Những ca quan trọng cần agent B xử lý

### B-R1: phản hồi today cũ ghi đè tiến độ mới

Nguồn: `apps/web/src/lib/studyClient.ts`, `loadToday` dòng25–29 ở snapshot đọc. Hàm chưa có generation/in-flight guard; mỗi GET thành công đều ghi `state.today` và `state.topics`.

Tình huống: GET#1 bắt đầu khi done=0, bị chậm; bài nộp được ACK, GET#2 trả done=1; sau đó GET#1 trả done=0. State/UI và bản lưu có thể lùi về0 và khóa nút báo hoàn thành. Tương tự, response trước khi report có thể xóa reported=true sau khi server đã nhận.

Kiểm tra bằng hai promise có kiểm soát thứ tự. Kết quả mong đợi: phản hồi cũ không được ghi đè snapshot mới; không phát sinh polling hoặc request trên mỗi lần chọn đáp án. Chú ý thứ tự persist/emit và cả hai lời gọi thành công/thất bại; không làm mất cache offline owner hiện tại. Đây là phát hiện tĩnh, cần targeted regression xác nhận trước khi sửa.

### B-R2: ACK báo hoàn thành ngày cũ tác động nhiệm vụ ngày mới

Nguồn: `StudyClient.reportTask`, nhánh thành công. Đã đóng băng `expectedDay` khi POST, nhưng sau await lại tìm task chỉ bằng sốno trong `state.today` hiện tại rồi đặt reported=true.

Tình huống: POST ngàyD/task1 được server nhận trước00:00 nhưng response đến chậm. Trong lúc chờ, GET today đã đổi sangD+1/task1. ACK củaD có thể đánh dấu reported choD+1, nhất là lần refresh tiếp theo bị mất mạng. Server vẫn bảo vệ ngày; đây là lỗi hiển thị/cache, không phải bằng chứng server nhận bài sai ngày.

Test: giữ promise POST; tải snapshot ngàyD+1 với cùngno; giải phóngACK ngàyD; cho refresh sau đó lỗi mạng. Mong đợi task ngàyD+1 không bị đặt reported và không bị persist sai. Gắn xác nhận đúng day/task đã gửi, giữ nguyên expectedDay phía server. Nhánh reconcile lỗi0/409 hiện đã kiểm tra ngày, cần giữ.

### B-R3: lỗi tải cũ không được xóa sau refresh tự động thành công

Nguồn: `StudyArea` effect `[client,confirmed]` chỉ catch/setLoadError, không clear khi thành công. Tình huống source lỗi ban đầu (ví dụ503 khi đang phục hồi một lượt), sau ACK lần tải mới thành công nhưng thông báo cũ vẫn hiện ở selector/history. Test lỗi→ACK→GET thành công, không bấm nút reload bằng tay; thông báo cũ phải hết. Không clear lỗi của một request mới hơn bằng response cũ.

### B-R4: lỗi báo hoàn thành ở bên trong dialog không có nội dung lỗi

`StudyArea.report` catch vào loadError, trong khi `HistoryDrawer` chỉ nhận booleanerror và hiển thị nútThửlại; thông báo chi tiết nằm ở selector phía sau dialog modal. Người học bấm báo trong menu có thể không biết thất bại vì lý do gì. Kiểm tra báo lỗi mạng/401/409 và xác nhận báo thành công sau đó; hiển thị phản hồi tại dialog đang dùng với nội dung lỗi đã có, không tự thêm hướng dẫn dài hoặc tính năng mới. Đừng để báo nhầm thành công hoặc làm mất payload.

## Hợp đồng dữ liệu và nhận xét cho agent C

- So sánh cấu trúc00350 với body student_today ở00340 bằng Node đọc tệp: body giữ nguyên sau khi bỏ hai cặp metadata className/grade; đã xác nhận true. Có explicit revoke public/anon/authenticated và grant service_role. Chưa thay thế việc chạy test quyền trênDB.
- `student_actor` xác thực sessionstudent, lớp không khóa và học sinh đang hoạt động; grade/classId lấy từ server.00350 lấy tên lớp theo classId đó, không nhận classId do client gửi. C cần test A/B khác lớp, wrong-owner header, session hết hạn/revoked/khóa lớp và privateRPCACL.
- APIv9 `/student/today` trả thẳng JSONRPC; nếu API source không thay đổi, metadata00350 không cần deploy lại Edge API. Rollout dự kiến chỉmigration00350 rồiPages mới; xác minh phiên bản thật trước làm, giữAPIv9 nếu không có lý do cập nhật.
- Client cũ bỏ qua metadata bổ sung; cache cũ thiếu className/grade phải vẫn hiển thị/khôi phục được. Không bắt nhập lại PIN/chuyển owner vì trường hiển thị mới.
- student_start đang trả spread publicAttempt nên taskNo/threshold có thể đi qua; cần Chrome xác nhận tiến độ header dùng đúng lượt và giữ ngưỡng cũ khi giáo viên sửa nhiệm vụ, theo ruling đã ghi tại teacher checkpoint.

## Cổng nghiệm thu trước rollout

1. Userchốt: số máy optional ở selector; PINgiữ; không tự đổi nội dung/tính năng ngoài mẫu.
2. A/B báo đã dừng chỉnh nguồn, ghi tệp sở hữu/snapshot. C không chạy tổng khi nguồn còn bị sửa. Có thể kiểm tra targeted trong giai đoạn sửa, gom regression liên quan.
3. Fullsuite+typecheck+build+Chrome desktop/mobile/offline phải qua trên65425 riêng; không reset65422/cloud, không testnộp trên học sinh thật. Mọi failure đều có ghi nhận, không dùng log pass của commit cũ làm bằng chứng phiên bản mới.
4. Kiểm tra cache workerwaiting, đúngownercookie quaPages, required/optional/score0, Grid index, lost-response một submission, reportday, staleGET, freshblank và frozenviewer.
5. Review cuối dựa diff và log/screenshot; đánh trạng thái tracker theo acceptance, không chỉ vì cóUI. Xem lại bản lưu local chưa đủ để nhận đã xong review đúng/sai từng câu/crossdevice; không tự bổ sung APIchấm/AI/thi.
6. Rollout từ nguồn sạch/commit khớpbuild; dry-run chỉ00350 nếu chưa cómigration khác đượcduyệt. Không replayseed/mởlớp/bộđề. Sau deploy kiểmtrahealth,401/403, hashJS/CSS/worker và trạng tháiRLS/RPC. Không coi130ngườiđồngthời đã được kiểm thử.

## Quyền sở hữu bổ sung

Agent B được xử lý thêm `apps/web/src/lib/studyClient.ts` và `studyClient.test.ts` choB-R1/B-R2. A và C không sửa các tệp này. C chạy regression sau khi B hoàn tất; phiên chính không chỉnh chồng lên tệp B.
