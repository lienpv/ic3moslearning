# Ngân hàng đề Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hoàn thiện Chương trình/Môn học, Chủ đề và Bộ đề với cấu trúc bốn cấp, kho riêng, chia sẻ do admin quyết định và sao chép trước khi giao nhiệm vụ.

**Architecture:** Giữ React/Vite, Hono/Supabase RPC và Storage hiện tại. Bổ sung danh mục cha có định danh riêng; giữ nguyên mã topics/questions/submissions và các tham chiếu đã có. Client lọc/tìm kiếm trên catalog cache; server kiểm tra quyền, kế thừa phạm vi, phiên bản và receipt trong cùng transaction.

**Tech Stack:** TypeScript strict, React, Hono, PostgreSQL, Vitest/Testing Library, headless Chrome Playwright; Cloudflare Pages + Supabase Singapore hiện tại, không thêm nền tảng hoặc thư viện runtime.

**Spec:** [Quyết định đã xác nhận](2026-12-23-ngan-hang-de-quyet-dinh.md). Kế thừa Plan 0, Plan 4 và quy tắc giao/nộp bài hiện hành. Các quyết định nghiệp vụ đã được xác nhận; chờ chủ dự án review kế hoạch trước triển khai. Giữ cách thực hiện cuốn chiếu trong phiên này.

## Global Constraints

- Chương trình/Môn học → Chủ đề → Bộ đề → Câu hỏi; mỗi chương trình thuộc một khối. Giữ phạm vi khối 3/4/5 hiện tại.
- Tài khoản `admin` là quản trị toàn hệ thống; `lienpv` giữ vai trò teacher. Không tự nâng quyền hoặc đặt lại mật khẩu tài khoản đã có.
- Giáo viên tạo/sửa nội dung riêng. Nội dung dùng chung chỉ admin sửa; giáo viên khác chỉ xem và sao chép về kho riêng.
- Phạm vi `private | school | system`; khi chọn Dùng chung, mặc định phạm vi Toàn hệ thống. Tạo nội dung riêng không tự công khai.
- Khi phạm vi Trong trường, admin chọn trường nhận; schoolId là bắt buộc và được kiểm tra tồn tại. Scope private/system không giữ schoolId cũ. Con trong cha chung kế thừa cả scope và trường nhận.
- Cha dùng chung buộc toàn bộ con theo cùng phạm vi, bao gồm con tạo sau. Không đặt riêng hoặc đổi phạm vi con trái với cha dùng chung.
- Admin chọn một/nhiều Chủ đề/Bộ đề rồi xác nhận phạm vi một lần. Thao tác thay phạm vi chương trình áp dụng cả cây con.
- Bộ đề dùng chung phải được sao chép thành mã riêng trước khi giáo viên giao nhiệm vụ. Bản sao độc lập với quyền chia sẻ/nội dung bản gốc.
- Chỉ xóa Chương trình/Chủ đề đã trống; bộ đề có bài nộp tiếp tục được bảo vệ. Chuyển nội dung giữ ID và chỉ trong cùng khối, đúng quyền sở hữu.
- Import nằm trong từng chức năng; giữ Google Forms, ảnh, required, đáp án, quy đổi điểm 1000 và retry/receipt đã có.
- Giao diện quản lý full width, dùng layout/form/modal hiện tại. Không sửa bố cục học sinh; ô Môn học hiện có chuyển sang dữ liệu chương trình thực, không thêm bước mới.
- Không reset DB online, không đổi mã bài nộp/lượt làm/nhiệm vụ cũ. Automated DB tests chỉ dùng PostgreSQL cô lập 127.0.0.1:65425.

## Review Focus

