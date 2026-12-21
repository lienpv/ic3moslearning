# Giao diện Bộ đề/soạn câu hỏi — phần agent chính

Nhánh `codex/teacher-editor-ui-20261221`, base057439e, worktree `C:/Users/HI/.codex/worktrees/student-ui-20261218/ic3moslearning`. A/B/C do chủ dự án giao cho agent khác. Không sửa worktree `teacher-completion-20261221` đã tồn tại; không merge code chưa bàn giao hoặc deploy trong ca thi.

Đang thực hiện GV-04/UI GV-03: tạo/copy/tên/xóa theo usage, danh sách câu, MC/CB/Grid/điểm/required, multipart ảnh + signed preview, readonly kho chung. Form giữ draft khi lỗi và cùng requestId/payload khi mất phản hồi. Modal HTML trong app; đóng khi đổi route để không khôi phục thao tác cũ. Teacher catalog được reset theo owner.

RED→GREEN cục bộ đã xác nhận: form5, topic3, image2, editor4, api multipart1 =15kiểm thử. Test tích hợp TeacherWorkspace đang bổ sung và chạy; chưa nhận toàn bộ UI đã xong. Test multipart phát hiện apiFetch đang ép JSON cho FormData, đã sửa theo loại body.

Driver UI riêng `apps/web/src/lib/teacherContentClient.ts` đang dùng giao diện tạm `{questions,etag}`, write `{expectedEtag,requestId,...}`. Khi A bàn giao sẽ đọc shared types/RPC thật để điều chỉnh driver và các write caller tương ứng, không yêu cầu A âm thầm đổi API chỉ vì mock UI. B cung cấp upload POST /api/teacher/images ->{path}, signed preview GET ?path= ->{url}. Chưa kiểm thử API/Storage thật của A/B, không đóng GV-03/04/NT-07 bằng mock.

Giữ prototype teacher palette/sidebar/table/modal, responsive; không thêm copy marketing hoặc sửa UI học sinh. Root giữ common integration files/workbook; các gói khác không cập nhật workbook hay app.ts/index.ts/TeacherWorkspace để tránh sửa đè.

Cloud giữ chờ hết ca thi. Lịch bù/chuyển lớp/trường/34Forms/nhập lịch sử giữ pending. AI/chế độ thi là nhóm riêng. Sẽ cập nhật test/build/Chrome/review và commit cuối khi thực hiện xong phạm vi UI.

## Kiểm chứng trước review cuối

Đã ghép TeacherWorkspace: tạo đề rồi mở editor sau ACK, shared chỉ xem/copy, giữ contextual import, đổi teacher owner xóa catalog cũ, Back đóng topic dialog. Workspace RED4→GREEN9; tổng suite **239/239 trong63tệp** bằng npx vitest run --maxWorkers=2. Typecheck/build:pages thành công.

Lượt full không giới hạn worker trên máy đang chạy nhiều tác vụ phát sinh timeout ở TeacherWorkspace/studentAuth/rosterManagement/teacherIntegration và đã dừng; không nhận lần đó qua. DB dedicated65425 được xác minh running, đúng nhãn/port; probe đọc186ms, không có transaction bị chặn. Cùng source chạy đủ suite với2workers qua toàn bộ; không tăng timeout hoặc bỏ assertion.

Yêu cầu width mới của người dùng: đã bỏ max1450 và padding ngoài management-shell, frame không còn border/radius/khung nổi. Chrome regression RED ở1920 trước sửa→GREEN sau sửa; đo đủ8trang quản lý hiện có đều x0,width1920. Nội dung vẫn có padding trong và modal vừa màn hình.

Chrome fixture UI thực đã qua MC/CB/Grid, điểm dòng, required=false khi mở lại, ảnh multipart/path ổn định/preview, shared readonly/copy không đổi gốc, thứ tự đủID/etag, mất phản hồi commit rồi retry không nhân đôi, hủy nháp bằng modal và mobile overflow=false. errors=[], cloudWrites=false. Đây là fixture API, **chưa nghiệm thu API/RPC/Storage thật của A/B/C**, chưa deploy cloud.

Một fresh review toàn delta UI đang chờ; sau đó xử lý Important một lượt, cập nhật bằng chứng cuối. GV-04 vẫn Đang làm và workbook20/63hoàn tất,12đanglàm. Root giữ integration, agent khác không cần cập nhật workbook.

## Kết quả cuối phần UI agent chính

Một fresh review delta057439e..04c07dd, một fix pass: guard legacy/hot/options lỗi/chỉ số đáp án sai; thêm đổi tên nhóm chủ đề riêng; sửa nhãn bộ đề thủ công chưa có câu. RED6→GREEN6, target27/27. Không còn finding chưa xử lý trong phạm vi UI, không có Minor mới để hoãn; [review và các quyết định](TEACHER_EDITOR_UI_REVIEW.md).

**245/245 kiểm thử,63tệp**, chạy toàn bộ bằng npx vitest run --maxWorkers=2; không bỏ test hoặc tăng timeout. Typecheck/build:pages thành công. Chrome fixture UI qua toàn bộ chức năng mới, POST rename-chude chỉ thay các bộ đề riêng trong đúng khối/chủ đề, giữ kho chung;8trang quản lý fullwidth1920 và mobile không tràn.

Regression thực npm run verify:offline qua Pagesproxy/Hono/PostgreSQL65425: publish/giao bài, student700/700, lost response/replay đúng1submission, report ngay kết quả, gradedreview, teacherresults/dashboard/stats/PDF60097bytes/delete, full offline/reload, cookieowner isolation, workerwaiting,410/freshblank/frozenviewer. errors=[],overflow=false,cloudWrites=false. Thêm STUDY_PROBE_OUT có guard đường dẫn trong .superpowers/sdd để mỗi đợt giữ bằng chứng riêng; default harness không đổi. Không dùng tài khoản/dữ liệu thật.

Phạm vi chưa nghiệm thu: các endpoint/RPC/Storage mới của A/B/C và dữ liệu nhập thật; GV-04 giữ Đang làm, tổng20/63hoàn tất,12đanglàm. Bản UI chưa triển khai; tiếp tục giữ cloud tới hết ca thi và khi tích hợp xong. Root không sửa/reset checkoutD: hoặc DB65422/cloud.

Các hợp đồng tạm cần đối chiếu A: GET questions ->{etag,questions}; GET topics?khoi ->TeacherTopic[] có etag theo dòng; create/copy ->id/topicId; writes nhậnrequestId/expectedEtag; rename-chude nhận{khoi,from,to,expectedEtags:{topicId:etag},requestId}. Đây là interface UI hiện tại để kiểm thử, không tuyên bố backend A đã chấp nhận. B: multipart POSTimages->{path}; GETimages?path->{url}. Root sẽ chỉnh driver/caller theo hợp đồng được xác minh, kiểm thử DB/Storage thật rồi mới đánh hoàn tất/triển khai.

Bố cục: trang quản lý dùng hết viewport; form câu hỏi là dialog vừa màn hình. Hủy/đóng form đang sửa hỏi xác nhận; chuyển route đóng dialog và bỏ nháp chưa lưu. Giữ key theo editorId và owner khi tích hợp để cô lập dữ liệu/trạng thái giữa bộ đề/tài khoản.
