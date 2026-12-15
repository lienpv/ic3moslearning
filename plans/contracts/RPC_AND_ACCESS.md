# CB-04 — RPC, migration và quyền

Ngày chốt kỹ thuật: 15/12/2026. Nguồn nghiệp vụ: Plan 0–6 và [CB-01](../reviews/CB-01-legacy-contract.md). Đây là hợp đồng để triển khai, không phải danh sách RPC đã chạy.

## Ranh giới

Browser → `/api` cùng origin → Pages proxy → Hono Edge → RPC PostgreSQL. API giữ service-role, pepper và khóa AI; Pages chỉ giữ API_ORIGIN/APP_ORIGIN. Node/pg chỉ ở seed/import/test local. Mọi bảng có RLS; public/anon/authenticated không có quyền bảng hoặc RPC đặc quyền. Chỉ service_role được gọi RPC; mỗi RPC dùng token hash vẫn tự xác minh actor/quyền. SECURITY DEFINER đặt search_path cố định, dùng tên schema đầy đủ và revoke execute mặc định.

## Thứ tự migration

| Tệp | Dữ liệu/quy tắc | Phụ thuộc |
|---|---|---|
| 20261215000100_core.sql | schools/users/classes/students/topics/questions/submissions; app_sessions, login_attempts, resource_revisions, legacy_records; RLS và RPC health/auth/roster/overview | Không |
| 20261215000200_attempts.sql | topic_versions bất biến, attempts, drafts; version_id/attempt_id của bài mới; start/draft/submit/review | 001 |
| 20261215000300_tasks.sql | assignments, task_reports; ngưỡng đã quy đổi theo phiên bản, ngày nhiệm vụ và thống kê đạt | 002 |
| 20261215000400_attendance.sql | enrollment_periods, attendance_sessions/marks, timetable_versions, school_period_times; lọc login | 001/003 |
| 20261215000500_teacher.sql | sequence đề riêng, headcount_notes, updated_at; RPC lớp/học sinh/đề/câu/báo cáo | 004 |
| 20261215000600_ai.sql | ai_explanations, ai_runs/jobs, usage; lease/quota; settings AI trường | 005 |
| 20261215000700_exam.sql | exam_settings/state/log; hủy bài nguyên tử và AI hiệu lực | 006 |

Mỗi migration chạy một lần bằng CLI; reset chỉ local loopback, test từ chối host cloud trước khi kết nối. UUID mặc định gen_random_uuid, timestamptz cho thời điểm, date cho ngày Việt Nam, lớp là text. FKs cùng trường/chủ sở hữu phải được kiểm tra ở RPC hoặc ràng buộc ghép; không chỉ kiểm tra ID tồn tại. Thứ tự snapshot giữ nguyên câu/đáp án/required/points.

`legacy_records(id,school_id,collection,source_key,payload,imported_at,unique(school_id,collection,source_key))` giữ nguyên nguồn sub/sd/rv/asg/rep/AI lỗi và dữ liệu không khớp. Bài cũ không tự thành lượt làm hiện hành; giữ got/thr/kq, không gán raw_total hiện tại. Nhập lại không ghi đè bản nguồn khác mà không có báo cáo xung đột. Ghi chú/PIN/bản gốc không được cấp qua public API. Chức năng meta/lhb Pending; chỉ lưu nguồn.

## Hợp đồng chung RPC

RPC đặc quyền nhận `p_token_hash` SHA-256 (API tính từ cookie), không nhận userId/role có thẩm quyền từ browser. RPC auth tiền đăng nhập là ngoại lệ nhận định danh tìm kiếm và được gọi từ API đã kiểm tra Origin/rate limit. API không nhận token hash hoặc kết quả hash mật khẩu từ client.

Các RPC trả JSON hoặc ném lỗi có mã nghiệp vụ: UNAUTHENTICATED→401, FORBIDDEN→403, NOT_FOUND→404, CONFLICT/CANCELLED→409, ATTEMPT_EXPIRED→410, RATE_LIMITED→429, INVALID_INPUT→400. Ngoại lệ không biết trả 503/500 có thông báo chung, không lộ SQL/token. API đóng quyền mặc định, health/login/public là các route miễn phiên cụ thể.