- Cùng tên chương trình/chủ đề ở hai giáo viên hoặc hai khối không bị gộp; người ngoài trường không đọc/sửa được kho school/private qua bất kỳ API, Forms hoặc đường ảnh nào (NH-01/02/04).
- Hai admin đổi quyền hoặc tạo con đồng thời: con mới phải nhận đúng phạm vi cuối cùng, không có trạng thái công khai dở hoặc private nằm trong cha chung (NH-02).
- Sao chép đề có ảnh rồi thu hồi chia sẻ/sửa bản gốc: bản sao, ảnh, giao bài và lịch sử của bản sao vẫn hoạt động (NH-04).
- Mất phản hồi sau bulk share/import/copy: gửi lại cùng requestId không nhân đôi, lỗi phiên bản hoặc một mục không hợp lệ không ghi nửa lô (NH-02/03/04).
- Migration gặp dữ liệu có cùng nhãn nhưng khác owner/khối, hoặc có client cũ: không mất ID, không nhân đôi dữ liệu, không mở quyền sửa/chia sẻ qua route cũ (NH-01/02).

## Kiểm kê trước triển khai

Đọc online ngày 23/12/2026: 35 đề chung (khối 3: 11; khối 4: 13; khối 5: 11), mỗi khối có 7 tên chủ đề; 1 đề riêng khối 4. Không có assignment tham chiếu đề chung. Chỉ thấy lienpv/teacher, chưa có admin. Đây là kiểm kê đọc, không phải migration đã thực hiện; lặp lại trước rollout.

## File boundaries và hợp đồng chung

- `packages/shared/src/questionBank.ts`: `BankScope`, `BankEntityKind`, DTO, payload, chuẩn hóa/validation dùng chung.
- `supabase/migrations/20261215000690_question_bank_hierarchy.sql`: danh mục, backfill và read model; `20261215000700_question_bank_permissions.sql`: mutation/permissions/copy và tích hợp RPC cũ.
- `supabase/functions/api/routes/questionBank.ts`: API mới; tiếp tục dùng auth session, đọc body và DB adapter hiện tại.
- `apps/web/src/lib/questionBankClient.ts`: cache theo user, stable requestId, invalidation sau ghi; không dùng localStorage làm nguồn quyết định quyền.
- `apps/web/src/pages/teacher/QuestionBankPage.tsx` và `components/BankEntityDialog.tsx`, `BankSharingDialog.tsx`: ba trang và dialog quản lý; giữ QuestionEditorPage/QuestionForm hiện có.
- `supabase/tests/api/helpers/questionBankFixture.ts`: fixture hai trường, admin, hai giáo viên cùng trường và một khác trường, chương trình/chủ đề/đề có ảnh; `rpcAs(actor,name,args)`, `requestAs(actor,method,path,body)`, `cleanup()` chỉ đụng IDs fixture.
- DTO: `BankProgram {id,title,grade,ownerId,scope,scopeSchoolId,effectiveScope,effectiveSchoolId,version,canEdit,canShare}`; `BankSubject` thêm `programId`; `BankTest` kế thừa TeacherTopic và thêm `programId,subjectId,programTitle,scope,scopeSchoolId,effectiveScope,effectiveSchoolId,version,canEdit,canShare`.
- `QuestionBankCatalog {programs:BankProgram[]; subjects:BankSubject[]; tests:BankTest[]; schools?:{id:string;name:string}[]}`. schools chỉ cung cấp danh sách trường nhận cho admin; teacher không lấy được danh sách trường ngoài phạm vi của mình. Catalog trả quyền hiệu lực; SQL vẫn tự xác minh mọi lần ghi. `TeacherCatalog.topics` bổ sung metadata tương thích để Giao bài/editor cũ không mất chức năng.
- `GET /api/teacher/question-bank` trả QuestionBankCatalog. CRUD: `/api/teacher/question-bank/programs`, `/subjects`, `/tests` và `/:id`; tạo 201 trả DTO, sửa 200 trả DTO/version mới, xóa 204, lỗi sai quyền 403, xung đột/không trống 409.
- Tạo chương trình `{requestId,title,grade}`; tạo chủ đề `{requestId,programId,title}`; tạo bộ đề `{requestId,subjectId,title}`. Sửa/xóa luôn gửi `{requestId,version,...changes}`. Grade của chủ đề/đề lấy từ cha, không tin grade client.
- `POST /api/teacher/question-bank/sharing {requestId,kind,items:[{id,version}],scope,schoolId?}`; 1–200 mục, một transaction, response 200 `{catalog:QuestionBankCatalog}` được client áp dụng sau xác nhận. Khi scope=school bắt buộc schoolId là UUID trường có thật; private/system yêu cầu không có schoolId hoặc null. Không cho teacher gọi dù giả role/scope trong body.
- `POST /api/teacher/question-bank/tests/:id/copy {requestId,sourceVersion,targetSubjectId,title}` trả `{id,version,questions}`. Đích phải là chủ đề riêng, cùng khối, thuộc giáo viên; tạo ID đề/câu mới, giữ điểm/đáp án/ảnh và nguồn bản sao.
- Khi tạo/đổi tên, chặn tên trùng sau chuẩn hóa trong cùng owner/khối (chương trình), trong cùng chương trình (chủ đề), trong cùng chủ đề (bộ đề). Không dùng tên làm định danh quan hệ, không gộp hoặc xóa ID cũ nếu migration gặp nhãn trùng.
- Chỉ lộ metadata cha cần cho nhánh con đang được chia sẻ; không lộ chủ đề/đề riêng cùng cấp. Trường nhận khi scope=school do admin chọn. Không suy ra từ trường của admin hoặc chủ sở hữu; đổi trường nhận phải cập nhật mọi con đang kế thừa cùng transaction.

