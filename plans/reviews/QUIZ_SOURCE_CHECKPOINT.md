# Nguồn Sheet và backend bài làm — 16/12/2026

## Dữ liệu thật đã nhập

Nguồn: [Sheet do chủ dự án cung cấp](https://docs.google.com/spreadsheets/d/1C7eYAGmi-R2IrsL6R0W29vgDnpk11-j-uMAdyD6aBbM/edit). Đã xuất XLSX bằng phiên Chrome có quyền; không thay nội dung Sheet hoặc quyền chia sẻ.

- Students: 538 học sinh, 17 lớp; không có tên trùng trong cùng lớp. Tạo mới 16 lớp, dùng lại một lớp cùng giáo viên, giữ trạng thái mở/khóa và ghi chú lớp có sẵn. Lớp mới mặc định khóa.
- Topic: 35 mục bộ đề: khối 3 có 11, khối 4 có 13, khối 5 có 11. Type=0 là kho chung; giữ mã đề và ID tài liệu Forms. Chưa có câu hỏi/đáp án trong Sheet; tất cả bộ đề mới ready=false.
- Áp dụng nguyên tử trên Supabase Singapore hiện tại; không seed dữ liệu giả. Receipt giữ danh sách ID đã tạo và fingerprint thao tác để retry không tạo trùng hoặc đổi PIN.
- Đối chiếu chỉ đọc sau commit: valid=true, newClasses=0, newStudents=0, newTopics=0, unmatchedExisting=0, conflicts=0.
- Tệp PIN riêng trong `data/pins/`: đủ 538 em, cột PIN dạng text đúng 4 chữ số. Tệp nguồn/job/PIN đều bị Git bỏ qua. Không ghi họ tên/PIN/hash vào báo cáo công khai.

Sheet không có mã học sinh cố định: importer tạo external ID từ nguồn, lớp và tên chuẩn hóa. Nếu lần nhập sau có học sinh nguồn mất đi đồng thời có tên mới, dừng để đối chiếu danh tính; không tự hiểu việc sửa tên là thêm em mới. Danh tính có sẵn/PIN/ghi chú chỉnh trong web được giữ.

## Backend bài làm đã kiểm chứng local

Migration `20261215000200_attempts.sql`, route `studentQuiz.ts`: phiên bản đề riêng giữ snapshot, lượt làm có seed và hạn cuối ngày Việt Nam, start/resume/bắt đầu mới có request ID, nháp có seq, nộp bài nguyên tử/idempotent và chấm bằng đáp án server. API công khai chỉ có nội dung/lựa chọn; không trả key hoặc content hash riêng.

- Bỏ trống câu bắt buộc bị từ chối; nháp chưa đủ vẫn lưu được. Không tin score/threshold/taskNo do client gửi.
- Đúng 00:00 đã hết hạn; replay bài đã commit trả lại kết quả, không ghi lần hai. Lượt cũ đã hủy không ghi đè lượt mới.
- Thu hồi phiên/khóa lớp trong lúc request chờ lock: kiểm tra lại actor dưới khóa trước commit; regression cho cả start/draft/submit.
- Đề thiếu đáp án hoặc chứa ảnh chưa sẵn Storage bị chặn; không bỏ ảnh âm thầm. Xóa lớp/học sinh có lượt làm bị chặn.
- RLS/service-only cho bảng và RPC mới. Reviewer cuối phát hiện race thu hồi quyền; một fix pass, regression RED→GREEN. Không lặp review cùng phạm vi.

**Giới hạn:** migration và API bài làm mới hiện chỉ được kiểm chứng local, chưa rollout cloud. Chưa có giao diện làm bài, cache/nháp phía client, queue gửi lại, Storage ảnh hoặc liên kết nhiệm vụ/thi. Chưa đánh HS-02/HS-05 hoàn tất; HS-04 chưa bắt đầu phần client. NT-06/NT-08 vẫn mở vì còn nguồn Forms/ảnh và lịch sử cũ.

## Kiểm tra và bước kế tiếp

101/101 tests trong 25 tệp qua; typecheck và build:pages qua. Lần chạy dưới sandbox bị EACCES tới PostgreSQL local, chạy lại với quyền kết nối local đã qua; không reset DB/cloud.

Bộ xuất `legacy/GoogleFormsExport.gs` đã hỗ trợ đọc Topic/Students trực tiếp từ Sheet, 8 kiểm thử mô phỏng. Bản đã điền Sheet ID nằm riêng ở `data/export/GoogleFormsExport-ready.gs`. **Chưa thêm hoặc chạy trong Apps Script giáo viên cũ.** Cần chủ dự án đồng ý thao tác thêm file mới/chạy xuất trước khi lấy nội dung/đáp án/ảnh của 35 Forms. Đây là bước lấy nguồn, chưa phải importer câu hỏi chuẩn hóa.
