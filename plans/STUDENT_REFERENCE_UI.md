# Giao diện học sinh theo mẫu — 18/12/2026

Quyết định hiện hành ngày 22/12/2026 — Số máy nằm tại màn Đăng nhập học sinh, là trường tùy chọn. Bỏ trống dùng máy 0. Số máy đi theo bài nộp và báo hoàn thành, được giữ qua tải lại/ngoại tuyến; nhập lại khi bắt đầu phiên đăng nhập mới. Màn chọn test chỉ giữ các điều khiển chọn bài.


Base b22e68e / production7305fbd. Mẫu người dùng chỉ định: https://lienpv.github.io/ic3learning/index.html; nguồn legacy/apps-script/student/Index.html. Trình duyệt đã xem màn đăng nhập thật (4.2 được chọn sẵn); không bấm Vào học dưới tên học sinh có sẵn. Đang hỏi người dùng tên học sinh thử để không ghi cảnh báo/lượt thi nhầm.

Màu/tỷ lệ lấy nguyên mẫu: navy#0f2347,red#d9262c,blue#2f7de1,teal#1d5668,ink#17233b,background#e6ebf2; font system-ui/Segoe UI của Bootstrap nguồn. Header24px giữa; card60vw,min620px/max94vw,topborder4pxred,radius14px,padding48desktop/24mobile. Không thiết kế hero/phần minh họa/footer marketing hoặc thêm lời chào.

1. Chuyển shell/đăng nhập về mẫu, giữ cơ chế PIN và auth/offline đã được chốt. Không thêm tính năng. Chỗ khác mẫu do quy tắc mới cần ghi rõ và hỏi từng câu nếu chưa quyết định.
2. Đối chiếu chọn bài/nhiệm vụ/lịch sử/runner/kết quả với live4.2 và mã cũ. Chỉ thử thực khi có tên được chỉ định và đã xác định chế độ thi; không nộp/xóa/cảnh báo học sinh khác. Tách dữ liệu thử local65425 khỏi cloud.
3. Typecheck/build, kiểm tra auth/offline hiện có và Chrome local desktop/mobile; không làm mất X-Study-Owner/serviceworker. Cập nhật HS08/GV tracker đúng phạm vi; không nhận hoàn tất ảnh/AI/thi khi task chưa làm. Push/rollout sau khi UI đủ đối chiếu, không triển khai bản nửa chừng.

## Mốc khung đăng nhập cục bộ

Đã thay shell học sinh: header/card/màu/font/tỷ lệ theo màn live; bỏ minh họa, lời chào/footer marketing tự thêm; nút Vào học đúng nhãn mẫu. Giáo viên giữ shell riêng, PIN/auth/session-owner/offline giữ nguyên. Các nhãn nội bộ aria của Lớp/Tên chưa đổi để không ảnh hưởng regression. Màn chọn bài/runner/lịch sử/kết quả chưa nhận đã khớp hoàn toàn. Mẫu cũ nhập số máy trước login, bản mới hiện PIN trước login và số máy ở chọn bài: cần đối chiếu/trao đổi tiếp, chưa thay quy tắc bắt buộc số máy hoặc PIN. Chưa thêm combobox tìm kiếm/Fullscreen/AI/thi bằng nút giả; các chức năng nguồn sẽ được đối chiếu trước thay.

Bằng chứng: typecheck/build:pages qua;60/60 webtests trong20files; Chrome local65425 qua login→publish→giao bài→làm/nộp→report→dashboard/stats/PDF/delete và fullOffline/owner/workerwaiting. Desktop958x910 và mobile390x844 đăng nhập không overflow; screenshot ở outputs/01a258a2-5e28-7743-983f-e14e5d7a3a10/student-login-draft.png. Chỉ synthetic fixture, không ghi cloud hoặc login học sinh thật. Bản này chưa triển khai production. Đang hỏi người dùng tên học sinh thử lớp4.2, chưa bấm Vào học dưới tên đã chọn sẵn trong mẫu.

User confirmed any learner4.2 for sample; temporary examoff window then ended. Observed sourceMC/CB/Grid/selector/history; exited to selector and closedtab with examoff, no answers/submission. User chose machineoptional atselector. Three agents supplied fixes; integrated/reviewed in STUDENT_REFERENCE_UI_CHECKPOINT.md. UI now verified206/206tests57files +typecheck/build/Chrome desktopmobile/offline. Metadata00350 still local at this point, production sync pending final rollout. History graded-answer/cross-device acceptance still open.

Bổ sung màn làm bài ngày 22/12/2026 — thực hiện các chỉnh sửa người dùng yêu cầu tại bản 53c5c99. Dropdown grid đối chiếu gsel/gsp của mã cũ, giữ mở khi chuột phải; màn tải đối chiếu hàm start và progress striped; tick nằm trong vòng tròn số câu và Outline dùng thanh cuộn mảnh. [Kiểm chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Quyết định hiển thị Toàn màn hình ngày 22/12/2026 — desktop cố định góc dưới bên phải trên mọi màn học sinh; mobile ẩn nút. Đã triển khai 21596a9 và kiểm chứng Chrome.
