# Modal xác nhận, báo hoàn thành và xem lại bài — 21/12/2026

Yêu cầu từ ảnh người dùng: bỏ browser confirm khi nộp bài; hiện Báo giáo viên đã hoàn thành ngay trên kết quả khi đủ mọi test của nhiệm vụ; bổ sung Xem lại bài theo mã nguồn Apps Script. Nhánh codex/student-ui-20261218, base ac58d11; worktree C:/Users/HI/.codex/worktrees/student-ui-20261218/ic3moslearning. Không ghi đè main D: đang có công việc khác.

## Đã thực hiện

- Modal HTML dialog được thiết kế trong app cho nộp bài, bắt đầu lượt mới và đọc nháp máy chủ. Hủy, Escape hoặc unmount không nộp bài; xác nhận mới gửi. Có nút quay lại và focus gốc của dialog. Explicit inset/margin khắc phục CSS reset làm lệch góc trên; kiểm tra tọa độ ở desktop/mobile.
- Kết quả hiện nút Xem lại bài làm. Ô báo hoàn thành chỉ hiện khi latest task cùng server day có mọi item done>=times; không suy ra chỉ từ điểm hay một test. Dùng report API hiện tại; sau ACK mới chuyển đã báo, giữ lỗi tại màn kết quả và thử lại được.
- Header Xem lại bài và lịch sử mở đúng accepted attempt. Xem từ thiết bị khác dùng snapshot bất biến ở máy chủ. Bản lưu pending/expired vẫn dùng SavedSubmission riêng, không giả là bài đã nhận.
- Review chỉ đọc: MC/checkbox/grid, lựa chọn đã nộp, đáp án đúng, điểm câu từ detail đã lưu và tổng điểm accepted. Shuffle giữ original indices theo seed. Đóng trở lại đúng câu/đáp án đang làm vì quiz vẫn mounted; không tạo lượt/lưu nháp/nộp thêm chỉ để xem. Đáp án đúng chỉ ở memory, không ghi IndexedDB hay cache worker.
- RPC student_review (migration20261215000360) chỉ service_role: session học sinh hiện hành, đúng chủ và lớp, submission đúng ngày, attempt done và version tương ứng. Lượt active, người khác, phiên hết hạn, ngày cũ, kết quả bị giáo viên xóa đều bị chặn. GET qua X-Study-Owner/cookie guard hiện tại và Cache-Control no-store.

## Bằng chứng cục bộ

API/DB RED5 cho missing route → GREEN17/17 integration. Modal/report/history RED4 → GREEN; client review RED1 → GREEN; review UI RED2 → GREEN. Thêm regression đóng review về đúng câu đang làm. Full suite và review kết luận cập nhật bên dưới sau lượt cuối.

Typecheck, build:pages qua. Chrome thực qua Pages proxy/Hono/PG17 dedicated65425: modal hủy không gửi, modal đúng giữa desktop/mobile (RED tọa độ trước fix → GREEN), báo từ kết quả, review/result-return/history xuyên thiết bị, lost response chỉ1submission, owner/cookie isolation, full offline reload, worker waiting, expired/fresh blank/frozen viewer đều qua. Teacher results/dashboard/report/stats/PDF/delete vẫn qua. overflow=false, errors=[], cloudWrites=false. Không nộp bài bằng tài khoản học sinh thật.

## Trạng thái triển khai

**CHƯA ĐƯA BẢN SỬA NÀY LÊN SERVER.** Người dùng chuẩn bị bật chế độ thi; giữ nguyên bản đang phục vụ, chờ hết ca thi để rollout. Không áp00360 production, không deploy API/Pages hay đổi khóa/chế độ thi/PIN/dữ liệu thật trong đợt kiểm thử này. Mốc online cuối đã xác minh trước đợt này là Pages9212c7ca/APIv9/schema00350/code7ef2929; không coi đây là kiểm tra mới trạng thái cloud.

Khi kết thúc thi: đọc lại version/counts/ACL cloud, kiểm tra nhánh server có cập nhật của agent khác trước khi đồng bộ; dryrun chỉ00360 (hoặc đối chiếu migration mới nếu đã có), push migration, deploy API rồi Pages từ cùng commit đã test. Kiểm tra health, no-store, owner/unauth, worker/hash/no-cache, RPC service-only; không seed/reset/submit fixture cloud. Worker tiếp tục chờ tab cũ đóng, không tự reload giữa bài.

HS08 vẫn Đang làm: phần mới đã có local nhưng chưa rollout/nghiệm thu và phụ thuộc HS07/nhập lịch sử. Không tăng tổng task hoàn tất. 34Forms, ảnh, AI/thi, lịch bù/nhập lịch sử và tải130HS tiếp tục theo kế hoạch riêng. Quyết định giữ cloud trong ca thi có chi phí là các nút mới sẽ chỉ có sau ca thi.

Full suite cuối trước review: **217/217**,58tệp; typecheck/build:pages thành công. Một fresh review toàn bộ delta ac58d11 đến commit bản sửa đang được thực hiện; kết luận sẽ ghi tiếp.

## Chốt review và kiểm thử sau fix

Review độc lập delta ac58d11..60e46d6 phát hiện stale modal sau Back và nhãn đáp án đúng chưa truy cập được bằng trình đọc màn hình; đều đã sửa trong một fix pass. Hai ca Back (fresh/readserver) và một ca accessibility đều RED→GREEN. Không còn finding chưa xử lý; Declined to judge trống, không có minor mới để hoãn. Xem [review chi tiết](STUDENT_RESULT_ACTIONS_REVIEW.md).

Bằng chứng cuối: **220/220tests,58tệp**, typecheck/build:pages qua. Chrome sau fix chạy lại thành công toàn luồng, modal đúng giữa desktop/mobile, cancel không nộp, report/result/review/history/return, proxy Pages thật +Hono +PG65425, full offline/owner/cookie/workerwaiting/410/fresh/frozenviewer, teacher results/stats/PDF60097bytes/delete. errors=[],overflow=false,cloudWrites=false. Tracker20/63hoàntất,11đanglàm không đổi; HS-08 cậpnhật rõ bản sửa còn chờ rollout sau ca thi.

Mã và bằng chứng lưu trên nhánh codex/student-ui-20261218. Giữ worktree để đồng bộ sau ca thi; không tự merge vào checkout D: dirty. **Chưa triển khai migration00360/API/Pages lên production.**