### Task 1 / NH-01: Danh mục và migration giữ lịch sử

**Files:** Create `packages/shared/src/questionBank.ts`, `supabase/migrations/20261215000690_question_bank_hierarchy.sql`, `supabase/tests/api/helpers/questionBankFixture.ts`, `supabase/tests/db/questionBankHierarchy.test.ts`; modify `packages/shared/src/teacherCatalog.ts`.

**Interfaces:** Produces DTO ở trên; tables `bank_programs`, `bank_subjects`, khóa `topics.bank_subject_id`; RPC `teacher_question_bank_get(p_token_hash text)` và helpers `bank_test_can_read`, `bank_test_can_edit`, `bank_test_can_assign` nhận actor ID/test ID, trả boolean. Mọi bảng mới RLS, không grant dữ liệu trực tiếp cho anon/authenticated.

- [ ] Viết test `backfill_preserves_ids_and_owner_grade_boundaries`: mã topics/questions/submissions và tổng điểm giữ nguyên; 7 nhóm theo mỗi khối; đề riêng không bị nhập vào chương trình chung. `same_names_are_scoped_by_owner_and_grade` và `school_scope_hides_other_school_and_private_siblings`.
- [ ] Chạy `npx vitest run supabase/tests/db/questionBankHierarchy.test.ts --maxWorkers=1` trên DB 65425 trước implementation; phải thấy fail vì schema/RPC mới chưa có.
- [ ] Tạo bảng/khóa/index và backfill ba chương trình hệ thống IC3 GS6 Spark Level 1/2/3 theo khối 3/4/5, nhóm chủ đề theo khối/chủ sở hữu/tên. Dữ liệu riêng vào chương trình riêng của chủ sở hữu; giữ ID cũ. Không xóa câu hoặc cập nhật bài nộp.
- [ ] Bổ sung DTO và read model, scope hiệu lực/metadata cha; không cho nhánh riêng xuất hiện chỉ vì anh em được chia sẻ. Giữ chủ sở hữu khi thay đổi scope; điều chỉnh ràng buộc kind/owner cũ chỉ khi migration mới cần, không sửa migration lịch sử.
- [ ] Chạy lại test trên, kiểm tra before/after counts và rollback transaction khi lỗi; expected toàn bộ pass. Commit `feat(bank): add hierarchical catalog and safe backfill`.

### Task 2 / NH-02: CRUD, quyền admin, chia sẻ và Import

