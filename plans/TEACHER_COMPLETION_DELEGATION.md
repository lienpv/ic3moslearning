# Phân công hoàn thiện phần giáo viên — 21/12/2026

Nguồn bắt buộc: GitHub lienpv/ic3moslearning, commit **095c9c417c19cf6e8c1557e9a26989eb64deac96**, nhánh `codex/student-ui-20261218`. Checkout D: có thay đổi riêng và không phải nguồn phát hành. Mỗi agent dùng nhánh/worktree riêng từ commit này; không reset, checkout đè hoặc deploy checkout D:. Chủ dự án giao từng gói cho agent khác; không tự sinh thêm agent để làm trùng gói.

## Phân công

| Gói | Người làm | Task | Kết quả |
|---|---|---|---|
| Chính | Agent chính hiện tại | GV-04/UI GV-03, rà soát GV-01/02/05–10 và tích hợp | Màn Bộ đề/soạn câu hỏi theo prototype, nối các API, sửa luồng còn thiếu, review và nghiệm thu chung |
| A | Agent khác 1 | GV-03 | API/RPC quản lý bộ đề, câu hỏi, sao chép, đổi thứ tự; bảo vệ kho chung và snapshot |
| B | Agent khác 2 | NT-07 và phần ảnh của GV-03/04, HS-03 | Tải ảnh lên/đọc ảnh đúng quyền, ảnh trong đề và lựa chọn, cache theo chủ bài; mở được đề có ảnh an toàn |
| C | Agent khác 3 | DD-01/03–07 phần thường, nối nguồn GV-09/10 | Điểm danh thường, nghỉ/học lại/bổ sung, thời khóa biểu/giờ ra vào; nguồn thống kê đúng |

Không đánh hoàn tất cả mã task nếu mới đủ một phần. Phạm vi lịch học bù PEND-01, chuyển lớp/trường PEND-02 và nhập lịch sử cũ vẫn hoãn; 34 Forms không tự nhập. Chế độ thi/AI là nhóm riêng của Plan5/6, chưa gộp âm thầm vào gói này.

## Agent chính

- Làm UI Bộ đề ngay trong chức năng hiện hành; thêm/tên/xóa/copy, vào danh sách câu hỏi, soạn MC/CB/Grid, đáp án/điểm và Bắt buộc. Bám prototype `C:/Users/HI/AI Projects/ic3learning/wireframes/next-ui/prototype.html`, không đổi phong cách hoặc thêm chức năng ngoài plan.
- Sở hữu `TeacherWorkspace.tsx`, `app.ts` đăng ký routes, `_shared/db.ts` mã lỗi, `packages/shared/src/index.ts`, tracker Excel, TASK_TRACKER/HANDOFF và checkpoint tích hợp. Các agent chỉ ghi rõ điểm nối cần thêm, không sửa các tệp này.
- Chỉ agent chính nối menu, routes chung, cập nhật workbook, tổng hợp trạng thái. Có thể sửa các lỗi nhỏ hiện hữu của màn giáo viên cùng đợt nhưng phải ghi bằng chứng.
- Gom một lượt full tests/typecheck/build, Chrome desktop/mobile và teacher→student/offline; một fresh review cuối và xử lý các finding có ảnh hưởng. Tích hợp từ commit đã kiểm chứng; không chỉ tin báo cáo xong.

## Gói A — API bộ đề/câu hỏi

Đọc Plan4 Tasks3–4 và mã/schema hiện tại trước khi làm. Không tạo lại bảng/cột đã có. Dùng `supabase/migrations/20261215000500_teacher_content.sql`; module mới `routes/topics.ts`, `routes/questions.ts`, shared types `packages/shared/src/teacherContent.ts` và validator riêng. Có thể thêm helper/test riêng. Không làm UI, Storage hay điểm danh.

