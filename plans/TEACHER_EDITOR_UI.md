# Giao diện quản lý bộ đề và soạn câu hỏi

Spec: Plan4 Tasks3–4, TEACHER_COMPLETION_DELEGATION.md. Base057439e, nhánh codex/teacher-editor-ui-20261221, worktree student-ui-20261218 hiện có chỉ của agent chính. Không sửa worktree teacher-completion đang tồn tại. Agent A backend, B ảnh/student, C điểm danh/TKB làm riêng; root chỉ UI/đăng ký API/ma trận mã lỗi/tích hợp/tracker. Không cloud trong ca thi.

Thiết kế theo prototype: nền #f2f5fa, nội dung #19283d, đường kẻ #e0e7f0, sidebar #132946, hành động #315ee8, thành công #19856b. Giữ font của teacher shell hiện hành, căn trái, toolbar/table cùng nhịp. Editor có danh sách câu trái và nội dung phải trên desktop; xuống một cột ở mobile. Không thêm hero, KPI giả, copy marketing hoặc đổi giao diện học sinh.

1. Test UI RED: shared chỉ Xem/Sao chép, private có soạn/tên/xóa; tạo/copy retry giữ requestId; usage chặn xóa và hiện lỗi. Bộ lọc client/catalog cache vẫn giữ. Driver API cô lập để khớp hợp đồng thực của agent A khi bàn giao.
2. Topics management và native HTML dialogs theo shell: thêm, tên, đổi tên nhóm chủ đề, copy, usage/delete. Mọi xác nhận là modal trong app, không window.confirm. Tạo/copy mới requestId; giữ cùng payload khi phản hồi không xác định. Không thay dữ liệu catalog lạc quan trước ACK.
3. Test RED form/editor: MC một đáp án, CB nhiều, Grid đúng dòng/cột/điểm; required mặc định/giữ false; API lỗi giữ draft; ảnh upload multipart -> path, preview ký ngắn hạn, không lưu URL; readonly không PUT; reorder đúng tập/etag; không cho response topic cũ ghi đè. Cài đặt QuestionEditorPage/QuestionForm/ImageUpload theo contract.
4. Nối route /giao-vien/bo-de/:id, topic actions, tách danh sách/bộ lọc hiện có nếu cần nhưng giữ import trong Bộ đề. Unit/API mock không thay nghiệm thu tích hợp: chờ A/B để kiểm tra DB/API thật. Rà soát lỗi giáo viên liên quan chỉ khi có bằng chứng.
5. Gom suite/typecheck/build, Chrome bằng fixture, pending API ghi rõ; một fresh review cuối, một fix pass. Cập nhật HS/GV đúng phần đã kiểm chứng, không đóng task vì chỉ có UI mock. Commit/push nhánh riêng. Cloud giữ chờ hết ca thi.

Pre-flight: Topic UI dùng TeacherTopic/catalog hiện hành; question DTO+etag của A chưa có ở checkout -> tạo driver UI riêng để điều chỉnh một chỗ khi nhận gói A, không tự sửa shared types thuộc A. Upload dùng path ổn định của B và apiFetch raw multipart (không ép JSON). Router/storage/owner/student codes đã chốt không đổi. Root giữ các tệp chung, không cherry-pick code chưa nhận bàn giao của A/B/C.

Bổ sung trực tiếp của người dùng: toàn bộ trang quản lý dùng hết chiều ngang, không để khoảng trống ngoài hai bên. Bỏ max-width1450/lề ngoài và khung nổi ở management-shell; áp dụng mọi trang giáo viên, giữ các biểu mẫu có khoảng cách nội bộ dễ dùng. Chrome phải đo đúng viewport1920 và mobile.