| Nhóm RPC | Input chính | Quyền và kết quả |
|---|---|---|
| health | Không | Kiểm tra kết nối thực; không trả dữ liệu riêng |
| auth_teacher_lookup | username | Chỉ service-role; bản hash dùng tại Edge, không trả ra browser |
| auth_rate_check | subject chuẩn hóa, giới hạn, cửa sổ | Chỉ service-role; reserve trước PBKDF2, trả allowed/window; 5 sai/pending khóa đến hết cửa sổ; không cộng thêm khi đã bị từ chối |
| auth_create_session | actor, tokenHash, credentialHash đã xác minh, loginSubject/loginWindow | Chỉ API sau xác minh secret; khóa actor, so hash hiện tại rồi tạo phiên cùng transaction và giải phóng reservation thành công đúng subject/cửa sổ; reset/đổi secret cạnh tranh không được cấp phiên cũ. Đúng một actor, 12 giờ; UUID chuẩn hóa trước limiter/so khớp |
| auth_session | tokenHash | Phiên chưa revoked/hết hạn; actor kind/id/schoolId/classId lấy DB; lớp được tính hiện tại |
| auth_logout | tokenHash | Thu hồi phiên, idempotent |
| auth_change_password | tokenHash, oldHashVersion, newHash | Giáo viên cùng user; compare-and-swap chống thay đổi đồng thời; thu hồi phiên khác, clear mustChangePassword |
| public_classes/public_students | schoolId/classId | Chỉ ID/tên/khối cho đăng nhập; không PIN/hash/notes; roster theo giai đoạn điểm danh |
| teacher_overview | tokenHash | Chỉ lớp giáo viên; tổng số đề trong phạm vi được cấp và kết quả tương ứng |
| student_start_attempt | tokenHash, topicId | Học sinh đang được giao đề; xác thực roster, ready, ngày/thi; tái dùng nháp run hoặc tạo version/attempt/seed mới |
| student_get_quiz | tokenHash, versionId | Chỉ version được cấp qua attempt; bỏ answer/key/region/điểm nội bộ |
| student_save_draft | tokenHash, attemptId, seq, answers | Khóa attempt; status active, cùng người, chưa hết hạn; chỉ seq lớn hơn được ghi |
| student_submit_attempt | tokenHash, attemptId, gradedResult | Chỉ Edge đặc quyền tính từ version đã đọc, không browser; khóa attempt, kiểm tra ngày/quyền/status lần nữa và commit result+done+xóa draft |
| student_review | tokenHash, attemptId | Chủ bài done, cùng ngày Việt Nam; đọc đúng version; cancelled không mở review |
| student_today/report_task | tokenHash, taskNo | Ngày từ DB, đạt chỉ status done; report đúng nhiệm vụ, đủ lần đạt, unique |
| teacher_write_class/student | tokenHash, payload | Cùng trường và lớp sở hữu; PIN trả rõ một lần, chỉ hash lưu; revision tăng trong giao dịch |
| teacher_write_topic/question | tokenHash, payload | Đề riêng chủ sở hữu; admin quản trị riêng theo route được định nghĩa, không sửa kho chung qua API giáo viên thường; bắt buộc đủ đáp án |
| teacher_assign/unassign | tokenHash, classes, day, items | Mọi lớp thuộc giáo viên, đề dùng được/đủ đáp án, threshold theo version; nhiều lớp cùng transaction |
| teacher_attendance/timetable | tokenHash, payload | Quyền lớp/lịch, kiểm tra tiết chồng/ngày/bu và giai đoạn; ghi nhiều thay đổi nguyên tử; không bật lhb Pending |
| teacher_report_sources | tokenHash, scope/pagination | Lọc quyền và giới hạn thời gian ở DB; client tính bảng/biểu đồ, không tải answers/hash |
| teacher_ai_start/stop/settings | tokenHash, topicId/options | Admin cho kho chung, chủ sở hữu cho đề riêng; một run; giữ lựa chọn AI khi thi |
| ai_claim/complete/fail | worker secret qua API, jobId | Service-role; claim lease duy nhất, kiểm tra version/quota/stop, không cho client gọi worker |
| student_ai_read | tokenHash, attemptId, questionId | Cùng attempt, practice, enabled hiệu lực và version khớp; không cache offline lâu dài |
| teacher_exam_settings/reset | tokenHash, payload | Giáo viên trường và lớp sở hữu; bật thi tắt AI tức thì, tắt khôi phục trạng thái trước đó; reset không phục hồi bài cancelled |
| student_violation/redo | tokenHash, attemptId, eventId/kind | Cùng chủ bài; khóa cùng attempt như submit; dedupe eventId + khoảng 1,5s; cancelled/log/clear draft một transaction; lượt mới trống |

