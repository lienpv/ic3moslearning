# Gói B — Ảnh

## Bàn giao

- Migration: `20261215000400_teacher_media.sql`, reusing the private `ic3-quiz-media` bucket and its existing 5 MB limit for compatibility.
- `POST /api/teacher/images` accepts one PNG/JPEG/WebP/GIF up to 2 MB, validates file signatures, and stores content-addressed paths. `GET /api/teacher/images?path=...` returns a short-lived signed URL only after `teacher_media_allowed` authorizes the actor.
- Media authorization covers a teacher's own uploads, permitted shared/owned question references and the student's active/accepted review snapshots. Question writes and quiz readiness use the same path rules; media paths, not signed URLs, are stored in snapshots.
- Student quiz/review output includes question and option images. `StudyClient` caches validated image blobs by owner-scoped store, version and stable path, allowing offline reload without reusing signed URLs.

## Verification

- Targeted image API tests passed before the full run.
- New regression tests cover owner/version separation, offline reload and invalid paths.
- Typecheck and production web build passed.
- The full web run initially exposed two stale `App.test.tsx` roster mocks; updated them to the new `{status, students}` response. Final serial full web suite: **26 files / 94 tests passed**.
- No storage/database migration was applied and no live image was uploaded.

## Not included

- Orphan-media cleanup is intentionally not implemented.
- No public bucket or signed-URL persistence was introduced.
