**UI giáo viên 21/12 — đang chờ tích hợp A/B/C, chưa triển khai:** nhánh codex/teacher-editor-ui-20261221 ở worktree student-ui-20261218. Đã có quản lý Bộ đề/QuestionEditor MC-CB-Grid/required/ảnh, fullwidth mọi trang quản lý theo yêu cầu mới;245tests và Chrome fixtureUI +regression Pagesproxy/Hono/PG/offline qua, review đã xử lý một lượt. Driver API tạm phải đối chiếu A/B trước rollout. Xem [checkpoint](reviews/TEACHER_EDITOR_UI_CHECKPOINT.md). Nhánh student-ui giữ095c9c4/057439e trước khi làm UI; không deploy checkoutD:cũ.

**Bản sửa kết quả học sinh 21/12: ĐANG CHỜ HẾT CA THI để triển khai.** Modal xác nhận, nút báo hoàn thành tại kết quả và review đúng/sai từ snapshot máy chủ đã qua review,220/220tests và Chrome/offline ở nhánh codex/student-ui-20261218. Chưa áp schema00360 hoặc deploy API/Pages; không deploy lại mã cũ trong mainD:. Xem [checkpoint](reviews/STUDENT_RESULT_ACTIONS_CHECKPOINT.md).

**Online UI học sinh mới:** Pages `9212c7ca` / APIv9 / schema00350, code `7ef2929`, nhánh `codex/student-ui-20261218`. Worktree `C:\Users\HI\.codex\worktrees\student-ui-20261218\ic3moslearning`. Review206/206tests+Chrome/offline qua; xem [checkpoint UI](reviews/STUDENT_REFERENCE_UI_CHECKPOINT.md). Đóng tất cả tab cũ rồi mở lại để nhận worker mới. MainD: vẫn dirty của công việc khác, không deploy mã cũ ghi đè bản này.

**Online mới nhất 18/12:** Pages `74d7f504` / APIv9 / schema00340, code`7305fbd` trên nhánh `codex/teacher-sync-20261217`. Worktree tích hợp: `C:\Users\HI\.codex\worktrees\teacher-sync\ic3moslearning`. Tracker20/63,11đanglàm; xem [checkpoint](reviews/TEACHER_SYNC_CHECKPOINT.md). MainD: vẫn chứa thay đổi riêng chưa merge; không triển khai lại mã cũ làm mất guard offline/owner.

# Bàn giao để tiếp tục ở máy nhà — 15/12/2026

**Online offline 17/12:** Pages `e0ca4469`, code `015cceb`; worker/hash/no-cache/API owner đã xác minh trên địa chỉ chính. Không migration hoặc sửa dữ liệu thật.

**Mốc offline 17/12:** xem [checkpoint offline](reviews/STUDENT_OFFLINE_CHECKPOINT.md). Đã qua146/146tests, typecheck/build và Chrome full-network-offline qua proxy Pages thật; HS04/06 đủ tiêu chí, tracker16/63. HS03 còn ảnh NT07. Cache giao diện chỉ sau khi mở online và tải đủ; tiếp tục bản lưu trong cùng tab. Worker cập nhật chờ tất cả tab cũ đóng, không tự reload bài đang làm. Mọi request mới mang X-Study-Owner; khi tích hợp phần nhiệm vụ/kết quả phải giữ allowlist header ở Pages và kiểm tra owner trong routes/studentQuiz.ts. Nhật ký ghi rollout mới nhất.

**Phân công 17/12:** chủ dự án xác nhận có agent khác phát triển giao nhiệm vụ trong checkout `D:\GameApps\ic3moslearning`. Phần học sinh được chốt riêng tại worktree `C:\Users\HI\.codex\worktrees\student-release\ic3moslearning`, nhánh `codex/student-release-20261217`, từ `2eb7eff`; không mang route/migration/test nhiệm vụ chưa nghiệm thu sang bản này. Không reset DB local/cloud; bản nhập thật vẫn chờ giáo viên mở luyện tập.

