# Agent A - báo cáo Storage/ảnh/cache

## Worktree và base

- Base: `2662ea454dbe224344226ae8b2964c0759aebc81`
- Nhánh: `codex/agent-a-storage-20261224`
- Worktree: `C:\Users\HI\.codex\worktrees\agent-a-storage-20261224\ic3moslearning`
- Không deploy, không xóa Storage production, không chạy migration mới.
- Không sửa `StudentWorkspace`, `StudyClient` integration surface, `app.ts`, `routes/studentQuiz.ts`, `lib/api.ts`, `QuizPage.tsx`, `SubmittedReviewPage.tsx`, `HistoryDrawer.tsx` hoặc các file ghép chung khác.

## Bảng NT-07 / HS-03

| Mục | Hiện trạng đã chứng minh | Kết luận |
|---|---|---|
| Upload ảnh editor | Magic-byte/MIME, giới hạn 2 MB và path ổn định đã có test | Đạt ở mức unit/API |
| Xem trước giáo viên | Signed URL riêng, owner kiểm tra qua RPC | Đạt ở mức unit/API |
| Ảnh học sinh theo phiên bản | RPC kiểm tra owner, phiên bản attempt/snapshot và thời hạn/attendance đã có test DB khi slot local sẵn sàng | Đạt contract; DB slot chưa cấp trong worktree này |
| Cache học sinh | Cache blob theo owner/version/path; cache cũ được chuẩn hóa; eviction 20 MB; URL object được thu hồi khi evict/session stop | Hoàn thiện ở client |
| Sai owner/account | Cache owner prefix và RPC/header `X-Study-Owner` chặn account khác | Hoàn thiện ở unit; cần Chrome/production thật để closure |
| Copy/snapshot | Copy giữ image path; snapshot attempt giữ đường dẫn và quyền đọc exact version đã có DB test | Đã có bằng chứng hiện hành, không đánh Hoàn tất nếu chưa chạy production |
| Offline | Blob cache được nạp lại bằng IndexedDB/client store mà không gọi signed URL | Unit đạt; chưa có Chrome offline thật trong worktree |
| Signed URL hết hạn | Fetch signed URL không cache credential/token; học sinh cache blob và retry signed URL khi cần | Cần chạy Chrome thật; không tự xác nhận production |
| Orphan Storage | Module inventory dry-run kiểm đếm reference question/options/snapshot/copy/live preview | Có kiểm kê; chưa có chính sách retention hoặc job xóa |
| Nhập Forms | Giữ luồng Forms hiện có; không nhập 34 Forms pending | Không làm |

## Bằng chứng hiện hành

- `plans/reviews/ASSIGNMENT_CHROME.md`: ảnh đã chạy Chrome local/production trong rollout trước.
- `plans/reviews/FORMS_IMPORT_CHECKPOINT.md`: 1 Form thật đầu tiên đã nhập, 18 câu; 34 Form còn lại pending.
- `plans/reviews/QUESTION_BANK_ROLLOUT_20261223.md`: copy và ảnh survive nguồn bị thu hồi ở smoke production.
- `plans/reviews/QUESTION_BANK_HISTORY_PURGE_20261224.md`: cache thiết bị offline không cam kết dọn; data remote purge không dọn cache máy.

## Phần đã triển khai

- `apps/web/src/lib/mediaCache.ts`
  - `mediaCacheKey(owner, versionId, path)`
  - Chuẩn hóa cache cũ về cache key owner-isolated
  - Eviction theo dung lượng, bảo vệ key đang dùng
- `apps/web/src/lib/studyClient.ts`
  - Cache blob, owner và version được lưu cùng entry
  - Cache legacy được migrate khi init
  - Blob URL evicted được revoke
  - Blob URL của toàn session được revoke trong `stop()`
- `tools/media/inventory.ts`
  - Đầu vào object + references
  - Chỉ trả danh sách orphan/referenced, không xóa
- Test: media cache, storage route, upload, student cache/offline, copy media.

## Contract hàm/cache cho D

```ts
mediaCacheKey(owner: string, versionId: string, path: string): string
normalizeMediaCache(owner: string, media: Record<string, CachedMediaEntry<Blob>> | undefined): Record<string, CachedMediaEntry<Blob>>
evictMediaCache<T extends {blob: Blob; createdAt: number}>(media: Record<string, T>, maxBytes: number, protectedKey?: string): Record<string, T>
```

`StudyClient.loadImage(path, versionId)` vẫn giữ interface hiện tại và trả `blob:` URL. D chỉ ghép module hiện có; không thay signature public.

## Patch ghép cho D

- Không cần patch ghép chung cho contract này.
- Nếu D cần cache owner-isolated, giữ `StudyClient(owner, studyStorage, gate.send)` hiện có.
- Giữ `X-Study-Owner: schoolId/userId` trên mọi request `/api/student/images`.
- Không lưu signed URL vào cache; chỉ lưu blob + MIME.
- Không thay `PrivateQuizImage`, `StudentWorkspace`, `StudyClient` public.

## Kiểm tra

- `npm run typecheck`: pass
- 31 test mục tiêu: pass
- DB 65425: không chạy vì worktree chưa được cấp slot/không có cấu hình DB ở worktree này
- Chrome/Storage production: chưa chạy trong worktree này

## Orphan/dry-run

Inventory chỉ là công cụ kê dry-run. Cần source of truth bằng dữ liệu/slot local hoặc kết quả query production do D/owner duyệt. Chưa tạo migration, không tạo job xóa và không gọi delete object.

## Khóa closure

- NT-07 còn chờ Chrome/Storage production thật sau integration final.
- HS-03 còn chờ đổi tài khoản/offline Chrome và đối chiếu signed URL/ảnh copy/snapshot.
- Không đóng toàn GV/HS.
