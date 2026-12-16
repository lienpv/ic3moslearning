# HS-01 — Bộ chấm thang 1000 và câu bắt buộc

Ngày 16/12/2026. Phần thư viện đã triển khai, kiểm tra và hoàn tất cùng phụ thuộc NT-02 đã có hồ sơ local/cloud. Chưa có màn làm bài hoặc API nộp bài để học sinh dùng thư viện này.

## Hành vi hiện có

- `supabase/functions/api/grading/grade.ts`: `gradeQuestion`, `gradeAttempt`, `assertQuizReady`; chỉ được import ở máy chủ. MC phải đúng một lựa chọn; checkbox đúng toàn bộ tập đáp án, không chấp nhận chọn trùng. Grid chấm từng dòng bằng nội dung cột đúng, dùng trọng số dòng.
- Điểm nguyên 0–1000; chi tiết làm tròn một chữ số thập phân, không cộng các số chi tiết đã làm tròn để ra tổng. Chuẩn hóa trọng số trước phép cộng để tránh tràn số hữu hạn lớn.
- Câu tùy chọn không trả lời nhận 0, vẫn giữ mẫu số. Đáp án sai định dạng/ngoài phạm vi không ném lỗi hoặc có điểm. Đáp án câu lạ bị bỏ qua, không đọc giá trị kế thừa từ prototype.
- `assertQuizReady` chặn đề rỗng/không có điểm, thiếu key, điểm không hợp lệ, ID trùng, grid thiếu đáp án/cột tương ứng và hot chưa hỗ trợ. Helper chấm grid vẫn bỏ dòng null-key khỏi mẫu số để xử lý an toàn; điều này không cho phép phát đề thiếu đáp án.
- `packages/shared/src/index.ts`: `inspectStudentAnswer` và `validateStudentAnswers` chỉ dùng hình dạng đề công khai. Required mặc định true; bảng bắt buộc đủ mọi dòng; đáp án tùy chọn sai định dạng vẫn bị báo. Các hàm shared không chứa key hoặc công thức chấm có thẩm quyền.

## Bằng chứng

- RED: 9 failed, 2 passed khi các hàm mới chỉ có stub.
- GREEN: 11/11 test mới qua; toàn bộ **35/35 tests trong 10 tệp**, typecheck và build qua trên máy ngày 16/12. Test API/auth/schema vẫn dùng PostgreSQL local thực.
- Rà soát độc lập lần cuối trên ba file thư viện/test: không phát hiện lỗi cụ thể có tác động; review tĩnh, không thay kiểm thử runtime hoặc nghiệm thu route.
- Smoke test Chrome headless local: desktop 1280×900, mobile 390×844, không tràn ngang, không lỗi JavaScript trang; student login/logout qua Vite → Edge → DB, cookie HttpOnly/SameSite=Lax. Form/route giáo viên mở được; không đổi mật khẩu tài khoản demo. Ảnh đã xem trong kiểm tra, lưu scratch bị Git ignore.
- Biên dịch Pages Function thực bằng Wrangler thành công. Chưa deploy cloud hoặc đo tải 130 học sinh.

## Nối sang task tiếp

HS-02 phải gọi readiness trước khi tạo snapshot/lượt làm. HS-05 phải kiểm tra lại định dạng/câu bắt buộc và chấm từ snapshot phía máy chủ; client dùng shared validator để báo thiếu ngay trên giao diện. Không dùng kết quả điểm do client gửi lên làm điểm chính thức.