- Tạo/đổi tên/xóa bộ đề riêng; đổi tên nhóm chủ đề trong cùng khối; usage; copy kho chung hoặc bộ đề của mình sang bản riêng. Shared chỉ xem/copy, không sửa/xóa qua API trực tiếp. Giáo viên không đọc/sửa private của người khác.
- GET/POST `/api/teacher/topics`; PUT/DELETE `/api/teacher/topics/:id`; POST `/api/teacher/topics/rename-chude`; GET `/:id/usage`; POST `/:id/copy`; GET/POST `/:id/questions`; PUT/DELETE `/api/teacher/questions/:id`; PUT `/:id/questions/order` theo Plan4. Trường body `khoi/chude/test`; trả topic theo `TeacherTopic` hiện hành (`grade/subject/title/...`). Ghi rõ response trong shared types để UI dùng.
- QuestionInput theo Plan4: MC1 đáp án, CB>=1 không trùng,2–8 lựa chọn; Grid đủ dòng/cột/đáp án/điểm từng dòng, không cho lưu dở kể cả required=false. Tạo mặc định required=true, update bỏ required thì giữ cũ; copy giữ false và vị trí. Đáp án và điểm validate cả máy chủ/transaction.
- Chỉnh nội dung làm đề về trạng thái chờ kiểm tra; không đổi snapshot/kết quả/lượt đã bắt đầu. Xóa đề có bài nộp bị chặn; với lịch sử version/attempt khác phải bảo toàn FK và bài đang làm, không cascade hủy âm thầm. Xử lý assignments/items/reports nhất quán khi bỏ topic, tránh nhiệm vụ rỗng tự báo hoàn thành.
- Tạo/copy có requestId/receipt chống nhân đôi khi mất phản hồi; update/order có version/etag hoặc cơ chế phát hiện xung đột. Không tự chọn kiểu ghi đè mất thay đổi.
- Ảnh lưu đường dẫn ổn định, không lưu signed URL/URL tùy ý. Phụ thuộc hàm media của gói B; thống nhất hợp đồng dưới đây trước khi tích hợp.
- Test quyền, required, MC/CB/Grid, reorder đủ đúng tập, copy không đổi bản gốc, retry, concurrent edit, snapshot cũ, delete usage và RPC service-only. Viết test DB để agent chính chạy trên schema tích hợp; không reset DB dùng chung.

## Gói B — Ảnh

Đọc Plan0/Plan1 NT-07 và source Forms đang dùng `ic3-quiz-media` private. Migration mới `20261215000400_teacher_media.sql`; module mới `routes/images.ts`/helper media; được sửa `forms/source.ts`, grading readiness, student quiz/media/client/storage và test liên quan. Không sửa UI giáo viên/TeacherWorkspace hoặc quản lý topic/question của gói A.

- POST `/api/teacher/images` multipart một ảnh <=2MB PNG/JPEG/WebP/GIF; xác thực giáo viên, kiểm tra dữ liệu/MIME thực, lưu object hash để dùng lại, không ghi ổ đĩa Edge. Giữ tương thích ảnh Forms hiện có (giới hạn5MB); không giảm bucket làm hỏng dữ liệu cũ.
- Trả `{path}` ổn định; GET `/api/teacher/images?path=...` trả `{url}` signed ngắn hạn sau kiểm tra quyền. Không mở public bucket. Tệp của mình chưa gắn câu vẫn preview được; bản sao dùng lại object của câu nguồn hợp lệ. Người khác không đọc path private chỉ vì biết URL/path.
- Cung cấp `public.teacher_media_allowed(p_actor_id uuid,p_path text) returns boolean` (internal/service-only), chấp nhận null và kiểm tra own upload hoặc ảnh tham chiếu từ câu/bộ đề được phép xem/copy. Gói A gọi khi lưu path; phải chặn path lạ/URL/ảnh riêng không được phép. Nếu cần hợp đồng khác, thông báo rõ trước khi sửa, không âm thầm đặt tên khác.
- Ảnh câu hỏi/lựa chọn phải xuất hiện trong đề, review và bản lưu đúng phiên bản. Chỉ gỡ chặn QUIZ_MEDIA_NOT_READY/assignment readiness khi thực sự có cách đọc ảnh được bảo vệ. Giữ X-Study-Owner, auth_session, student_actor, accepted-review ngày/chủ/lượt và cutoff.
- Cache ảnh theo owner/version bằng đường dẫn ổn định, không cache signed URL hết hạn làm định danh; đổi tài khoản không lộ ảnh, worker update không takeover/reload giữa bài. Không tự cache API đáp án đúng, không public ảnh private để chữa offline.
- Test upload sai MIME/quá cỡ/hash dùng lại, quyền private/shared/copy, student không đọc ảnh của đề khác, hết phiên/đổi owner, offline reload và ảnh version cũ không đổi sau sửa đề. Không cần tải ảnh dữ liệu thật để thử.

## Gói C — Điểm danh/TKB thường

