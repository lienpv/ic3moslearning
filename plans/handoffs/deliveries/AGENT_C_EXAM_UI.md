# Agent C - báo cáo giao diện chế độ thi

## Worktree và base

- Base: `2662ea454dbe224344226ae8b2964c0759aebc81`
- Nhánh: `codex/r1-c-exam-ui-20261224`
- Worktree: `C:\Users\HI\.codex\worktrees\agent-c-exam-ui-20261224\ic3moslearning`
- Không sửa migration.
- Không sửa `QuizPage.tsx`, `StudyClient.ts`, `StudentWorkspace.tsx`, `SubmittedReviewPage.tsx`, `HistoryDrawer.tsx`, `SettingsPage.tsx`, `ResultsPage.tsx`, `TeacherWorkspace.tsx`, `teacher-menu.ts`, `lib/api.ts`, `shared/index.ts`, `shared/quiz.ts`.
- Không deploy production.

## Hợp đồng được dùng

- Contract hiện hành của Agent B: [exam-v1.md](/C:/Users/HI/.codex/worktrees/agent-b-exam-api-20261224/ic3moslearning/plans/handoffs/contracts/exam-v1.md).
- Agent C không tự phát hiện/extract chữ ký server hoặc thêm route API mới ngoài contract.

## Module mới

- `packages/shared/src/exam.ts`: DTO exam riêng.
- `apps/web/src/lib/examClient.ts`: client HTTP student/teacher theo contract.
- `apps/web/src/lib/examGuard.ts`: reducer, fullscreen detection, hide-content CSS, listener lifecycle.
- `apps/web/src/lib/examViolationQueue.ts`: hàng đợi localStorage theo thứ tự, replay trên `online`.
- `apps/web/src/lib/useExamRuntime.ts`: runtime 60 giây/focus/policy, violation dedupe, queue.
- `apps/web/src/components/ExamOverlay.tsx`: busy/warn/dead/gate overlay.
- `apps/web/src/components/exam-overlay.css`: overlay full viewport và `body.exh`.
- `apps/web/src/pages/teacher/ExamSettings.tsx`: cấu hình thi và AI effective.
- `apps/web/src/pages/teacher/ExamViolations.tsx`: nhật ký và mở khóa bằng modal hiện có.
- `apps/web/src/pages/teacher/exam.css`: style riêng, responsive.

## Hành vi UI

- Guard chỉ kích hoạt khi component/hook được D gắn với `enabled=true`.
- Không dùng native `alert/confirm`.
- Violation dedupe client 1,5 giây.
- Server state quyết định warn/dead.
- Warn countdown chỉ chạy khi document không hidden.
- `lock` hiển thị thời gian từ `lockUntil`/`now` server.
- `close` giữ chế độ đóng tới reset hoặc policy off.
- Off state gỡ overlay/hide-content.
- Bài cancelled không được biến thành điểm: UI chỉ hiện badge/hành động bắt đầu lại do D nối.
- AI/dialog hiện tại không được sửa engine; hook báo D nơi cần đóng dialog và xóa cache khi nhận thi bật.
- Chưa cam kết chặn tuyệt đối Google Lens hoặc công cụ ngoài trình duyệt.

## Test

- `npx vitest run apps/web/src/lib/examGuard.test.ts apps/web/src/pages/teacher/ExamSettings.test.tsx --maxWorkers=1`: 9/9 pass.
- `npm run typecheck`: pass.
- Build sẽ chạy trước commit.

## Patch ghép cho D

### Student

1. Nối `useExamRuntime(topicId, attemptId, enabled)` trong QuizPage-level integration sau response start.
2. Gắn `attachExamGuard` bằng cleanup một lần khi exam effective bật và đang làm bài.
3. Render `ExamOverlay` với state/hook và fullscreen required.
4. Khi violation server trả `off:true`, gọi `dispatch({type:'server',off:true})` và gỡ `body.exh`.
5. Khi attempt hiện tại có `status='cancelled'`, giữ thông báo bài trước và nút bắt đầu lượt mới.
6. Nút redo gọi `/api/student/exam/redo` rồi start fresh existing route; không copy answers từ lượt cũ.
7. Khi 409 cancelled của queue cũ, giữ payload local để đối chiếu và không resubmit bằng attemptId mới.

### Teacher

1. Render `ExamSettings` tại mục cấu hình/chế độ thi hiện có.
2. Render `ExamViolations` trong Results/violations surface với day/classId.
3. Khi exam bật, AI existing settings phải hiển thị tắt và khóa ở SettingsPage; trạng thái restore do server trả.

### Error code

Contract: `EXAM_LOCKED`, `EXAM_CLOSED`, `EXAM_ATTEMPT_CANCELLED`, `EXAM_ATTEMPT_EXPIRED`, `EXAM_ATTEMPT_FINISHED`, `EXAM_FORBIDDEN`, `EXAM_CONFLICT`.

Không thay signature của `apiFetch`, `StudyClient`, `StudentWorkspace`, `ResultsPage` hoặc các tệp ghép chung.

## Giới hạn

- Chưa chạy backend thật, DB hoặc Chrome.
- Không có API contract runtime nếu migration/route Agent B chưa được D ghép.
- Test hiện là UI/mocks thuần; không tuyên bố E2E đạt.
- Không chạy Chrome desktop/mobile thật, không xác nhận Lens/fullscreen production.