**Files:** Create `supabase/migrations/20261215000700_question_bank_permissions.sql`, `supabase/functions/api/routes/questionBank.ts`, `supabase/tests/api/questionBank.test.ts`, `supabase/tests/db/questionBankPermissions.test.ts`; modify `supabase/functions/api/app.ts`, routes `topics.ts`, `questions.ts`, `excelImport.ts`, `formsImport.ts`, `images.ts`, `quizAvailability.ts`, `packages/shared/src/excelImport.ts`, `packages/shared/src/teacherContent.ts`.

**Interfaces:** Consumes NH-01 helpers/DTO. Produces CRUD/sharing contracts ở trên; CRUD/Forms/câu/ảnh cũ cùng dùng quyền hiệu lực, không còn nhánh `kind=shared` mặc định cho mọi trường. Imports nhận programId/subjectId đúng chức năng; không nhận role/publication do teacher tự khai báo.

- [ ] Viết test `teacher_cannot_publish_or_edit_shared_original`, `admin_bulk_scope_is_atomic_and_replayable`, `shared_parent_forces_scope_for_new_and_existing_children`, `nonempty_parents_cannot_be_deleted`, `old_routes_do_not_bypass_school_scope`, `school_recipient_can_differ_from_creator_and_admin_school`, `invalid_or_stale_school_id_is_rejected`, `children_inherit_recipient_when_scope_changes`, `private_import_cannot_publish`, `rename_same_label_updates_only_selected_subject_id`.
- [ ] Chạy `npx vitest run supabase/tests/api/questionBank.test.ts supabase/tests/db/questionBankPermissions.test.ts --maxWorkers=2`; expected fail trên chức năng chưa có.
- [ ] Thực hiện CRUD và bulk chia sẻ transaction/lock theo cây, optimistic version và receipt. Danh sách trường nhận chỉ cấp admin, modal Trong trường bắt buộc chọn trường; thay sang System/Private xóa trường nhận trong dữ liệu. Teacher không chỉnh con của cha chung; admin giữ quyền sửa nội dung chung. Kiểm tra không rỗng/đã có bài nộp trước delete; không cascade xóa nội dung.
- [ ] Đồng bộ teacher_catalog, questions, Forms context/commit, ready, media/signed URL và import RPC cũ về helper quyền thống nhất. Route kiểu cũ chỉ ánh xạ cha khi duy nhất trong kho riêng; nếu mơ hồ trả lỗi yêu cầu chọn đúng cha, không gộp tên giữa chương trình/owner.
- [ ] Import trong từng màn: chương trình (Tên/Khối), chủ đề trong chương trình đã chọn, bộ đề trong ngữ cảnh cha với mẫu/preview/receipt hiện có. Không import âm thầm vào nhánh readonly hoặc nhánh khác trường.
- [ ] Chạy lại nhóm test mới cùng các suite topics/questions/forms/excel/images hiện có; expected pass. Commit `feat(bank): add protected management and scoped sharing`.

### Task 3 / NH-03: Hoàn thiện ba trang quản lý

**Files:** Create `apps/web/src/lib/questionBankClient.ts`, `apps/web/src/pages/teacher/QuestionBankPage.tsx`, `question-bank.css`, `QuestionBankPage.test.tsx`, `components/BankEntityDialog.tsx`, `BankSharingDialog.tsx`; modify `apps/web/src/components/TeacherWorkspace.tsx`, `teacher-menu.ts`, `apps/web/src/components/ExcelImportPanel.tsx`, `pages/teacher/components/TopicDialog.tsx`, `TopicActions.tsx`, `QuestionEditorPage.tsx`, kiểu UserSession trong `apps/web/src/components/LoginPanel.tsx` để giữ role từ auth/me nếu cần.

**Interfaces:** Consumes QuestionBankCatalog và mutation contracts NH-02. `QuestionBankPage({view:'programs'|'subjects'|'tests',user,onChanged})`; dùng cache có owner, view không tải lại catalog khi chỉ tìm/lọc/sort. Bộ đề mở editor cũ theo ID; quyền canEdit từ server hỗ trợ admin, không chỉ kiểm kind.

