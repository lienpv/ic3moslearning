# Agent D - báo cáo tích hợp R1

## Worktree và base

- Base: `2662ea454dbe224344226ae8b2964c0759aebc81`
- Nhánh: `codex/r1-d-release-20261224`
- Worktree: `C:\Users\HI\.codex\worktrees\agent-d-release-20261224\ic3moslearning`
- Chưa deploy production.
- Chưa reset hoặc ghi DB production.

## Commit A/B/C đã ghép

- Agent A: `79aebae4a688fb1e3cb198824b500ad76368410d` → ghép thành `fd84108`
- Agent B contract: `230de94` → ghép thành `90c10e9`
- Agent B backend: `4de22d9217f6b1604fa039a80b8263dd3a91d941` → ghép thành `d8931c0`
- Agent C UI: `74bb09c683a1513dd37a751074c57cbaafc6eed2` → ghép thành `85f0cf9`

Trong D, DTO `packages/shared/src/exam.ts` được hợp nhất để giữ cả `ExamRedoRequest`/`ExamTeacherResetRequest` của B và DTO UI của C.

## Migration order

Không thay migration đã áp. Thứ tự migration exam:

1. `20261215000750_exam_mode.sql` - Agent B: bảng/RPC exam.
2. `20261215000760_exam_integration.sql` - Agent D: bổ sung fullscreen vào student state, đồng bộ AI/exam theo school/class, bảo vệ purge exam state/log.

D không tạo migration trong dải 00740/00749; số 00750 thuộc B và 00760 thuộc D integration.

## Glue đã ghép

- `supabase/functions/api/app.ts`: đăng ký student/teacher exam và mapping stable error code.
- `packages/shared/src/index.ts`: export exam DTO.
- `apps/web/src/pages/teacher/SettingsPage.tsx`: route `/giao-vien/che-do-thi` render ExamSettings mới.
- `apps/web/src/pages/teacher/ResultsPage.tsx`: thêm ExamViolations.
- `apps/web/src/pages/student/QuizPage.tsx`: nối runtime/guard/overlay theo attempt đang active.
- Cập nhật TeacherWorkspace test để mock `/api/teacher/exam` riêng và giữ AI trên `/api/teacher/settings`.
- Thêm fullscreen vào ExamState và RPC `exam_student_state`.

Guard chỉ kích hoạt sau server trả policy exam effective. Off state gỡ overlay/hide content. Nút redo gọi exam redo rồi start fresh existing route.

## Kiểm tra đã chạy

- `npm run typecheck`: pass.
- `npm run build`: pass.
- Targeted Vitest: 50/50 pass.
- Suite target bao gồm exam rules/API, exam guard, study cache, ExamSettings, TeacherWorkspace.

## Kiểm tra chưa chạy

- DB `127.0.0.1:65425`: không mở; Docker/Supabase local không chạy trong môi trường này.
- Migration 00750/00760 chưa được áp hoặc dry-run tại 65425.
- Race DB exam/purge chưa chạy.
- Chrome desktop/mobile chưa chạy.
- Production/Cloudflare/Supabase chưa deploy.
- Không chạy AI thật hoặc 34 Forms pending.
- Không chạy Storage production fixture.

## Finding cần review tiếp

1. Mỗi migration SQL exam chưa được parser/runtime kiểm chứng do không có DB slot.
2. RPC race/dedupe/purge/submission cancelled cần test DB tại slot riêng trước deploy.
3. Tắt/bật exam theo school/class và restore AI cần test DB theo fixture riêng.
4. Offline replay/UI chưa được Chrome verify.
5. Mục NT-07/HS-03 vẫn chờ Chrome/Storage thật theo báo cáo Agent A.

## Điều kiện trước release

Chỉ deploy sau:

1. D cấp slot loopback 65425 và chạy reset/migration 00750/00760 tuần tự.
2. Full suite và exam DB suite pass.
3. Trợ lý chính review diff ghép PASS.
4. Chrome fixture desktop/mobile pass ít nhất teacher settings, learner violation/cancel/redo, AI off/restore và history purge.
5. Có inventory/dry-run Storage và không chạy job xóa production.