**Online 17/12:** Pages `b73f764e`, code `665507f`, đã xác minh16JS/CSS khớp build và APIhealth/quyền. Luồng học sinh đang online tại https://ic3moslearning.pages.dev. Giáo viên kiểm tra đề riêng rồi bấm Mở luyện tập; không tự mở đề/lớp thật. Nhánh mã riêng đã lên GitHub, chưa merge với phần nhiệm vụ của agent khác.

**Luồng học sinh mới:** xem [checkpoint làm/nháp/nộp](reviews/STUDENT_PLAYABLE_CHECKPOINT.md). Đã có chọn bài, MC/CB/Grid, nháp IndexedDB theo chủ bài, queue retry và điểm sau commit; giáo viên có Mở/Tạm dừng luyện tập. 34 Forms hoãn nhập. Nhiệm vụ/lịch sử đầy đủ, ảnh và app shell offline vẫn tiếp tục; nhật ký ghi trạng thái rollout mới nhất. Probe tái hiện local: `npm run verify:student` sau khi mở Vite/Edge/local DB. Không dùng bản cũ để test thêm vì cảnh báo thi khi xem UI đã được thông báo cho chủ dự án.

**Cập nhật 17/12:** [nhập Forms trực tiếp và giao diện theo mẫu](reviews/FORMS_IMPORT_CHECKPOINT.md) đã online. Google Client ID/Test users đã cấu hình; đã kết nối Google và nhập thật TP4CD01T01 thành bản riêng 18 câu/960 điểm, chờ kiểm tra. 34 Forms khác/lịch sử còn tiếp tục. Không cần chạy bộ xuất Apps Script cũ cho luồng nhập trực tiếp. Hướng dẫn ở [GOOGLE_FORMS_SETUP.md](GOOGLE_FORMS_SETUP.md); nhật ký giữ kết quả rollout Pages mới nhất.

**Đã tiếp tục ngày 16/12/2026 theo yêu cầu chủ dự án.** Trạng thái mới nhất ở [nhật ký](reviews/IMPLEMENTATION_LOG.md), [nguồn Sheet/backend bài làm](reviews/QUIZ_SOURCE_CHECKPOINT.md) và bảng tiến độ. Đã nhập thật 538 học sinh/17 lớp/35 mục bộ đề vào cloud; bộ đề chưa mở vì còn thiếu nội dung Forms. PIN giữ riêng tại `data/pins/`, không đi theo Git. Backend bài làm mới chỉ local; đang chờ quyết định chạy bộ xuất trong Apps Script cũ. Các ghi chú tạm dừng/CLI chưa kết nối trong tài liệu này giữ để đối chiếu mốc 15/12.

Bản hiện đã online tại https://ic3moslearning.pages.dev ; [bằng chứng và phạm vi](reviews/CLOUD_PREVIEW_VERIFICATION.md). **Chủ dự án đã đăng nhập và đổi mật khẩu thành công ngày 16/12**; dùng mật khẩu cá nhân, không chạy lại lệnh xem mật khẩu tạm. Import đã chuyển vào từng chức năng; CRUD lớp/học sinh, khóa lớp và cấp/in PIN đã hoàn thiện tại [checkpoint quản lý](reviews/ROSTER_MANAGEMENT_CHECKPOINT.md). Tổng 12/63 task xong; NT-06/08 tiếp tục, chuyển lớp/trường PEND-02. Code/CLI tokens/pepper không được dùng thay mật khẩu cá nhân để đăng nhập ứng dụng. Phần dưới là mốc bàn giao 15/12, các trạng thái cũ không thay thế nhật ký hiện hành.

Tạm dừng theo yêu cầu chủ dự án sau checkpoint này. Chưa triển khai bản online, chưa nhập dữ liệu học sinh thật. Kho: https://github.com/lienpv/ic3moslearning, nhánh `feat/first-playable`. Nhánh kế thừa commit khởi tạo của `main`; không đổi nhánh `main`.

