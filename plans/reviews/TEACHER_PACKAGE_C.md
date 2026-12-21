# Gói C — Điểm danh thường/TKB

## Bàn giao

- Migration: `20261215000600_attendance_regular.sql`, reusing existing enrollment, attendance, timetable and period-time tables.
- Routes: regular attendance read/write, return-to-study, session deletion, timetable read/write and school period-time read/write.
- Attendance writes are transactional, validate date/period/student membership, prevent slot overlap and use per-request receipts for retry. Enrollment periods are normalized; supplementing a late enrollment backfills absence marks only across the affected historical interval.
- Locked-class roster and direct student lookup share the same eligibility rule; unslotted sessions use save time, otherwise the latest scheduled slot wins.
- Teacher UI pages cover attendance, timetable versions and period times. `useAutoClass` reads timetable/period-time APIs and surfaces fetch failures. Draft timetable edits are not sent until Save.
- Database integration coverage was added for receipt replay/conflict, overlap, off/return, ownership, timetable and period times.

## Verification

- Targeted API/UI/shared tests passed before the final test pass.
- Typecheck passed; web production build passed.
- Database target check found no configured integration database. DB tests were not run and migrations were not applied, to avoid touching shared databases.
- The login integration test was updated, but its database execution is also pending an isolated test database.

## Not included

- Makeup-calendar/PEND-01, historical attendance import and legacy schedule migration remain out of scope.
- No server deployment or live-data test was performed.
