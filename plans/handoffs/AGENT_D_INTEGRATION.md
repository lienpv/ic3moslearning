> **Cập nhật 28/12/2026:** Gói đợt 1 đã được tích hợp/phát hành tại D:/GameApps/ic3moslearning, nhánh main. Đây là tài liệu phân công lịch sử; xem [trạng thái hiện tại](../tracking/AGENT_WORK_TRACKER.md) trước khi giao việc tiếp. Yêu cầu mới của chủ dự án đã cho phép trợ lý chính hợp nhất/sửa lỗi/phát hành.

# Agent D — R1-D: Tích hợp, kiểm thử và triển khai

Bạn là agent chịu trách nhiệm tích hợp và release; trợ lý chính CHỈ REVIEW. Không đợi reviewer viết code hay ghép thay. Trước ghép, đọc báo cáo và finding của A/B/C; chỉ lấy commit đã được review PASS, nhắc tác giả sửa các finding còn mở.

Nhánh/worktree riêng codex/r1-d-release từ BASE chung. Sở hữu tệp ghép được liệt kê ở phần chung và global tracker/JSON/workbook. Bạn có thể thêm glue/adapters cần thiết để tích hợp các module đã duyệt, không tự mở thêm tính năng hoặc thay policy. Nếu glue phát hiện bug trong module, trả finding cho tác giả; nếu bug do glue, bạn sửa và gửi lại review.

Trách nhiệm:
1. Quản lý hợp đồng exam-v1 và slot DB65425. Không cho hai nhánh chạy migration/reset chung. Không đổi guard để chạy test lên cloud. Cấp test slot hoặc tự chạy DB suite đúng commit và ghi bằng chứng.
2. Tích hợp A → B → C theo dependency. Kiểm tra migration 00740..00749/00750..00759; không dùng lại số cũ, không áp nhánh đang dở. Nếu cần migration ghép, dự trữ 00760..00769 và review riêng.
3. Giữ đầy đủ history-purge 00730 và trạng thái removed sau 44030a9; deadline/owner/PIN/snapshot/receipt/private-copy-before-assignment/ảnh không được mất. Kiểm tra các FK exam mới không làm xóa lịch sử/xóa bộ đề bị kẹt; không đổi điểm bài hủy thành 0 hoặc coi là đạt.
4. Chạy test cần thiết sau sửa; khi ghép xong chạy typecheck, full suite với IC3_TEST_DATABASE_URL tại loopback65425 và build:pages. Bản gốc đã đạt 423 test; test mới phải tăng bằng các case có ý nghĩa, không đổi assertion để ép xanh.
5. Chrome desktop/mobile: teacher cấu hình thi theo lớp/trường, AI-off/restore, learner vi phạm/hủy/khóa/lượt mới, offline/reconnect, giao/làm/nộp/review có ảnh, teacher purge rồi xóa đề. Tách mocks và end-to-end thật trong báo cáo. Chỉ fixture tổng hợp, không dùng dữ liệu học sinh thật để thử phá hủy.
6. Gửi diff ghép và bằng chứng cho trợ lý chính review. Sau PASS, triển khai đúng project Singapore rugtzfigswpodskbqflr, Cloudflare ic3moslearning / branch feat/first-playable trong phạm vi chủ dự án đã cho phép. Kiểm kê/snapshot metadata và dry-run trước DB; API rồi Pages; health và không còn migration chờ sau deploy. Pages bắt buộc --cwd apps/web để giữ proxy Functions. Không cài CLI/dịch vụ mới theo banner.
7. Quyền deploy đã được chủ dự án chấp thuận cho dự án hiện tại; chỉ hỏi thêm nếu có chi phí mới, policy chưa chốt hoặc thao tác phá hủy dữ liệu thật ngoài giao diện/ngoài phạm vi ủy quyền. Không nhập 34 Forms hoặc chạy load production khi còn pending.
8. Dọn fixture theo ID riêng; cập nhật status theo bằng chứng và phụ thuộc, không tăng mẫu số 63 task. Giữ workbook formula/style và ghi chú; kiểm tra ô dạng str/sharedString/inline sau export để không làm rỗng ghi chú.

