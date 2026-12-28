# Bàn giao song song — giao diện học sinh

## Mốc nguồn và quyết định đã chốt

Nguồn hiện hành: `C:\Users\HI\.codex\worktrees\student-ui-20261218\ic3moslearning`, nhánh `codex/student-ui-20261218`. Commit đã push: `8dcd3c6`, nhưng nhiều thay đổi mới còn trong working tree. Đọc và bảo toàn working tree này; không tạo checkout từ riêng8dcd3c6 rồi nhận đó là toàn bộ mã mới. Không git reset/clean/checkout chuyển branch hoặc overwrite mã chưa commit. Checkout `D:\GameApps\ic3moslearning` còn có công việc của agent khác, không dùng nó để deploy.

Production: Pages74d7f504/code7305fbd, APIv9/schema00340. UI mới CHƯA deploy. Tracker20/63hoàn tất,11đang làm. Teacher integration đã190/190tests55files+Chrome/offline qua. Bản UI hiện đã có HistoryDrawer, SearchSelect, sửa Grid/kết quả/selector và migration00350student_ui_context (chỉ DB thử). Lượt cuối: App/LoginPanel11tests và typecheck qua; trước đó HistoryDrawer2,web62 vàDB11 qua. Full suite/build/Chrome CHƯA chạy lại sau nhóm thay đổi mới nhất.

User yêu cầu: bám sát https://lienpv.github.io/ic3learning/index.html và `legacy/apps-script/student/Index.html`; không tự thêm text/tính năng. Giữ PIN đã chốt. Số máy KHÔNG BẮT BUỘC, giữ ở màn chọn bài (user vừa quyết định). Chủ dự án cho phép test bất kỳ học sinh4.2 và đã tắt thi tạm10phút; cửa sổ xem mẫu đã kết thúc, đã về danh sách rồi đóng tab khi thi tắt, không chọn đáp án/nộp. Không dùng thời hạn10phút như quyền vô thời hạn để mở bài thi thật. Dùng nguồn cũ và synthetic local cho kiểm thử tiếp; không giả định thi còn tắt.

Giữ X-Study-Owner ở transport/Pages/API; không cache API, không skipWaiting/reload giữa bài; không xác nhận nộp trước ACK; ngày/hạn/ngưỡng theo server. 34Forms, ảnhNT07, AI và thi chưa phải phạm vi bổ sung của gói này. Không thêm nút giả. Xem lại bản lưu trên máy chưa đồng nghĩa đã hoàn thiện chấm đúng/sai từng câu/cross-device review; nêu rõ giới hạn, không giả lập dữ liệu.

## Agent A — Hoàn thiện diện mạo theo mẫu

Được sửa: `apps/web/src/student-reference.css`, `pages/student/history-drawer.css`, các CSSstudent-workspace/student-quiz/task-summary nếu cần; `components/FullscreenButton.tsx` (chưa tồn tại, lệnh tạo trước bị chặn), phần shell trực quan của `App.tsx`. Không đổi auth callbacks, PIN, API hoặc logic StudyClient. Không sửa component/tệp test thuộc B.

Mục tiêu: đối chiếu desktop/mobile cho login, chọn bài, nhiệm vụ, lịch sử, câuMC/CB/Grid, kết quả. Sửa clipping/font/spacing/scroll/banner/footer/dialog theo nguồn. Hoàn thiện nút fullscreen thật như mẫu nếu trình duyệt hỗ trợ, không tạo giả. Giữ số máy optional ở selector. Không tự thêm câu chữ. Khi cần đổi className/DOM, báo B trước để tránh xung đột.

Kết quả bàn giao: danh sách tệp đổi, screenshot local trước/sau (không dữ liệu học sinh thật), các khác biệt có chủ đích/điểm cần user quyết định. Chỉ kiểm tra nhanh phần mình; dành full suite/build/Chrome tổng cho C sau khi A+B chốt.

## Agent B — Luồng và điều khiển học sinh

Được sửa: `components/SearchSelect.tsx`, `components/LoginPanel.tsx` cùng test, `pages/student/StudentWorkspace.tsx`, `HistoryDrawer.tsx`, `QuizPage.tsx` cùng test; `App.test.tsx` nếu selector đổi. Không sửa CSS/App.tsx hoặc migrations của C.

Mục tiêu: rà/sửa lỗi thực tế của combobox tìm tại client, giữ đúng IDnhư5.10, chọn lớp/tên và tải lại danh sách; modal lịch sử/focus/thoát và chỉ mở bản lưu đúng lượt/owner; Grid select giữ index, required/optional; ACK/offline/fresh/cookie-owner không hồi quy. Giữ số máyoptional. Không triển khai mới AI/thi/ảnh/reviewserver nếu chưa có scope. Báo rõ featurechưađủ như lịch sử xem đáp án đúng, không tạo nút hứa chức năng chưa có.

