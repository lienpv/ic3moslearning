> **Cập nhật 28/12/2026:** Gói đợt 1 đã được tích hợp/phát hành tại D:/GameApps/ic3moslearning, nhánh main. Đây là tài liệu phân công lịch sử; xem [trạng thái hiện tại](../tracking/AGENT_WORK_TRACKER.md) trước khi giao việc tiếp. Yêu cầu mới của chủ dự án đã cho phép trợ lý chính hợp nhất/sửa lỗi/phát hành.

# Agent B — R1-B: Backend chế độ thi

Mục tiêu: THI-01..03, server là nơi quyết định vi phạm/hủy/lượt mới. Đọc kế hoạch6 và code settings hiện tại. Hiện đã có /api/teacher/settings, /api/student/runtime-config cùng ưu tiên cấu hình trường/lớp, thi tự tắt AI; không tạo một nguồn on/off thứ hai mâu thuẫn.

Bàn giao đầu tiên: commit plans/handoffs/contracts/exam-v1.md, nêu DTO, error code, route, effective school/class policy và các callback/field phía UI. Review hợp đồng trước khi C nối client. Không phân loại lỗi bằng so khớp câu thông báo tiếng Việt.

Sở hữu: module exam mới ở supabase/functions/api/lib, routes/studentExam.ts, routes/teacherExam.ts, test rules/API/DB và DTO exam riêng trong shared. Migration 20261215000750..00759. Không sửa app.ts/shared quiz/index/studentQuiz.ts hoặc lõi client; cung cấp patch ghép bắt buộc cho D. Thay đổi RPC bằng migration mới phải giữ khóa history của 00730, deadline, receipt/snapshot và quyền hiện có.

Công việc:
- Quy tắc clamp max 1–20, lock 1–120 phút, redo/lock/close; dedupe eventId và khoảng 1,5 giây ở server; đúng attempt, owner, class, topic, ngày và trạng thái.
- Vi phạm đủ ngưỡng hủy đúng lượt trong một transaction; score/passed null, không đếm đạt hoặc báo điểm 0 thay bị hủy. Lượt đã done/cancelled/expired không bị hủy lại hoặc tác động lượt mới.
- Submit/violation đồng thời, hai tab báo vi phạm, replay event, giáo viên mở khóa/tắt thi: không resurrect lượt cancelled. Lượt mới ID/seed mới và đáp án trống; không gia hạn qua ngày.
- Trường hoặc lớp đang thi thì AI bị chặn ngay ở API; tắt thi khôi phục cấu hình trước đó. Dùng policy hiện có, không chỉ khóa công tắc client.
- Xác định tương thích các FK/trạng thái mới với xóa lịch sử vừa triển khai: không làm purge bị lỗi FK hoặc ảnh hưởng test khác. Nếu cần cập nhật thống kê/cảnh báo xóa lịch sử cho dữ liệu exam mới, trình bày rõ trong contract, không âm thầm bỏ bảo vệ hay chặn một chức năng đang hoạt động.

Đạt khi: có test race/role/expiry/dedupe, không lộ đáp án, kế thừa đúng school/class và đủ patch tích hợp cho start/submit/results/history. Không coi việc có công tắc thi sẵn là đã có chống vi phạm. Không gọi AI thật hoặc triển khai production.

Báo cáo: plans/handoffs/deliveries/AGENT_B_EXAM_API.md; ghi phần DB cần D cấp slot/chạy. Hợp đồng v1 phải rõ trước phần UI C.

---

Bạn triển khai đúng gói được giao bên dưới; trợ lý chính của chủ dự án chỉ REVIEW, không viết thay hoặc tự tích hợp. Chỉ làm đợt 1, không tự chuyển sang đợt kế tiếp.

Nguồn chuẩn: https://github.com/lienpv/ic3moslearning ; branch origin/codex/teacher-integration-20261221 ; BASE_SHA đợt 1 = 2662ea454dbe224344226ae8b2964c0759aebc81. Fetch rồi tạo nhánh/worktree riêng từ mốc này; không sửa chung checkout với agent khác. Nếu đã có worktree của bạn, kiểm tra sạch và đúng base trước; không reset/clean worktree người khác. Báo full BASE_SHA/HEAD_SHA khi bàn giao.

Đọc plans/2026-12-15-quyet-dinh-va-ra-soat.md, plans/2026-12-23-ngan-hang-de-quyet-dinh.md, plans/tracking/HISTORY_PURGE_TRACKER.md và kế hoạch gốc của gói. Quyết định mới/cấu trúc code hiện tại ưu tiên hơn đường dẫn/chữ ký cũ. Tài liệu có thể cũ: kiểm tra code/test và bằng chứng trước, không xây lại phần đã tồn tại.

Bất biến: giáo viên lienpv vẫn teacher, admin riêng; phiên học sinh/giáo viên tách biệt. PIN theo điểm danh hiện tại, số máy tùy chọn tại đăng nhập mặc định 0. Nộp sau 00:00 VN bị từ chối dù 1 giây; retry chỉ đọc kết quả đã commit. Bản sao đề riêng trước giao bài, ID/snapshot bất biến, không lộ đáp án/vùng đúng trước nộp. Giữ nguyên giao diện học sinh đã đối chiếu mẫu, chỉ thêm thành phần nghiệp vụ được chốt trong gói. Giáo viên full width và menu accordion hiện có.

Với A/B/C: không tự sửa các tệp ghép chung: app.ts, routes/studentQuiz.ts, shared/index.ts, shared/quiz.ts, studyClient.ts, lib/api.ts, StudentWorkspace.tsx, QuizPage.tsx, SubmittedReviewPage.tsx, HistoryDrawer.tsx, TeacherWorkspace.tsx, teacher-menu.ts, SettingsPage.tsx, ResultsPage.tsx. Tạo module/export/test riêng và báo cáo patch/contract cần ghép; agent D phụ trách ghép. A/B/C không đổi global tracker/JSON/workbook; chỉ ghi báo cáo gói mình. D sở hữu phần tích hợp và cập nhật tiến độ.

Không reset DB cloud, sửa migration đã áp, in secret/PIN/password/token ; chỉ D triển khai sau review đạt trong phạm vi đã được ủy quyền. DB tests chỉ tại loopback65425, nhưng D phải cấp slot vì nhiều nhánh không được cùng áp/reset schema. Không đổi guard hoặc dùng DB production để ép test xanh. Rules/UI/API mocks có thể chạy độc lập. Bắt lỗi thực rồi sửa và test lại; báo rõ DB/Chrome/Storage nào chưa chạy, không tính skip là đạt.

34 Forms, nguồn lịch sử cũ, lịch học bù riêng và chuyển lớp/trường vẫn pending; không tự nhập/xây thêm. Các trang trống chưa có đặc tả tiếp tục để trống. Nếu thiếu quyết định, ghi BLOCKED và hỏi chủ dự án một câu mỗi lần; tiếp tục phần không phụ thuộc câu trả lời.

Bàn giao: commit sạch trên nhánh riêng; báo BASE_SHA, HEAD_SHA, worktree, tệp/migration mới, lệnh và kết quả test, giới hạn, hướng ghép. Finding từ reviewer do chính bạn sửa. Không merge/force-push ngoài phạm vi đã được ủy quyền. A/B/C không deploy thay D; D làm theo quy trình release trong prompt của mình.