## Lấy mã và chạy thử

Cài Git, Node.js 24 trở lên và Docker Desktop; mở Docker trước. Trong PowerShell:

```powershell
git clone --branch feat/first-playable https://github.com/lienpv/ic3moslearning.git
cd ic3moslearning
npm ci
npm run setup:local
npm run supabase:start
npm run migrate:local
npm run seed:demo
```

`migrate:local` xóa rồi tạo lại DB local thử nghiệm. Chỉ dùng lúc khởi tạo hoặc khi muốn reset dữ liệu local; không chạy mỗi lần mở máy. Sau đó mở hai terminal tại thư mục dự án, chạy `npm run dev:api` và `npm run dev:web`. Mở http://localhost:5173. Tài khoản giả lập trong [README](../README.md); đăng nhập giáo viên lần đầu phải đổi mật khẩu.

`.env.local`, tài khoản đăng nhập CLI và DB Docker ở cơ quan không đi theo Git. `setup:local` tạo secret riêng cho máy nhà, giữ nguyên nếu file đã có; không cần chép secret ở cơ quan để dùng fixture local. Mã nguồn Apps Script cũ có trong `legacy/apps-script`; export học sinh thật chưa có và không được commit vào kho.

## Trạng thái bàn giao

- Local chạy được: health qua DB thật, chọn lớp/học sinh/PIN, đăng nhập giáo viên, bắt buộc đổi mật khẩu tạm, đăng xuất và tổng quan lớp. Cookie HttpOnly, PBKDF2/pepper, giới hạn thử sai và thu hồi phiên sau reset đã có kiểm thử.
- Kiểm tra checkpoint: 24/24 tests trong 9 tệp và typecheck qua; build/fixture có kết quả trong nhật ký. Chưa nghiệm thu trực quan đầy đủ desktop/mobile hoặc tải 130 học sinh.
- [Bảng Excel tiến độ](tracking/IC3_Task_Tracker.xlsx) được lưu cùng Git: 3/63 task hoàn tất; NT-01–NT-05 mới có phần local, chưa đủ tiêu chí toàn task. [Danh mục và tiêu chí](TASK_TRACKER.md), [bằng chứng](reviews/LOCAL_PREVIEW_VERIFICATION.md).
- Chưa có luồng làm/nộp bài, điểm danh, AI, thi hoặc nhập dữ liệu thật. Lịch học bù PEND-01 tiếp tục Pending, chờ rule của chủ dự án.

## Cloud và bước tiếp theo

Supabase Singapore `rugtzfigswpodskbqflr` đã xác nhận ACTIVE_HEALTHY, region `ap-southeast-1`. CLI trên máy cơ quan đã đăng nhập và link. Đọc từ xa cho thấy chưa có bảng ứng dụng trong public và chưa có Edge Functions; dry-run chỉ liệt kê migration core, không áp migration. Không có secret cloud được ghi trong repo.

Máy nhà cần đăng nhập lại nếu tiếp tục công việc cloud:

```powershell
npx supabase login
npx supabase link --project-ref rugtzfigswpodskbqflr
```

Cloudflare mới có phiên đăng nhập trình duyệt; Wrangler chưa đăng nhập, chưa có Pages deploy. Git push checkpoint không kèm cấu hình tự triển khai. Sau khi chủ dự án yêu cầu tiếp tục: xác minh local ở máy nhà, hoàn thiện CB-02 với môi trường thử riêng và cấu hình triển khai, rồi tiếp tục NT theo bảng. Không coi dự án Singapore là đã triển khai hoặc tự reset DB cloud.

Để tiếp tục cuộc trao đổi: “Đọc plans/HANDOFF.md, plans/TASK_TRACKER.md và nhật ký; tiếp tục từ checkpoint trên nhánh feat/first-playable, hỏi tôi từng câu nếu cần quyết định.”