Tên nhóm có dấu `/` sẽ tách thành RPC riêng khi triển khai; không viết dispatcher nhận tên SQL hoặc route tùy ý từ client.

## Phiên, Origin và proxy

- Token random 32 byte, chỉ cookie `ic3_session`, HttpOnly, SameSite=Lax, Path=/; Secure ở HTTPS, Max-Age 43200. DB chỉ SHA-256 token. Logout xóa cookie và revoke DB; không lưu session token vào localStorage.
- Kiểm tra Origin của thao tác ghi tại Edge với APP_ORIGIN; chặn thiếu/sai Origin ở endpoint browser. Pages giữ header Origin của browser, không tự thay để hợp thức hóa yêu cầu chéo. Redirect login không được mang token trong URL.
- Proxy cố định origin Supabase, ghép path /functions/v1/api + /api/...; kiểm tra protocol/host cấu hình, không dùng URL/header đích của client. Không theo redirect upstream. Không forward Authorization/apikey do browser tự gửi. Không cache API riêng; giữ Set-Cookie, query, body và status.
- Hash PBKDF2-HMAC-SHA256 600000 vòng, salt 16 byte, HMAC pepper trước PBKDF2; parse hash phiên bản/iterations có giới hạn. Cùng implementation WebCrypto dùng Edge/seed Node. Không hạ work factor để chạy demo.

## Khóa, retry và thứ tự

1. RPC ghi khóa actor/limiter nếu cần, rồi attempt, rồi assignment/state theo thứ tự cố định. submit và violation cùng khóa attempt; chỉ một trạng thái cuối.
2. Kiểm tra bản ghi done đã commit cho replay idempotent trước hạn nộp mới: trả nguyên kết quả cũ; cancelled trả 409. Bài mới chỉ nhận khi now < expires_at (00:00 ngày kế tiếp Asia/Ho_Chi_Minh).
3. Start lưu version bất biến dùng chung theo canonical content hash; không copy toàn bộ đề vào từng bài. Thay nội dung/required/đáp án/điểm đổi hash. Hash không đổi do timestamp serialize.
4. Revision tăng cùng transaction ghi; client cache theo actor/scope/version. Việc đồng bộ client không quyết định quyền hay thành công bài nộp.

## Ma trận truy cập

| Tài nguyên | Chưa đăng nhập | Học sinh | Giáo viên lớp A | Giáo viên lớp B | Worker/import |
|---|---|---|---|---|---|
| Tên lớp/tên học sinh đủ điều kiện | Chỉ public DTO | Chỉ public DTO | DTO lớp sở hữu | DTO lớp sở hữu | Theo công cụ đặc quyền |
| PIN/hash/ghi chú | Không | Không | Ghi chú/PIN rõ chỉ khi cấp mới/reset đúng lớp; không đọc hash | Không đọc lớp A | Seed/import riêng; không log secret |
| Đề học sinh | Không | Chỉ được giao, không đáp án | Đề được phép dùng | Đề được phép dùng | Nhập có kiểm tra |
| Đáp án/phiên bản/bài nộp | Không | Chủ bài, review cùng ngày đúng trạng thái | Bài lớp sở hữu | Không bài lớp A | Không tự cấp public |
| AI | Không | Practice đúng version và bật | Theo quyền đề/run | Không chỉnh đề riêng A | Worker có secret + lease |
| Bảng/RPC trực tiếp bằng anon key | Không | Không | Không | Không | Chỉ API service-role/tools phù hợp |

## Gate nghiệm thu cho task triển khai

Test RPC thật: quyền chéo, RLS/execute denied, mustChangePassword, 5 lần sai liên instance, reset URL production bị chặn; thi/submit cạnh tranh; seq cũ; đủ required/grid; deadline đúng 00:00; replay; version sau sửa; stale AI; cache đổi tài khoản. Hono/proxy test không thay nghiệm thu SQL. NT-02 chỉ hoàn tất sau migration chạy thực trên DB thử nghiệm; CB-04 chỉ hoàn tất hợp đồng này, không tuyên bố đã hiện thực RPC.
