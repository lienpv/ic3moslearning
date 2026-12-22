# Tích hợp và nghiệm thu gói giáo viên A/B/C

Spec: TEACHER_COMPLETION_DELEGATION.md, Plan0/3/4, quyết định fullwidth của người dùng. Nguồn UI8899765 (245tests,63files), gói A/B/C a4e5eaa từ095c9c4; worktree agent sạch, DB integration chưa chạy và chưa áp00400/500/600. Nhánh root codex/teacher-integration-20261221, giữ worktree agent và checkoutD: nguyên trạng.

1. Kiểm tra handoff/diff và tích hợp commit; giải quyết common files theo UI đã review, thêm menu attendance/TKB/giờ. Tách client adapter theo DTO version số của A (không ép backend theo mock etag), giữ receipts khi mất phản hồi. Kiểm tra session/owner/private image/snapshot và khóa lớp/điểm danh.
2. Guard DB dedicated65425 hoặc DB mới riêng, không reset DB65422/cloud. Đọc trước SQL và áp00400→00500→00600 trong transaction có guard. Chạy DB tests thêm mới trước rồi sửa RED→GREEN theo nguyên nhân; ghi mọi lỗi chưa chạy của agent. Kiểm tra đầy đủ hàm/RLS/ACL không chỉ migration thành công.
3. Gom sửa giao diện/API/RPC/ảnh/cache/điểm danh/TKB đúng source. Test tích hợp thực topic/question/receipt/readonly/copy/images/attendance/login/versions/stats và các tình huống đồng thời. Bảo vệ active/accepted snapshots, ngày nhiệm vụ, khóa lớp, reject cancelled/expired, không hồi sinh bài cũ. Lịch bù/chuyển lớp/trường/34Forms/nhập lịch sử vẫn hoãn.
4. Full suite với bounded workers trên máy dùng chung, typecheck/build:pages. Chrome local Pagesproxy/Hono/PG, nội dung mới và hồi quy student/offline/owner/worker/review; ảnh qua gateway mock Storage khi không có Storage local phải ghi rõ chưa phảicloudStorage nghiệmthu. Fullwidth mọi trang quản lý kể cả3pageC.
5. Một reviewer mới toàn nhánh, sort và một fix pass Critical/Important RED→GREEN rồi full suite. Tracker theo bằng chứng thật/dependencies rõ, không đóng nhầm DD02/08/importhistorical/NT07 live-storage khi chưa đủ. Commit/push branch tích hợp. Chưa migration/deploy server vì user yêu cầu tích hợp hiện tại và ca thi chưa báo kết thúc.

Preflight: UI tạm dùngetagchuỗi; A chính thức dùngversion số; C đổi roster public từ[]→{status,students}, cần sửa harness/mocks đúng nguyên tắc không làm yếu auth. A/B/C đã tự chạm common app.ts/index.ts/db.ts/TeacherWorkspace, root sẽ review thủ công common files. B đổi offline media data trongStudyClient; owner/private/blobkey phải được kiểm chứng thật. Rootgiữfullwidth/key-owner/EditorId và fixesbefore8899765.

Quyết định người dùng: buổi bù bắt buộc chọn ngày được bù, dùng danh sách học sinh theo ngày được bù; số tiết tính vào ngày dạy bù thực tế của giáo viên. Chỉ việc sinh lịch bù tự động vẫn hoãn.
