# Gói A — API bộ đề/câu hỏi

## Bàn giao

- Migration: `20261215000500_teacher_content.sql`.
- Routes: `routes/topics.ts`, `routes/questions.ts`; validators and shared DTOs in `lib/questionRules.ts` and `packages/shared/src/teacherContent.ts`.
- Topic create/copy and question create use request receipts; topic/question edits and ordering use content versions and ETags. Private ownership and shared-topic write restrictions are enforced in the RPC layer.
- Question validation covers MC, CB and Grid, required defaults, correct answers, row points and image paths. Copy preserves question positions/required values; deleting content with version/attempt history is blocked, and topic removal updates assignment items without leaving an empty assignment.
- UI is intentionally not included in this package; the main integration owner can consume the exported DTOs and routes.

## Verification

- Targeted API tests passed before the full run.
- Typecheck passed.
- Full API run: **91 tests passed across 26 files; one suite could not initialize because no local `DATABASE_URL` is configured**. Database-backed content tests were therefore not executed.
- The migration was not applied. SQL integration and concurrent database behavior remain to be verified on an isolated test database.

## Not included

- Teacher content editor UI, legacy Forms import changes and assignment UI.
- No migration/deployment was performed.
