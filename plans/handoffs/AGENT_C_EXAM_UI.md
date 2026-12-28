> **Cập nhật 28/12/2026:** Gói đợt 1 đã được tích hợp/phát hành tại D:/GameApps/ic3moslearning, nhánh main. Đây là tài liệu phân công lịch sử; xem [trạng thái hiện tại](../tracking/AGENT_WORK_TRACKER.md) trước khi giao việc tiếp. Yêu cầu mới của chủ dự án đã cho phép trợ lý chính hợp nhất/sửa lỗi/phát hành.

# Agent C — R1-C: Giao diện chế độ thi

Mục tiêu: THI-04..07 theo kế hoạch6, nối hợp đồng exam-v1 của B sau review. Khi B đang chuẩn bị backend, bạn làm component/hook/tests với mock hợp đồng; không tự phát minh chữ ký API hoặc mặc định server cho phép.

Sở hữu: các module mới ExamGuard/ExamOverlay/examClient/useExamRuntime, trang/component ExamSettings và ExamViolations, test/CSS của gói. Không tạo migration. Không sửa trực tiếp QuizPage, StudyClient, HistoryDrawer, StudentWorkspace, SettingsPage, ResultsPage, TeacherWorkspace/menu hoặc shared quiz/index; bàn giao adapter và patch ghép cho D.

Công việc:
- Hạn chế chỉ khi policy thi hiệu lực; guard có dedupe client 1,5 giây nhưng server vẫn là thẩm quyền. Không bật che chắn trong ôn tập hoặc chặn selector trái quyết định UI hiện hành.
- Lớp phủ trắng kín khi vi phạm; đếm Em đã hiểu chỉ khi trang đang hiển thị. Khóa/toàn màn hình theo cấu hình đã chốt, thời gian dựa now server. Không cam kết ngăn tuyệt đối Google Lens/công cụ ngoài trình duyệt.
- Hiển thị redo/lock/close, lượt Bị hủy không có điểm/tick đạt; mở khóa và đổi mode phản hồi theo contract, không lấy đáp án từ lượt cancelled sang lượt mới.
- Dùng chỗ Chế độ thi/Ôn tập đang có để mở rộng cấu hình, giữ scope trường/lớp và trạng thái AI hiệu lực. Giáo viên xem nhật ký và xác nhận mở khóa đúng học sinh/lượt; dùng modal hiện có, không native alert/confirm.
- Khi bật thi, nội dung gợi ý/AI đang hiển thị phải đóng/ẩn; phối hợp qua hook, không sửa engine AI chưa được giao. Tắt thi phải khôi phục preference đúng.
- Giữ UI học sinh theo mẫu đã được chốt, full screen desktop bottom-right/mobile ẩn; teacher full width, menu một nhóm mở. Không thêm banner/tính năng ngoài quy tắc đã chốt.

Đạt khi: tests events/timer/visibility/fullscreen/unlock/mode chuyển đổi, không gắn listener lặp sau unmount; Chrome desktop/mobile trên fixture/mocks của riêng gói; tài liệu ghép liệt kê props/hook, error codes và tệp lõi D cần nối. Chưa có backend thật thì ghi rõ mock, không tuyên bố E2E đạt.

Báo cáo: plans/handoffs/deliveries/AGENT_C_EXAM_UI.md. Không tự deploy hoặc đổi global tracker.

---

Bạn triển khai đúng gói được giao bên dưới; trợ lý chính của chủ dự án chỉ REVIEW, không viết thay hoặc tự tích hợp. Chỉ làm đợt 1, không tự chuyển sang đợt kế tiếp.

Nguồn chuẩn: https://github.com/lienpv/ic3moslearning ; branch origin/codex/teacher-integration-20261221 ; BASE_SHA đợt 1 = 2662ea454dbe224344226ae8b2964c0759aebc81. Fetch rồi tạo nhánh/worktree riêng từ mốc này; không sửa chung checkout với agent khác. Nếu đã có worktree của bạn, kiểm tra sạch và đúng base trước; không reset/clean worktree người khác. Báo full BASE_SHA/HEAD_SHA khi bàn giao.

Đọc plans/2026-12-15-quyet-dinh-va-ra-soat.md, plans/2026-12-23-ngan-hang-de-quyet-dinh.md, plans/tracking/HISTORY_PURGE_TRACKER.md và kế hoạch gốc của gói. Quyết định mới/cấu trúc code hiện tại ưu tiên hơn đường dẫn/chữ ký cũ. Tài liệu có thể cũ: kiểm tra code/test và bằng chứng trước, không xây lại phần đã tồn tại.

Bất biến: giáo viên lienpv vẫn teacher, admin riêng; phiên học sinh/giáo viên tách biệt. PIN theo điểm danh hiện tại, số máy tùy chọn tại đăng nhập mặc định 0. Nộp sau 00:00 VN bị từ chối dù 1 giây; retry chỉ đọc kết quả đã commit. Bản sao đề riêng trước giao bài, ID/snapshot bất biến, không lộ đáp án/vùng đúng trước nộp. Giữ nguyên giao diện học sinh đã đối chiếu mẫu, chỉ thêm thành phần nghiệp vụ được chốt trong gói. Giáo viên full width và menu accordion hiện có.

Với A/B/C: không tự sửa các tệp ghép chung: app.ts, routes/studentQuiz.ts, shared/index.ts, shared/quiz.ts, studyClient.ts, lib/api.ts, StudentWorkspace.tsx, QuizPage.tsx, SubmittedReviewPage.tsx, HistoryDrawer.tsx, TeacherWorkspace.tsx, teacher-menu.ts, SettingsPage.tsx, ResultsPage.tsx. Tạo module/export/test riêng và báo cáo patch/contract cần ghép; agent D phụ trách ghép. A/B/C không đổi global tracker/JSON/workbook; chỉ ghi báo cáo gói mình. D sở hữu phần tích hợp và cập nhật tiến độ.

Không reset DB cloud, sửa migration đã áp, in secret/PIN/password/token ; chỉ D triển khai sau review đạt trong phạm vi đã được ủy quyền. DB tests chỉ tại loopback65425, nhưng D phải cấp slot vì nhiều nhánh không được cùng áp/reset schema. Không đổi guard hoặc dùng DB production để ép test xanh. Rules/UI/API mocks có thể chạy độc lập. Bắt lỗi thực rồi sửa và test lại; báo rõ DB/Chrome/Storage nào chưa chạy, không tính skip là đạt.

34 Forms, nguồn lịch sử cũ, lịch học bù riêng và chuyển lớp/trường vẫn pending; không tự nhập/xây thêm. Các trang trống chưa có đặc tả tiếp tục để trống. Nếu thiếu quyết định, ghi BLOCKED và hỏi chủ dự án một câu mỗi lần; tiếp tục phần không phụ thuộc câu trả lời.

Bàn giao: commit sạch trên nhánh riêng; báo BASE_SHA, HEAD_SHA, worktree, tệp/migration mới, lệnh và kết quả test, giới hạn, hướng ghép. Finding từ reviewer do chính bạn sửa. Không merge/force-push ngoài phạm vi đã được ủy quyền. A/B/C không deploy thay D; D làm theo quy trình release trong prompt của mình.