- [ ] Viết test `each_bank_menu_has_real_crud_and_its_own_import`, `parent_selection_filters_children_without_refetch`, `only_admin_sees_bulk_sharing`, `teacher_shared_rows_are_readonly`, `failed_mutation_keeps_form_and_same_request_id`, `owner_switch_clears_cached_bank`.
- [ ] Chạy `npx vitest run apps/web/src/pages/teacher/QuestionBankPage.test.tsx --maxWorkers=1`; expected fail vì trang mới chưa tồn tại.
- [ ] Bỏ blank cho đúng hai menu Ngân hàng đề; tách quản lý Chủ đề khỏi thao tác đổi nhãn trên danh sách Bộ đề. Bảng full width, lọc khối/chương trình/chủ đề/phạm vi phù hợp từng màn; CRUD/modal, chọn nhiều và xác nhận chia sẻ cho admin.
- [ ] Đổi trường Chủ đề tự gõ thành lựa chọn có ID, kế thừa khối từ cha; thông báo lỗi rõ khi chưa có cha hoặc scope bị cha khóa. Giữ soạn câu/nhập Forms/ảnh/required và bố cục chung hiện tại.
- [ ] Chạy nhóm test mới + TeacherWorkspace/TopicDialog/editor; headless Chrome bản build ở 1440/390px, đúng chiều rộng và menu responsive. Expected pass; commit `feat(bank): complete program subject and test management pages`.

### Task 4 / NH-04: Sao chép riêng, giao nhiệm vụ và danh mục học sinh

**Files:** Modify migration `20261215000700_question_bank_permissions.sql` khi chưa áp online hoặc thêm migration kế tiếp nếu đã áp; `supabase/functions/api/routes/assignments.ts`, `routes/studentQuiz.ts`, RPC student_topics/student_today/teacher_assignment_action trong migration mới, `apps/web/src/pages/teacher/AssignmentsPage.tsx`, `TopicDialog.tsx`, `apps/web/src/lib/studyClient.ts`, `apps/web/src/pages/student/StudentWorkspace.tsx`; create `supabase/tests/db/questionBankCopyFlow.test.ts`; extend StudyClient/StudyArea/assignments tests.

**Interfaces:** Produces copy contract ở trên. StudentTopic thêm `programId,programTitle`; StudyClient giữ metadata qua today/loadTopics/persist. Giao nhiệm vụ mới chỉ nhận ID đề private do chính giáo viên sở hữu, ready và cùng khối; admin dùng bản sao của mình khi giao bài cho lớp mình.

- [ ] Viết test `copy_has_new_test_and_question_ids_and_independent_content`, `copy_survives_source_scope_revocation_with_images`, `direct_shared_assignment_is_rejected_in_api_and_rpc`, `teacher_only_assigns_own_ready_grade_matched_copy`, `student_course_picker_uses_actual_assigned_program_and_survives_offline`.
- [ ] Chạy nhóm copy/assignments/StudyClient trước thay đổi, expected fail với rule mới.
- [ ] Dialog sao chép chọn chương trình/chủ đề riêng cùng khối; lưu mã mới và nguồn sao chép, cùng requestId không tạo hai bản. Ảnh tham chiếu bản sao đọc được dù bản gốc bị thu hồi; thay/sửa bản gốc không sửa bản sao. Bản sao ready=true chỉ khi nguồn ready và kiểm tra đáp án/ảnh đạt; các trường hợp khác ready=false.
- [ ] Chặn đề chung ở API/RPC giao bài và sao chép nhiệm vụ mới, không chỉ lọc UI. Không retarget assignment/submission cũ; lặp kiểm kê trước rollout và báo rõ nếu tình trạng direct-shared assignment đã thay đổi.
- [ ] Điền chương trình thực vào ô Môn học hiện có, chỉ cho học sinh thấy các đề private đã được giao. Giữ tương thích cache legacy khi chưa có metadata và chủ phiên tách biệt; không thêm bước/chữ/trang học sinh.
- [ ] Chạy lại các nhóm mới, lưu/nộp/review/offline/ảnh hiện có. Expected pass; commit `feat(bank): require private copies before assignments`.