Đọc Plan3, quyết định mới và source cũ Att.gs trước. Không viết lại lịch học bù đã pending. Migration mới `20261215000600_attendance_regular.sql` (nếu cần chia thêm dùng00610/00620, không động00400/00500). Tận dụng enrollment_periods/attendance_sessions/marks/timetable_versions/school_period_times đã có.

- API/RPC điểm danh thường, có mặt/vắng/nghỉ học/học lại/bổ sung; ngày Việt Nam, học theo from<=D<off, nhiều giai đoạn không chồng, một ngày nhiều buổi và tiết không trùng. Dữ liệu/lớp của giáo viên khác phải bị chặn.
- TKB phiên bản theo giáo viên/ngày hiệu lực và giờ vào/ra theo trường; kiểm soát quyền chỉnh cấu hình trường theo contract hiện có, không tự cấp quyền mới. Lưu khi bấm Lưu, lỗi không mất draft. Chọn lớp theo giờ ở client.
- Lớp đang khóa: danh sách được đăng nhập và API login phải cùng áp quy tắc điểm danh hiện hành; gọi trực tiếp không vượt được. Không ảnh hưởng lớp đang mở theo cách đã chốt. Nhiều buổi chọn đúng buổi có tiết muộn nhất/saved_at; không tự cho phép học sinh vắng.
- UI mới `pages/teacher/AttendancePage.tsx`, `TimetablePage.tsx`, `PeriodTimesPage.tsx` và CSS riêng; dùng chung RosterDialog để bổ sung học sinh, không sửa TeacherWorkspace/menu chung. Mô tả props và điểm nối cho agent chính.
- Bổ sung nguồn thống kê từ fact điểm danh/TKB thực; cache dữ liệu để tính client như hiện hành. Không phát sinh lịch bù/giả định không có trong quy tắc. Fact lịch bù cũ chỉ đọc để đối chiếu; không có nút tạo/lưu bù mới.
- Chưa có tệp export thật: không nhận đã nhập/đối chiếu dữ liệu lịch sử hoặc hoàn tất DD-02/DD-08. Không xóa/ghi đè source legacy.
- Test ngày nghỉ/học lại nhiều lần, bổ sung lùi ngày đúng phạm vi, save retry/concurrency, khóa lớp/login trực tiếp, nhiều buổi/tiết chồng/cuối tháng, version lịch/giờ, quyền và lỗi giữ form. Dùng dữ liệu giả lập cục bộ.

## Quy tắc bàn giao và tích hợp

1. Mỗi agent gửi branch + commit, danh sách tệp, migration, API/DTO, test đã chạy và phạm vi chưa làm. Không báo xong dựa trên code chưa test.
2. Không sửa cùng tệp gói khác; ghi điểm nối trong `plans/reviews/TEACHER_PACKAGE_A.md`, `_B.md`, `_C.md` tương ứng. Không tự cập nhật workbook/HANDOFF chung.
3. Không deploy/migrate cloud, không thao tác tài khoản/lớp/PIN thật, không mở mẫu cũ trong ca thi. Đợi chủ dự án báo hết ca trước khi agent chính triển khai.
4. Không reset DB65422/65425 hoặc dùng npm run migrate:local. Mỗi agent cần DB riêng với guard loopback rõ ràng; chưa có thì viết unit/API và test DB để agent chính áp migration/chạy kiểm chứng trên môi trường tích hợp. Ghi trung thực nếu DB test chưa chạy.
5. Gói A/B thống nhất path/DTO/media_allowed; gói C giữ interface stats đang có. Agent chính áp migration theo00400→00500→00600 sau00360 trên DB thử, kiểm tra toàn luồng và sửa các xung đột rồi mới nhận hoàn thành.
6. Nếu có quy tắc nghiệp vụ thiếu, gửi đúng một câu hỏi cụ thể về agent chính; không tự thêm tính năng hoặc sửa rule pending.

Lệnh giao việc gợi ý: “Đọc plans/TEACHER_COMPLETION_DELEGATION.md từ commit095c9c4 và thực hiện Gói A/B/C trong worktree riêng; giữ đúng phạm vi, không deploy.”

Cập nhật theo quyết định của người dùng khi tích hợp: cho phép tạo/lưu buổi học bù thủ công trong Điểm danh, bắt buộc chọn ngày được bù, danh sách theo đúng ngày đó; số tiết tính vào ngày dạy thực tế. Chỉ sinh lịch bù tự động tiếp tục pending. Quyết định này thay phần cấm tạo buổi bù mới ở Gói C.
