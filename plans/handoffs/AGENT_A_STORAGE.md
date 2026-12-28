> **Cập nhật 28/12/2026:** Gói đợt 1 đã được tích hợp/phát hành tại D:/GameApps/ic3moslearning, nhánh main. Đây là tài liệu phân công lịch sử; xem [trạng thái hiện tại](../tracking/AGENT_WORK_TRACKER.md) trước khi giao việc tiếp. Yêu cầu mới của chủ dự án đã cho phép trợ lý chính hợp nhất/sửa lỗi/phát hành.

# Agent A — R1-A: Ảnh/cache và rà soát nghiệm thu

Mục tiêu: hoàn thiện phần còn thiếu thật sự của NT-07/HS-03, dùng bằng chứng hiện hành để đề xuất đóng các task phụ thuộc; không viết lại luồng đã chạy online.

Đọc thêm plans/2026-12-09-plan-1-nen-tang.md, kế hoạch2, plans/reviews/ASSIGNMENT_CHROME.md, QUESTION_BANK_ROLLOUT_20261223.md và QUESTION_BANK_HISTORY_PURGE_20261224.md. Upload/URL ký/ảnh offline đã có và từng kiểm chứng thật; workbook còn ghi một số việc cũ chưa khép lại.

Sở hữu: routes/images.ts, forms/media.ts, PrivateQuizImage.tsx và module cache/media riêng trong apps/web/src/lib; test tương ứng. Không sửa StudyClient; cung cấp adapter/patch ghép cho D. Migration bổ sung chỉ dùng 20261215000740..00749, không sửa migration cũ.

Công việc:
1. Lập bảng phần đã có/chưa có/lỗi thực so với NT-07/HS-03; truy ra bằng chứng, không suy từ status Chưa làm.
2. Kiểm tra ảnh câu hỏi/đáp án qua nhập Forms, editor, copy đề, sửa/thu hồi nguồn, signed URL hết hạn, sai owner, reload và ngoại tuyến.
3. Hoàn thiện cache ảnh/adapter còn thiếu; bảo toàn cache theo owner/version, blob URL được thu hồi khi đóng phiên, không cache token/credential hoặc lộ ảnh tài khoản cũ.
4. Nếu thiếu dọn ảnh preview: xây kiểm kê orphan/dry-run và test tham chiếu từ câu hỏi, options, snapshot, bản sao, preview đang sống. Không tự bật job xóa ảnh thật khi chưa có chính sách retention được chốt; báo câu hỏi riêng nếu cần.
5. Rà soát khả năng nhập Forms hiện tại chỉ bằng fixture hoặc nguồn đã được phép. Không nhập 34 Forms đang hoãn, không sinh lại PIN hay đoán lịch sử cũ.

Đạt khi: test ý nghĩa chứng minh sai quyền bị chặn, ảnh copy/snapshot vẫn dùng được sau thay nguồn, offline và đổi tài khoản đúng; có báo cáo closure NT-07/HS-03 và các phụ thuộc đủ/chưa đủ tiêu chí. Không tự đánh Hoàn tất toàn bộ GV/HS nếu còn chờ dữ liệu thật.

Báo cáo của bạn: plans/handoffs/deliveries/AGENT_A_MEDIA.md. Gửi contract hàm media/cache và patch ghép StudyClient cho D. Không tự deploy hoặc dọn Storage production.

---

Bạn triển khai đúng gói được giao bên dưới; trợ lý chính của chủ dự án chỉ REVIEW, không viết thay hoặc tự tích hợp. Chỉ làm đợt 1, không tự chuyển sang đợt kế tiếp.

Nguồn chuẩn: https://github.com/lienpv/ic3moslearning ; branch origin/codex/teacher-integration-20261221 ; BASE_SHA đợt 1 = 2662ea454dbe224344226ae8b2964c0759aebc81. Fetch rồi tạo nhánh/worktree riêng từ mốc này; không sửa chung checkout với agent khác. Nếu đã có worktree của bạn, kiểm tra sạch và đúng base trước; không reset/clean worktree người khác. Báo full BASE_SHA/HEAD_SHA khi bàn giao.

Đọc plans/2026-12-15-quyet-dinh-va-ra-soat.md, plans/2026-12-23-ngan-hang-de-quyet-dinh.md, plans/tracking/HISTORY_PURGE_TRACKER.md và kế hoạch gốc của gói. Quyết định mới/cấu trúc code hiện tại ưu tiên hơn đường dẫn/chữ ký cũ. Tài liệu có thể cũ: kiểm tra code/test và bằng chứng trước, không xây lại phần đã tồn tại.

Bất biến: giáo viên lienpv vẫn teacher, admin riêng; phiên học sinh/giáo viên tách biệt. PIN theo điểm danh hiện tại, số máy tùy chọn tại đăng nhập mặc định 0. Nộp sau 00:00 VN bị từ chối dù 1 giây; retry chỉ đọc kết quả đã commit. Bản sao đề riêng trước giao bài, ID/snapshot bất biến, không lộ đáp án/vùng đúng trước nộp. Giữ nguyên giao diện học sinh đã đối chiếu mẫu, chỉ thêm thành phần nghiệp vụ được chốt trong gói. Giáo viên full width và menu accordion hiện có.

Với A/B/C: không tự sửa các tệp ghép chung: app.ts, routes/studentQuiz.ts, shared/index.ts, shared/quiz.ts, studyClient.ts, lib/api.ts, StudentWorkspace.tsx, QuizPage.tsx, SubmittedReviewPage.tsx, HistoryDrawer.tsx, TeacherWorkspace.tsx, teacher-menu.ts, SettingsPage.tsx, ResultsPage.tsx. Tạo module/export/test riêng và báo cáo patch/contract cần ghép; agent D phụ trách ghép. A/B/C không đổi global tracker/JSON/workbook; chỉ ghi báo cáo gói mình. D sở hữu phần tích hợp và cập nhật tiến độ.

Không reset DB cloud, sửa migration đã áp, in secret/PIN/password/token ; chỉ D triển khai sau review đạt trong phạm vi đã được ủy quyền. DB tests chỉ tại loopback65425, nhưng D phải cấp slot vì nhiều nhánh không được cùng áp/reset schema. Không đổi guard hoặc dùng DB production để ép test xanh. Rules/UI/API mocks có thể chạy độc lập. Bắt lỗi thực rồi sửa và test lại; báo rõ DB/Chrome/Storage nào chưa chạy, không tính skip là đạt.

34 Forms, nguồn lịch sử cũ, lịch học bù riêng và chuyển lớp/trường vẫn pending; không tự nhập/xây thêm. Các trang trống chưa có đặc tả tiếp tục để trống. Nếu thiếu quyết định, ghi BLOCKED và hỏi chủ dự án một câu mỗi lần; tiếp tục phần không phụ thuộc câu trả lời.

Bàn giao: commit sạch trên nhánh riêng; báo BASE_SHA, HEAD_SHA, worktree, tệp/migration mới, lệnh và kết quả test, giới hạn, hướng ghép. Finding từ reviewer do chính bạn sửa. Không merge/force-push ngoài phạm vi đã được ủy quyền. A/B/C không deploy thay D; D làm theo quy trình release trong prompt của mình.
