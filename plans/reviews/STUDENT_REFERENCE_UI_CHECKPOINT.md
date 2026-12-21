# UI học sinh — checkpoint tích hợp ba gói

Nguồn base b22e68e, draft8dcd3c6, nhánh codex/student-ui-20261218. Người dùng xác nhận các gói A/B/C hoàn tất và yêu cầu review, sửa lỗi còn lại, đồng bộ server. Mã vẫn chưa commit chung khi nhận bàn giao; không có log full run mới trong worktree. Review theo diff thực và chạy kiểm tra mới, không dựa vào nhãn hoàn tất.

Quyết định của người dùng: bám mẫu https://lienpv.github.io/ic3learning/index.html và mã cũ, không thêm text/tính năng tùy ý; PIN giữ theo hệ thống mới; số máy KHÔNG BẮT BUỘC tại màn chọn bài. Đã xem mẫu lớp4.2 và đóng sau khi người dùng tắt thi tạm thời; không chọn đáp án/nộp bài thật, không mở lại khi thời hạn đã qua.

Các phần tích hợp: shell/login/search/tải lại danh sách; selector hai cột và tiến độ; menu lịch sử theo nguồn today và bản lưu đúng lượt; Grid dạng chọn, kết quả theo nhãn cũ; nút fullscreen thật. Backend00350 chỉ thêmclassName/grade của lớp được xác thực, giữ body/các quyền vàserverday/count của00340. Cache cũ thiếu trường mới vẫn được hỗ trợ. X-Study-Owner và serviceworker lifecycle không thay đổi.

B-R1 staleGET: StudyClient generation guard + regression đảo thứ tự. B-R2 reportday: ACK chỉ đánh dấu task cùng ngày đã gửi và vô hiệu read cũ; regression qua ngày. B-R3 request generation/error/initialloading ở StudyArea; B-R4 báo lỗi report ngay trong dialog, tách lỗi tải. Các regression mới được đọc; fullsuite mới trên DB thử65425:204/204 trong57tệp. Typecheck/build/Chrome đang chạy tại checkpoint này, review cuối và rollout chưa thực hiện.

Giới hạn giữ mở: ảnhNT07/34Forms/AI/thi/lịch bù không triển khai trong gói này; không tuyên bố tải130em. Xem lại ở lịch sử chỉ có bản snapshot đã lưu đúng lượt trên máy, chưa là review đúng/sai đáp án từng câu/cross-device hoàn chỉnh. HS07/08/GV09/10 chưa được đóng toàn bộ acceptance. Số bài cũ giữ ngưỡng của lượt đã chốt; không tự diễn giải lại lịch sử.

Production dự kiến: chỉmigration00350+Pages từ commit sạch nếu API không đổi; guard versioncloud trước, kiểm tra HTTPS/hash/worker/health/quyền sau. Không seed hoặc sửa lớp/bộ đề/PIN/dữ liệu thật. MainD:dirty của công việc khác giữ nguyên.
