> Cập nhật tích hợp 28/12: on trong GET teacher/exam là cờ toàn trường; cờ từng lớp vẫn qua teacher/settings. PUT bỏ on chỉ thay tham số, không sửa cờ thi. AI preference được giữ nguyên và policy chỉ mask theo lớp đang thi. Request học sinh mới gửi X-Study-Owner; queue theo owner và replay cùng eventId. ExamState thêm cancelledAttemptId; history/results thêm status để phân biệt bài hủy.

# Exam API Contract v1

## Policy source

The existing source of truth remains:

- `schools.exam_enabled`
- `classes.exam_enabled`
- `schools.ai_enabled`
- `classes.allow_ai`
- `public.class_learning_policy(classId)`

Exam backend must not introduce a second effective exam/AI policy. Turning exam off restores the AI preference saved when exam is first enabled.

## DTO

```ts
export type ExamViolationKind =
  | 'chuot_phai'
  | 'roi_trang'
  | 'toan_man_hinh'
  | 'phim_tat';
export type ExamAction = 'redo' | 'lock' | 'close';
export interface ExamSettings {
  on: boolean;
  maxViolations: number;
  lockMinutes: number;
  action: ExamAction;
  fullscreen: boolean;
  aiEnabledBeforeExam: boolean | null;
  updatedAt: string | null;
}
export interface ExamState {
  off?: true;
  count?: number;
  max?: number;
  state?: 'run' | 'dead';
  lockUntil?: string | null;
  action?: ExamAction;
  now: string;
}
```

Field names sent to RPC and routes use snake-case only at existing JSON boundaries where HTTP currently does so. Exam HTTP DTO uses camel-case.

## Routes

- `GET /api/student/exam/state?topicId=<topic>`
- `POST /api/student/exam/violation`
- `POST /api/student/exam/redo`
- `GET /api/teacher/exam`
- `PUT /api/teacher/exam`
- `GET /api/teacher/exam/violations?day=<yyyy-mm-dd>&classId=<uuid?>`
- `POST /api/teacher/exam/reset`

## Request bodies

```ts
interface ViolationRequest {
  eventId: string;
  attemptId: string;
  topicId: string;
  kind: ExamViolationKind;
}
interface RedoRequest { topicId: string }
interface TeacherExamUpdate {
  on: boolean;
  maxViolations: number;
  lockMinutes: number;
  action: ExamAction;
  fullscreen: boolean;
}
interface TeacherExamReset {
  studentId: string;
  topicId: string;
  day: string;
}
```

## Error codes

Backend errors are represented by stable machine codes in the HTTP JSON, not by Vietnamese text matching:

- `EXAM_OFF`
- `EXAM_LOCKED`
- `EXAM_CLOSED`
- `EXAM_ATTEMPT_CANCELLED`
- `EXAM_ATTEMPT_EXPIRED`
- `EXAM_ATTEMPT_FINISHED`
- `EXAM_FORBIDDEN`
- `EXAM_INVALID_INPUT`
- `EXAM_CONFLICT`

HTTP status mapping:

- `400` invalid input
- `403` wrong role/ownership or AI blocked
- `409` cancelled/finished/locked/closed/conflict
- `410` attempt expired

## Transaction and replay rules

- Violation and submit use the same attempt/class/topic/day lock and transaction.
- `eventId` is globally unique for replay dedupe.
- Events less than 1500 ms apart for one attempt are deduped.
- The server owns count, dead state, lock expiry and cancellation.
- A violation only applies to `attempt.status = active`, exact owner, class, topic and current VN day.
- `done`, `cancelled`, and `expired` attempts cannot be cancelled or changed by later violations.
- When dead, create one `submissions(status='cancelled', score=null, passed=null)`, set attempt cancelled and delete only that attempt draft.
- Replay of an old attempt remains cancelled after exam unlock/reset/new attempt.
- Purge history must not fail on exam foreign keys or leave orphaned log rows.

## Integration patch for D

D must:

1. Register `registerStudentExam(app,{db,config})` and `registerTeacherExam(app,{db,config})` in `app.ts`.
2. Add stable error mapping in `app.ts` without changing existing quiz status mapping.
3. Apply migration `20261215000750_exam_mode.sql` after `00730`.
4. Use `/api/student/exam/state` after the existing attempt start response.
5. Use `/api/student/exam/violation` for guarded violation events.
6. Use `/api/student/exam/redo` before starting a fresh attempt.
7. Keep existing `studentQuiz.ts` submit/start behavior; only route to old start/submit surfaces through the D patch.
8. Update results/history UI only to consume exam state and cancelled submission status; no answer exposure is added.
