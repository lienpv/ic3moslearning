# Agent B - báo cáo Backend chế độ thi

## Worktree và base

- Base: `2662ea454dbe224344226ae8b2964c0759aebc81`
- Nhánh: `codex/r1-b-exam-api-20261224`
- Worktree: `C:\Users\HI\.codex\worktrees\agent-b-exam-api-20261224\ic3moslearning`
- Không deploy production.
- Không reset DB cloud/local.
- Không sửa `app.ts`, `routes/studentQuiz.ts`, `shared/index.ts`, `shared/quiz.ts`, `studyClient.ts`, `lib/api.ts` hoặc các tệp ghép chung.

## Bàn giao thứ nhất

Hợp đồng API v1 đã commit riêng:

- `plans/handoffs/contracts/exam-v1.md`
- Commit hợp đồng: `230de94`

## Thay đổi được tạo

### Migration

- `supabase/migrations/20261215000750_exam_mode.sql`
- Tạo `exam_settings`, `exam_state`, `exam_log`.
- Thêm `submissions.status` và `submissions.exam_cancelled_at`.
- Thêm RPC student/teacher exam.
- Bổ sung trigger đồng bộ `schools.exam_enabled/classes.exam_enabled` với effective exam.
- Bổ sung RPC `exam_ai_read_allowed`.
- Bổ sung patch purge để xóa exam state/log theo topic và giữ log attempt FK ở trạng thái null khi purge attempt.

### Module shared/backend

- `packages/shared/src/exam.ts`: DTO/type exam.
- `supabase/functions/api/lib/exam.ts`: clamp, dedupe, applyViolation, canRedo.
- `supabase/functions/api/routes/studentExam.ts`: GET state, POST violation, POST redo.
- `supabase/functions/api/routes/teacherExam.ts`: GET/PUT settings, list violations, reset.

Các route chưa được đăng ký trong `app.ts`; D cần ghép theo patch trong hợp đồng.

### Test DB

- `supabase/tests/db/examMode.test.ts` đã được thêm để D chạy tại slot cô lập `65425`.
- Test cover dedupe/replay, cancellation, wrong teacher, off/AI policy và submit cancelled.

## Quy tắc server

- Clamp `maxViolations` 1–20 và `lockMinutes` 1–120.
- Dedupe `eventId` và khoảng 1,5 giây theo máy chủ.
- Violation kiểm tra đúng attempt, owner, class, topic và VN day.
- Đạt ngưỡng tạo đúng một submissions cancelled, score/passed null, cập nhật attempt cancelled và xóa draft.
- Violation trên attempt done/cancelled/expired không resurrect lượt mới.
- Lock/close/redo giữ deadline và attemptId gốc.
- Tắt thi dựa trên policy existing, không tạo nguồn cấu hình thi thứ hai.
- AI: source effective exam existing; migration tạo RPC `exam_ai_read_allowed` để D nối guard AI.
- Purge: migration exam xóa exam state/log theo topic và giữ FK purge.

## Test đã chạy

- `npm run typecheck`: pass.
- `npx vitest run supabase/tests/api/exam.rules.test.ts supabase/tests/api/exam.api.test.ts --maxWorkers=1`: 8/8 pass.

## Chưa chạy

- DB test tại `127.0.0.1:65425`: không có slot; cổng không mở trong worktree hiện tại.
- Migration chưa được áp hoặc dry-run DB.
- Không chạy Chrome.
- Không gọi AI thật.
- Không chạy production/Storage.

## Patch ghép bắt buộc cho D

Trong `app.ts`:

```ts
import {registerStudentExam} from './routes/studentExam.ts';
import {registerTeacherExam} from './routes/teacherExam.ts';

registerStudentExam(app,{db});
registerTeacherExam(app,{db});
```

Trong error mapping:

```text
EXAM_LOCKED -> 409
EXAM_CLOSED -> 409
EXAM_ATTEMPT_CANCELLED -> 409
EXAM_ATTEMPT_EXPIRED -> 410
EXAM_ATTEMPT_FINISHED -> 409
EXAM_FORBIDDEN -> 403
EXAM_CONFLICT -> 409
```

D không ghi đè route hoặc mapping quiz hiện có:

- Giữ `ATTEMPT_CANCELLED`, `ATTEMPT_EXPIRED`, `ATTEMPT_FINISHED`.
- Việc nộp lần hai của attempt done giữ receipt/review hiện có.
- Start fresh chỉ được route start existing tạo lượt mới; exam state không tái sinh attempt cũ.
- D ghép export DTO exam trong shared chỉ khi review contract pass.

## Test DB đề xuất D cấp slot

D nên chạy trên slot riêng `65425` các case:

1. Hai vi phạm song song cùng attempt chỉ tạo một cancellation.
2. Replay eventId không nhân đôi count/submission/log.
3. Vi phạm cách dưới 1,5 giây không tăng count.
4. Sai student/class/topic/day/attempt owner bị 403/409.
5. Submit cancelled attempt luôn 409 sau unlock/reset/new attempt.
6. Lock hết hạn cho redo, close chỉ reset bởi teacher.
7. Turn exam on/off restores AI preference.
8. Purge topic không vi phạm FK và không tác động topic khác.
