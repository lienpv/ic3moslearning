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

## Review cuối và sửa — 18/12

Reviewer độc lập range67aa7bc..0c89d8c:0Critical,5Important,1Minor. Một lượt sửa, không review vòng lặp:

1. Bỏ gọi context dành cho quyền xuất bản khi giao đề chung. Readiness đầy đủ vẫn kiểm tra trong transaction SQL đã khóa; giáo viên thường giao được kho chung nhưng đổi availability vẫn403.
2. Tải today sau số job được ACK thay đổi, gồm queue offline; test chưa ACK không tăng, ACK mới bật báo hoàn thành.
3. Dashboard gắn dữ liệu vào signature class/day/days; đổi bộ lọc không hiển thị lớp cũ khi request lỗi.
4. Ngày dashboard trống không build Invalid Date hoặc gửi request sai.
5. Các tiết đã ghi thứ7/CN được tính và hiện trong tổng ngày/tuần/tháng; không giả định lịch cuối tuần, không tạo rule lịch bù.

Mỗi lỗi có RED→GREEN; test student sửa matcher text bị tách thẻ rồi xác nhận RED đúng nút còn disabled. Lần full suite đầu sau sửa phát hiện fixture shared owner=null không được dọn và test cũ đòi catalog hoàn toàn rỗng. Đã dọn đúng ID fixture, sửa assertion giáo viên khác chỉ được thấy shared (không private), giữ kiểm tra lớp/học sinh rỗng; full suite190/190 trong55tệp, typecheck/build qua. Chrome trên schema dựng mới qua toàn luồng, PDF60032bytes, toolbar mobile không bị cắt;0pageerror/overflow.

Minor giữ lại: bộ lọc kết quả riêng NV21+ chưa có trong selector1–20, vẫn xem được tất cả. Các phạm vi không nghiệm thu: lịch sử cũ/34Forms, ảnh NT07, giao diện học sinh giống mẫu/lịch sử đa thiết bị, tạo lịch bù và tải130 học sinh. Nguồn API trả history hiện có, chưa nhận đã xong toàn bộ màn lịch sử.

Quyết định phụ thuộc: GV05 dùng GV01+HS02+HS05 đã xong; Forms hợp lệ thay thế việc chờ trình soạn tay GV03/nhập lịch sử HS07. GV06 không cần chờ GV04, GV07 không cần màn điểm danh DD06 để thống kê bài nộp. Giữ nguyên tiêu chí chức năng; JSON/Markdown/Excel đồng bộ và công thức phụ thuộc tái sinh. Nếu giả định sai, phần soạn đề/điểm danh vẫn chưa có và phải phát triển tiếp, không ảnh hưởng luồng hiện tại đã test.

Giữ ngưỡng của lượt/bài nộp cũ khi sửa nhiệm vụ để đối chiếu lịch sử. Hệ quả: bài đã nộp có thể mang ngưỡng khác nhiệm vụ đã sửa; không tự chấm lại lịch sử. Xóa kết quả vẫn hủy lượt tương ứng, không cho retry hồi sinh bài bị xóa.

Tracker sau kiểm chứng:20/63 Hoàn tất; HS07/08, GV09/10 vẫn Đang làm. Bằng chứng cloud sẽ ghi dưới đây sau rollout; chưa seed, tạo báo cáo hay mở khóa lớp thật tự động.

## Rollout đã xác minh — 18/12/2026

Code `7305fbd` đã push nhánh `codex/teacher-sync-20261217`. Guard trước rollout: Pages e0ca4469/code015cceb, APIv8, schema qua00220. Dry-run chỉ5 migrations00300/310/320/330/340; đã áp đúng5, không reset/seed cloud. APIv9 ACTIVE; Pages `74d7f504` từ7305fbd, production branch label vẫnfeat/first-playable.

HTTPS https://ic3moslearning.pages.dev:3shells200;26JS/CSS hash khớp build; worker hash khớp và Cache-Control no-cache; healthok/dbtrue. Student today/topics vàteacherassignments/results/dashboard/stats chưa đăng nhập401; cookie giả đúng64hex +X-Study-Owner trả401 thông báo owner guard (probe ban đầu dùng43ký tự nên bị parser chặn sớm, đã sửa probe rồi xác minh); Originngoài403, transfer deferred404. Không dùng tài khoản thật/fixturecloud để thử.

Cloud read-only: schema đủ12versions; cả6bảng mới assignments/task_reports/assignment_counters/timetable_versions/school_period_times/headcount_notes bậtRLS; khônganon/authenticated execute cácRPCnhạy cảm. Số lượng trước/sau giữ17lớp,539học sinh,36topic,18câu,0submission; assignments/reports0 (không tự giao bài/tạo dữ liệu thử). Không thử130emđồngthời.

Để thử: giáo viên vào Giao bài, tạo nhiệm vụ hôm nay cho lớp với bộ đề đã mở và đủ đáp án. Bản mới chỉ đưa bộ đề của nhiệm vụ mới nhất vào màn học sinh. Đóng toàn bộ tab cũ củaweb rồi mở lại để serviceworker mới kích hoạt; không tự cập nhật giữa lượt làm. HS07/08/GV09/10 vàảnh/34Forms/lịch bù giữđanglàm/hoãn nhưtracker. MainD: vẫn làcheckoutdirty củaagent khác; không triển khai lại maincũ hoặc ghi đè guardtừnhánh tíchhợp.
