# Luồng học sinh chạy thử — 17/12/2026

Thực hiện tiếp Plan 2/Plan 0 theo quyền làm cuốn chiếu. Chủ dự án hoãn nhập 34 Forms, không tự nhập thêm; dùng bộ đề khối 4 đã nhập để chuẩn bị vận hành, vẫn do giáo viên quyết định mở luyện tập.

## Phạm vi và giao diện

Màn chọn chủ đề/bài và làm bài giữ navy #0f2347, xanh #2f7de1, đỏ #d9262c, nền #e6ebf2 và Segoe UI theo trang IC3/MOS cũ. Sidebar mục lục bên phải, câu hỏi trắng, chọn đáp án lớn; mobile mục lục mở/đóng. Xáo câu/lựa chọn bằng seed, gửi chỉ số gốc; grid giữ đúng dòng/cột. Câu bắt buộc phải đủ, câu tùy chọn có thể bỏ. Có trước/sau, đánh dấu, mục lục và kết quả thang 1000 sau commit.

Giáo viên có nút mở/tạm dừng luyện tập ở Bộ đề riêng; server kiểm tra toàn bộ readiness và hash rồi đổi trạng thái dưới khóa/quyền. Kho chung vẫn chỉ đọc với teacher. Không tự bật bộ đề cloud hoặc mở khóa lớp. Ảnh/hot chưa đủ hỗ trợ vẫn bị chặn theo backend hiện hành; không đóng NT-07/HS-03 toàn bộ.

## Lưu và đồng bộ

IndexedDB lưu đề công khai, nháp, request start và hàng đợi theo schoolId/studentId. Không lưu key/điểm câu/PIN/credential. Mỗi actor chỉ một tab hoạt động bằng Web Locks trên Chrome; không có khóa thì dừng mở bài để tránh ghi đè nháp giữa các tab. Đổi tài khoản dừng controller và mọi retry cũ. Người mới không nhìn/gửi bài của chủ trước.

Chọn đáp án cập nhật RAM và IndexedDB ngay, đồng bộ dirty sau 5 giây hoặc tối đa 15 giây; không polling nháp khi không thay đổi. Seq chỉ tăng, request in-flight không xác nhận lựa chọn mới chưa gửi. Mở lại revalidate start; cùng attempt ưu tiên nháp local mới hơn, phát hiện khác trạng thái giữ dữ liệu và yêu cầu đọc lại máy chủ có xác nhận thay vì tự ghi đè. Các bản local bị thay thế được giữ để đối chiếu.

Nộp đóng băng payload vào hàng đợi bền trước POST; retry đúng attemptId/owner và cùng payload. Lỗi mạng/429/5xx giữ pending, thử lại khi online và mỗi 15 giây chỉ khi có việc chờ. 401/403 giữ auth-wait đến đăng nhập lại cùng owner; 400/409 giữ rejected để sửa/đối chiếu; 410 giữ expired và dừng gửi. Không dùng đồng hồ client để nhận bù/chuyển ngày hoặc tự báo đã nộp. API có thể trả kết quả bài đã commit trước hạn dù retry sau nửa đêm. Bắt đầu lượt mới không mang đáp án cũ sang.

## Các bước thực hiện

1. Test RED→GREEN shuffle, store/controller: debounce/max-wait, seq/in-flight, queue lost-response/reload/owner/401/410, cache không key và một tab. Thêm `studyStorage.ts`, `studyClient.ts`, `shuffle.ts`.
2. Test RED→GREEN `QuizPage` và màn chọn bài: chỉ số gốc, required/grid/optional, nháp/outline, retry, lỗi/hạn, điểm chỉ sau server; thêm màn và CSS theo mẫu, nối App bằng lazy load theo vai trò.
3. Test RED→GREEN API/RPC mở/tạm dừng: quyền, thiếu key/ảnh/hot bị chặn, hash thay đổi, phiên bị thu hồi và giữ snapshot cũ. Thêm migration bổ sung và nút giáo viên.
4. Full suite/typecheck/build; Chrome local thật IndexedDB và desktop/mobile/offline/reload/đổi tài khoản. Một reviewer cuối, một fix pass với regression. Cập nhật tracker trung thực; deploy theo quyền đã có, không fixture cloud/không tự bật dữ liệu thật. HS-02/04/05/06 chỉ đóng khi đủ tiêu chí và phụ thuộc/scope được cập nhật theo bằng chứng; nhiệm vụ/lịch sử/review bài còn tiếp tục.

Ruling: có một Form thật hợp lệ để xây luồng chạy thử; NT-08 chưa hoàn tất toàn bộ và 34 Forms đã được hoãn không ngăn phần độc lập này. Nhiệm vụ chưa triển khai nên bài là luyện tập taskNo=0/passed=null, không giả lập tiến độ nhiệm vụ hoặc lượt thi.