### Task 5 / NH-05: Tài khoản admin riêng, không đổi lienpv

**Files:** Create `tools/scripts/bootstrapAdmin.ts`, `adminAccountSql.ts`, `adminAccountSql.test.ts`; modify `package.json`; dùng `operatorLock.ts`, password hashing, project guard và Windows Credential Manager đã có.

**Interfaces:** `npm run bootstrap:admin -- --username admin`; `--show-temporary-password` chỉ dành cho chủ dự án chạy tại terminal riêng. Operator không in mật khẩu/pepper/token vào log mặc định, không đưa credential vào Git hoặc frontend.

- [ ] Viết test `creates_admin_without_touching_existing_teachers`, `refuses_to_promote_or_reset_existing_username`, `requires_first_password_change`, `only_targets_configured_production_project`.
- [ ] Chạy `npx vitest run tools/scripts/adminAccountSql.test.ts --maxWorkers=1`; expected fail trước implementation.
- [ ] Chuẩn bị tool tạo admin nếu username chưa có, không reset/promote user hiện hữu. Mật khẩu tạm ngẫu nhiên lưu Credential Manager, must_change_password=true; lienpv/teacher và phiên/mật khẩu hiện tại giữ nguyên.
- [ ] Chạy test và bootstrap trên DB fixture trước. Expected pass; commit `feat(admin): add safe initial administrator provisioning`. Chỉ chạy lên online ở NH-06 theo tài khoản admin đã được chủ dự án chốt.

### Task 6 / NH-06: Review, kiểm chứng và đồng bộ online

**Files:** Update `plans/tracking/NGAN_HANG_DE_TRACKER.md`, `plans/TASK_TRACKER.md`, evidence tại `plans/reviews/QUESTION_BANK_ROLLOUT_20261223.md`, ghi chú GV-03/GV-04 trong JSON/workbook khi đủ bằng chứng; nhật ký `ONLINE_TEACHER_ROLLOUT.md`.

**Interfaces:** Consumes mọi deliverable NH-01..05; triển khai trên Cloudflare Pages project ic3moslearning/branch feat/first-playable, Supabase rugtzfigswpodskbqflr. Không triển khai nhánh nội dung dở hoặc chỉ UI mà thiếu guard DB.

- [ ] Review toàn nhánh bằng ngữ cảnh mới theo executing-plans; kiểm tra 5 Review Focus, hợp đồng DTO/RPC, nhánh API cũ và schema constraints. Critical/Important phải có regression RED→GREEN trước sửa, không chỉ đổi test để xanh.
- [ ] Chạy `npm run typecheck`, `npm test -- --maxWorkers=2` với IC3_TEST_DATABASE_URL=127.0.0.1:65425 và `npm run build:pages`; expected exit 0 và toàn bộ suite pass. `git diff --check` sạch. Không nâng CLI theo banner.
- [ ] Lặp inventory read-only, snapshot/backup metadata+ID cần thiết vào ignored scratch. Dry-run Supabase chỉ có migration đã review; áp DB/API rồi tạo admin bằng operator tool. Không công khai mật khẩu; hướng dẫn chủ dự án tự đọc mật khẩu tạm và đổi lần đầu.
- [ ] Deploy đúng `npx wrangler --cwd apps/web pages deploy dist --project-name ic3moslearning --branch feat/first-playable --commit-hash HEAD --commit-dirty=false` để giữ proxy Functions.
- [ ] Chrome production: admin CRUD/publish scope, teacher cùng/khác trường read/copy, giao bản sao, học sinh mở/nộp/xem lại với ảnh; kiểm tra nhóm read-only bằng API mô phỏng và ghi thực chỉ trên fixture ID riêng, dọn fixture đúng phạm vi. Health ok/db=true; dry-run không có migration chờ. Không viết/xóa dữ liệu lớp thật để test.
- [ ] Cập nhật trạng thái/bằng chứng thật trong bảng theo dõi, không tính kế hoạch thành phần mềm hoàn thành. Commit, push origin HEAD; báo giới hạn hoặc hạng mục chưa đạt nếu có.
