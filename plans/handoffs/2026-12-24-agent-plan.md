> **Cập nhật 28/12/2026:** Gói đợt 1 đã được tích hợp/phát hành tại D:/GameApps/ic3moslearning, nhánh main. Đây là tài liệu phân công lịch sử; xem [trạng thái hiện tại](../tracking/AGENT_WORK_TRACKER.md) trước khi giao việc tiếp. Yêu cầu mới của chủ dự án đã cho phép trợ lý chính hợp nhất/sửa lỗi/phát hành.

# Phân công agent sau LS-01..03 — 24/12/2026

Chủ dự án yêu cầu hoàn tất task hiện tại rồi chuyển trợ lý chính sang **chỉ review code**. LS-01..03 đã hoàn tất online, Pages 45f6a8e1, migration 00730, 423/423 test và Chrome thật đạt. Mã/báo cáo đã push; mốc nguồn cho đợt 1 là `2662ea454dbe224344226ae8b2964c0759aebc81` trên `origin/codex/teacher-integration-20261221`.

## Đợt 1 — giao ngay

| Agent | Gói | Phạm vi | Thời điểm bắt đầu | Đầu ra cho review |
|---|---|---|---|---|
| A | R1-A: Ảnh, cache và đóng phần nghiệm thu còn thiếu | NT-07/HS-03; rà soát bằng chứng HS-08..10/GV-03..04, không viết lại phần đã có | Ngay | Commit + test ảnh/quyền/offline + đối chiếu task đủ/chưa đủ tiêu chí |
| B | R1-B: Backend chế độ thi | THI-01..03; tương thích cấu hình trường/lớp, deadline, purge lịch sử và AI-off | Ngay; bàn giao hợp đồng API trước | Hợp đồng v1, migration 00750..00759, API/RPC và test quyền/race |
| C | R1-C: Giao diện chế độ thi | THI-04..07; guard/cảnh báo, cấu hình, nhật ký/mở khóa theo mẫu đã chốt | Làm component/mocks sau hợp đồng v1 của B | Component/hook/client riêng + test + hướng dẫn ghép, không sửa tệp ghép chung |
| D | R1-D: Tích hợp, kiểm thử và triển khai | Ghép commit A/B/C đã review; sở hữu tệp ghép, DB thử, bảng tiến độ và release | Chuẩn bị nhánh/slot DB ngay; ghép sau review PASS | Commit tích hợp, full-suite/Chrome, báo cáo và bản online sau review |
| Trợ lý chính | R: Review | Đọc diff/kiểm chứng, chỉ ra lỗi, đánh giá hợp đồng và kết quả | Theo từng bàn giao | PASS / NEEDS_FIX / BLOCKED; không tự viết thay, merge hay deploy |

Mặc định dùng **3 agent A/B/C**. Agent đã hoàn thành và được review sẽ chuyển sang vai trò **D tích hợp** trên nhánh/worktree khác; có thể tách D thành agent riêng nếu có nguồn lực. Không để quá ba agent cùng sửa code một lúc. Khi một agent kiêm D, có thể điều phối slot DB/hợp đồng từ đầu nhưng chỉ ghép code sau khi phần phát triển của mình đã được review.

Prompt có thể gửi riêng: [A](AGENT_A_STORAGE.md), [B](AGENT_B_EXAM_API.md), [C](AGENT_C_EXAM_UI.md), [D](AGENT_D_INTEGRATION.md).

## Điều phối để không sửa đè

- Mỗi agent một worktree/nhánh từ cùng BASE_SHA; không cùng sửa checkout hiện tại hay checkout D:\GameApps\ic3moslearning đang có công việc khác. Không reset/clean/force-push worktree của người khác.
- Nhánh gợi ý: `codex/r1-a-media`, `codex/r1-b-exam-api`, `codex/r1-c-exam-ui`, `codex/r1-d-release`, thêm hậu tố ngày nếu trùng.
- A/B/C chỉ sở hữu module trong prompt. **D sở hữu các tệp ghép**: `supabase/functions/api/app.ts`, `supabase/functions/api/routes/studentQuiz.ts`, `packages/shared/src/index.ts`, `packages/shared/src/quiz.ts`, `apps/web/src/lib/studyClient.ts`, `apps/web/src/lib/api.ts`, `StudentWorkspace.tsx`, `QuizPage.tsx`, `SubmittedReviewPage.tsx`, `HistoryDrawer.tsx`, `TeacherWorkspace.tsx`, `teacher-menu.ts`, `SettingsPage.tsx`, `ResultsPage.tsx`. A/B/C gửi contract và patch ghép trong báo cáo riêng, không cùng sửa các tệp này.
- A sở hữu bổ sung cho `images.ts`, `forms/media.ts`, `PrivateQuizImage.tsx`, cache ảnh trong module riêng. B sở hữu module exam backend/RPC. C sở hữu module exam UI/hook/client mới. Nếu phải sửa tệp ngoài ranh giới, ghi đề nghị để D thực hiện.
- Giữ nguyên migration đã áp. Dải **00740..00749 cho A**, **00750..00759 cho B**; C không tạo migration. Các số migration trong kế hoạch cũ đã bị sử dụng cho ngân hàng đề, tuyệt đối không dùng lại. D rà dependency và dry-run trước khi ghép.
- DB integration hiện bị guard cố định tại **127.0.0.1:65425**. Không để các nhánh cùng áp/reset schema trên DB này. **D cấp slot và chạy migration/DB tests tuần tự**; A/B/C vẫn chạy rules/UI/API mocks độc lập. Không đổi guard sang DB thật để cho test chạy.
- Toàn bộ dữ liệu thật ở Supabase Singapore hiện tại; không tạo staging hoặc dịch vụ tính phí. Không reset DB cloud. Fixture online chỉ do D chạy, có ID riêng và cleanup đúng phạm vi.
- Dải migration ghép đợt 1: 00760..00769; đợt 2: A 00770..00779, B 00780..00799, D 00800..00809. Không thêm migration có số thấp hơn bản đã áp trên remote hoặc dùng --include-all để né thứ tự; D cấp lại dải khi baseline đã tiến lên. Dải dự trữ không bắt buộc tạo migration trống.
- B bàn giao `plans/handoffs/contracts/exam-v1.md` bằng commit đầu tiên. Review hợp đồng trước khi C nối client. Không tạo nguồn cấu hình exam/AI mới mâu thuẫn `/api/teacher/settings` và `/api/student/runtime-config` hiện có.
- D giữ workbook/JSON/global tracker; A/B/C chỉ ghi báo cáo của mình dưới `plans/handoffs/deliveries/`. Không tranh nhau đổi số tổng tiến độ.