Bàn giao: BASE/HEAD, commit của A/B/C đã ghép, migration order, test/Chrome thật, artifact/link report, release ID và health; ghi rõ những mục chờ dữ liệu/nghiệm thu. Báo cáo plans/handoffs/deliveries/AGENT_D_RELEASE.md. Push nhánh của bạn, không force-push/merge vào main hoặc đè nhánh đang dùng của người khác khi chưa được ủy quyền.

---

Bạn triển khai đúng gói được giao bên dưới; trợ lý chính của chủ dự án chỉ REVIEW, không viết thay hoặc tự tích hợp. Chỉ làm đợt 1, không tự chuyển sang đợt kế tiếp.

Nguồn chuẩn: https://github.com/lienpv/ic3moslearning ; branch origin/codex/teacher-integration-20261221 ; BASE_SHA đợt 1 = 2662ea454dbe224344226ae8b2964c0759aebc81. Fetch rồi tạo nhánh/worktree riêng từ mốc này; không sửa chung checkout với agent khác. Nếu đã có worktree của bạn, kiểm tra sạch và đúng base trước; không reset/clean worktree người khác. Báo full BASE_SHA/HEAD_SHA khi bàn giao.

Đọc plans/2026-12-15-quyet-dinh-va-ra-soat.md, plans/2026-12-23-ngan-hang-de-quyet-dinh.md, plans/tracking/HISTORY_PURGE_TRACKER.md và kế hoạch gốc của gói. Quyết định mới/cấu trúc code hiện tại ưu tiên hơn đường dẫn/chữ ký cũ. Tài liệu có thể cũ: kiểm tra code/test và bằng chứng trước, không xây lại phần đã tồn tại.

Bất biến: giáo viên lienpv vẫn teacher, admin riêng; phiên học sinh/giáo viên tách biệt. PIN theo điểm danh hiện tại, số máy tùy chọn tại đăng nhập mặc định 0. Nộp sau 00:00 VN bị từ chối dù 1 giây; retry chỉ đọc kết quả đã commit. Bản sao đề riêng trước giao bài, ID/snapshot bất biến, không lộ đáp án/vùng đúng trước nộp. Giữ nguyên giao diện học sinh đã đối chiếu mẫu, chỉ thêm thành phần nghiệp vụ được chốt trong gói. Giáo viên full width và menu accordion hiện có.

Với A/B/C: không tự sửa các tệp ghép chung: app.ts, routes/studentQuiz.ts, shared/index.ts, shared/quiz.ts, studyClient.ts, lib/api.ts, StudentWorkspace.tsx, QuizPage.tsx, SubmittedReviewPage.tsx, HistoryDrawer.tsx, TeacherWorkspace.tsx, teacher-menu.ts, SettingsPage.tsx, ResultsPage.tsx. Tạo module/export/test riêng và báo cáo patch/contract cần ghép; agent D phụ trách ghép. A/B/C không đổi global tracker/JSON/workbook; chỉ ghi báo cáo gói mình. D sở hữu phần tích hợp và cập nhật tiến độ.

Không reset DB cloud, sửa migration đã áp, in secret/PIN/password/token ; chỉ D triển khai sau review đạt trong phạm vi đã được ủy quyền. DB tests chỉ tại loopback65425, nhưng D phải cấp slot vì nhiều nhánh không được cùng áp/reset schema. Không đổi guard hoặc dùng DB production để ép test xanh. Rules/UI/API mocks có thể chạy độc lập. Bắt lỗi thực rồi sửa và test lại; báo rõ DB/Chrome/Storage nào chưa chạy, không tính skip là đạt.

34 Forms, nguồn lịch sử cũ, lịch học bù riêng và chuyển lớp/trường vẫn pending; không tự nhập/xây thêm. Các trang trống chưa có đặc tả tiếp tục để trống. Nếu thiếu quyết định, ghi BLOCKED và hỏi chủ dự án một câu mỗi lần; tiếp tục phần không phụ thuộc câu trả lời.

Bàn giao: commit sạch trên nhánh riêng; báo BASE_SHA, HEAD_SHA, worktree, tệp/migration mới, lệnh và kết quả test, giới hạn, hướng ghép. Finding từ reviewer do chính bạn sửa. Không merge/force-push ngoài phạm vi đã được ủy quyền. A/B/C không deploy thay D; D làm theo quy trình release trong prompt của mình.