Bổ sung regression vào các hành vi mới/sửa lỗi có ảnh hưởng dữ liệu; gom fix liên quan rồi chạy targeted tests một lượt. Không thực hiện full suite/build/Chrome khi A còn thay nguồn. Bàn giao diff, lệnh+log test và các giới hạn.

## Agent C — Context/API, kiểm thử tích hợp và chuẩn bị rollout

Được sửa: `supabase/migrations/20261215000350_student_ui_context.sql`, testDB/context và `packages/shared/src/tasks.ts` (phối hợp B khi đổi DTO), `tools/scripts/verifyStudentFlow.ts`/probe riêng. Không sửa frontend A/B; lỗi tìm thấy trả đúng agent sở hữu. Đọc review checkpoint teacher trước.

Trước tiên review00350: chỉ trả className/grade của lớp được auth; giữ SECURITYDEFINER/search_path/grants; khôngmởquyền anon/authenticated; không thayngày/ngưỡng/count. Không sửa migrations đã áp production00340trởvềtrước.

Sau khi A+B đã chốt nguồn, C giữ lượt kiểm thử duy nhất, không để nguồn đổi giữa lượt: `IC3_TEST_DATABASE_URL=postgresql://postgres:teacher-sync-local-only@127.0.0.1:65425/postgres`; dedicated container `ic3-teacher-sync-fresh-20261218` label `ic3.task=teacher-sync-fresh-20261218`, bindloopback65425. Xác minh nhãn/cổng trước khởi động. Đây là mật khẩu synthetic local, không phải secret cloud. Không reset/mutate DB65422 hoặc cloud. Không chạy npm run migrate:local/migrate:test (reset DB dùng chung).

Chạy một lượt tổng: npmtest →typecheck→build:pages→verify:offline (port5175, không chạy trùng preview). Dùng synthetic fixture; xác minh login/search/reload/optional machine, selector, Grid/chấm, ACK/mấtphảnhồi, history/frozenqueue, fullOffline/cookieOwner/410/newblank/workerwaiting, teacher regression, desktop/mobile/PDF. Ghi exit code, sốtest, screenshots và lỗi console. Nếu có nhiều lỗi, gom theo chủ sở hữu A/B để sửa rồi chạy tổng lại một lần cho nhóm thay đổi đó. Không tự nhận pass khi cònfail. Không seed/dùng PIN hoặc nộp thử trên học sinh thật.

Sau kiểm thử: cập nhật bằng chứng/đề xuất trạng thái tracker, chuẩn bị dry-run00350 và đúngartifactdeploy. Chưa deploy trước khi Codex chính review diff và bằng chứng. Không tự đóng HS08 nếu còn thiếu acceptance; không chép nguyên workbook của agent khác. Không forcepush hoặc merge vào checkoutD:dirty. Không đưa secret/PIN/tên học sinh thật vào Git/log/screenshots.

## Cách phối hợp / review

A và B có thể làm song song theo quyền sở hữu tệp; C reviewbackend trước và chờ hai bên xong mới chạy tổng. Không agent nào commit toàn workingtree bằng gitadd. nếu còn agentkhác đang sửa: chỉ stage tệp mình sở hữu và kiểm tra diff staged. Có thể để Codex chính gom commit sau review. Mỗi agent gửi báo cáo ngắn với đường dẫn tệp/log/screenshot; Codex chính sẽ review và giao một nhóm fix cuối trước rollout.

Trở ngại hiện tại của phiên chính: auto-review hết hạn mức sử dụng, từ chối thực thi bước tiếp theo; không phải kết luận thao tác unsafe. Không lách kiểm duyệt bằng công cụ/đường dẫn khác. Công việc đã ghi trong worktree và ghi chú phối hợp; agent khác chỉ tiếp tục qua quyền/cơ chế phê duyệt hợp lệ của phiên mình.

## Review sơ bộ của phiên chính

Đọc thêm `plans/reviews/STUDENT_UI_INTEGRATION_REVIEW.md` trong checkoutD: (không phải đườngdẫnC:worktree). Có4caB cần tái hiện: staleGET ghiđè tiếnđộ; ACKreportngàycũ đánhdấutaskngàymới; errorcũ khôngclear sau refreshthànhcông; lỗi reportbịẩnsaudialog. B được sở hữu thêm studyClient.ts vàtest cho2ca đầu. C có hướngdẫn reviewmetadata và rollouttốithiểu (không cần deployAPI lại nếunguồnAPIkhôngđổi). Phiên chính không sửa mã A/B/C trong lúc các gói chạy.