## Những phần giữ ngoài đợt này

- **34 Forms còn lại đang hoãn nhập**; không tự chạy nhập hàng loạt. Sau thao tác đã xác nhận của lienpv lúc 09:24, Test 1 đã được xóa; kiểm kê lúc hoàn tất còn 35 đề metadata và không còn câu hỏi/bài nộp cũ. Muốn chạy nội dung thật cần chủ dự án nhập/tạo lại hoặc gỡ pending Forms. Fixture local vẫn đủ để phát triển và kiểm thử.
- Nguồn lịch sử cũ chưa đủ và cách quy đổi ngưỡng cũ còn cần đối chiếu: không bịa ánh xạ hoặc số điểm.
- Lịch học bù theo lịch riêng, chuyển lớp/chuyển trường tiếp tục pending. Vẫn giữ đánh dấu buổi học bù trong Điểm danh và tính số tiết đã được chốt; không xóa chức năng hiện có.
- Trường/Trung tâm và Đăng nhập & Phân quyền còn trang trống theo quyết định trước; không tự thiết kế thêm nghiệp vụ trong đợt thi.
- Không giao lại Điểm danh/TKB/thống kê cho một agent mới khi chưa đối chiếu công việc của agent đang phụ trách. Có mã và test hiện hành dù nhiều dòng tracker cũ chưa cập nhật; audit trước, không làm lại từ đầu.

## Đợt 2 — sau khi đợt 1 review đạt

| Agent tái sử dụng | Gói | Phạm vi |
|---|---|---|
| A | R2-A: Câu bấm hình | AI-01..03: nhập vùng, chấm, trả lời/xem lại và vẽ vùng; dùng module riêng, D ghép renderer/editor. Migration 00770..00779. |
| B | R2-B: AI backend | AI-04..05: lời giải gắn contentHash, Gemini adapter, lease/worker ngắn, quota/retry và API đọc chặn ngay khi thi. Migration 00780..00799. Chỉ gọi dịch vụ thật khi đã có cấu hình và quyền sử dụng; không cam kết quota/tên model cũ còn đúng. |
| C | R2-C: AI giao diện | AI-06..07: gợi ý ngắn, nút Xem chi tiết mở dialog có giải thích/đáp án; giáo viên tự chạy/tiếp tục/dừng. Không tự sinh AI khi học sinh mở bài. |
| D | R2-D: Ghép và nghiệm thu | Review pass rồi ghép, test bấm hình/thi tắt AI/khôi phục/offline; AI-08/09 chỉ nghiệm thu được khi có nguồn cũ/cấu hình thật tương ứng. |

Các gói đợt 2 chưa được coi là đã giao; cần mở prompt riêng theo trạng thái mới sau đợt 1, không để agent tự làm xuyên các đợt.

## Đợt 3 — chuẩn bị vận hành

- Một agent làm sao lưu và thử phục hồi **trên môi trường cô lập** (VH-02), không ghi đè production.
- Một agent làm công cụ đo tải 130 học sinh/hạn mức (VH-03); không load-test production hoặc phát sinh chi phí nếu chưa được phép.
- Một agent đối chiếu dữ liệu/chuẩn bị kịch bản 3 lớp (NT-09, DD-08, VH-04); nghiệm thu thật cần chủ dự án và dữ liệu đã được cho phép nhập. Không tính fixture là nghiệm thu dữ liệu cũ.

## Chu trình review mới

1. Agent gửi branch/worktree/BASE_SHA/HEAD_SHA, migration order, danh sách tệp, kiểm thử thực chạy và phần chưa kiểm chứng.
2. Trợ lý chính chỉ review và trả finding có mức độ, file/dòng, cách tái hiện và tiêu chí cần đạt.
3. **Chính agent tác giả sửa finding**, gửi commit bổ sung. Trợ lý chính không tự vá thay.
4. D chỉ ghép phạm vi đã PASS, chạy kiểm thử tích hợp và gửi diff ghép để review. Không coi test mocks là kiểm chứng DB/Storage/Chrome thật.
5. D triển khai trong phạm vi đã được chủ dự án ủy quyền sau review đạt, cập nhật bằng chứng/tracker. Chỉ hỏi thêm nếu đổi chính sách chưa chốt, thêm chi phí hoặc thao tác phá hủy dữ liệu thật ngoài giao diện đã xác nhận.

Bảng giao/nhận cập nhật tại [AGENT_WORK_TRACKER](../tracking/AGENT_WORK_TRACKER.md).
