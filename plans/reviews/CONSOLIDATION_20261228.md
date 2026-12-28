# Hợp nhất dự án và phát hành — 28/12/2026

## Thư mục và nguồn đã ghép

Thư mục chuẩn: D:/GameApps/ic3moslearning, nhánh main. Từ nay mở dự án và tiếp tục công việc tại đây. Không lấy HEAD cũ của worktree lịch sử làm nguồn phát hành.

- Đã lưu 79 tệp chưa commit của checkout cũ vào nhánh codex/archive-main-before-consolidation-20261224, commit fa95d63. Bản sao byte/hash nằm trong .superpowers/sync-main-20261224/before, bị loại khỏi Git.
- Kiểm kê cả 8 worktree ngoài dự án chính: không có thay đổi chưa commit.
- Nhánh teacher-integration 67fe49e cung cấp toàn bộ bản đã online trước đó và kế hoạch bàn giao. Nhánh D dfc1fda đã cherry-pick A 79aebae, B 230de94/4de22d9 và C 74bb09c. Đã merge hai nguồn này tại thư mục chính, commit 81a858d.
- student-release 67aa7bc, teacher-sync b22e68e và teacher-editor 8899765 đã có trong lịch sử bản tích hợp. teacher-completion a4e5eaa đã được tích hợp và sửa ở các commit trước; không ghép đè bản cũ.
- 55 tệp code từ phần chưa commit: 40 khớp nội dung từng có trong lịch sử; 15 đã đối chiếu và là bản cũ trước các sửa về receipt, quyền riêng/chung, kiểm tra ngày, xóa kết quả, múi giờ, thống kê và in. Giữ bản mới đã sửa; toàn bộ bản cũ vẫn khôi phục được từ nhánh lưu trữ.

## Sửa lỗi khi review bản D

1. Migration thi dùng tên cột on chưa quote nên không cài đặt được; GET khai báo stable lại ghi dữ liệu. Đã bỏ nguồn bật/tắt thứ hai, GET chỉ đọc, dùng đúng schools.exam_enabled/classes.exam_enabled.
2. Cấu hình mới làm mất phạm vi lớp và tắt AI cả trường khi một lớp thi. Đã giữ bộ chọn trường/lớp, cập nhật tham số không sửa công tắc, giữ nguyên preference AI và chỉ mask theo lớp thi.
3. Cảnh báo hiện ngay khi nhận policy/poll; countdown không đóng đúng; khóa không chạy thời gian. Đã sửa reducer, timer tab hiện, clock monotonic dựa thời gian server và portal overlay ngoài phần bị ẩn.
4. Queue tạo eventId mới khi mất phản hồi, dùng chung tài khoản và có thể bỏ event mới nối thêm. Đã lưu cùng eventId trước gửi, khóa theo owner, kiểm tra X-Study-Owner, tuần tự hóa replay và bỏ sự kiện lỗi cuối cùng.
5. Bổ sung khóa đồng bộ với start/submit/purge; chặn bypass fresh khi bị khóa/đóng; replay sau hủy vẫn idempotent, lượt cũ không hồi sinh và lượt mới trống.
6. Bài hủy có trạng thái riêng, score/passed null, giữ local để đối chiếu và không tính đạt. Preview/purge bao gồm log/state thi trong phạm vi và hash chống thay đổi.
7. Bộ đóng gói Supabase bỏ sót import viết sát ký tự. Đã chuẩn hóa import module exam; lần bundle lỗi không thay API online. Lần triển khai sau thành công.
8. Vitest loại trừ .superpowers để không chạy nhầm bản sao lưu; kịch bản Chrome chờ đúng phản hồi lưu và dialog xác nhận lượt mới hiện hữu.

9. Kiểm thử cuối tái hiện redo xóa cảnh báo khi lượt chưa hủy. Migration 00761 chỉ cho phục hồi lượt dead (retry count 0 không thay đổi), giữ số vi phạm thật khi đổi ngưỡng và UI chỉ coi đã hủy khi server xác nhận. Regression RED trước sửa, full suite GREEN sau sửa.

## Kiểm chứng

- Toàn bộ 460/460 tests trong 101 tệp đạt trên PostgreSQL 16 thử riêng 127.0.0.1:65425; áp được từ đầu toàn bộ 33 migration. Không reset DB local 65422 hoặc production.
- Nhóm thi/purge/hook/menu: 45/45 đạt, gồm race submit/violation, replay, quyền, fresh blank, AI theo lớp và purge chống stale preview.
- Sau chuẩn hóa import: 9/9 API/rules/RPC-adapter tests đạt; typecheck đạt. Vite và Pages Functions build đạt.
- Chrome local bị phần mềm quản lý máy chuyển sang ApprovedWebList. Không dùng kết quả này để đánh lỗi sản phẩm. Chrome trên chính địa chỉ production sau đó đạt: policy lớp, tải đầu không cảnh báo giả, vi phạm/hủy, redo qua dialog, lượt mới trống, nộp thành công, cấu hình giáo viên desktop/mobile 390 px. Không native alert hoặc lỗi JavaScript.
- Smoke API online kiểm tra close/redo/reset, bài cũ vẫn bị từ chối sau mở khóa và lịch sử bài hủy giữ null điểm. Chỉ dùng trường/lớp/học sinh tổng hợp riêng; fixture đã dọn.
- Cả 31/31 bảng public bật RLS; anon/authenticated không có quyền thực thi RPC exam. Đã đối chiếu 43 tài nguyên JS/CSS/worker production với build; số lượng các bảng cũ và Storage không đổi sau khi dọn fixture. Đây là đối chiếu số lượng, không phải so sánh từng dòng dữ liệu cá nhân.
- Tệp kết quả máy ở .superpowers/sync-main-20261224: full-tests-final2.log, exam-fix-tests2.log, online-smoke-result.json, online-verification.json và ảnh Chrome. Các tệp này bị loại khỏi Git.

## Bản online

- Mã ứng dụng: 484df5b; Pages production: ce142d48.
- Địa chỉ: https://ic3moslearning.pages.dev và /giao-vien.
- API Supabase project rugtzfigswpodskbqflr (Singapore); migration 20261215000750, 20261215000760 và 20261215000761 đã áp. Không seed lớp thật, bật thi lớp thật hoặc đổi dữ liệu học sinh thật.
- Cloudflare là project Direct Upload; nhãn production vẫn feat/first-playable theo cấu hình hạ tầng cũ. Đây là nhãn triển khai, mã nguồn chuẩn đã ở main trong thư mục D, không phải checkout feat/first-playable cũ.
- Đích lưu mã: GitHub lienpv/ic3moslearning, nhánh main. Commit tài liệu sau 484df5b không thay tài nguyên ứng dụng đã phát hành.

## Tiến độ và giới hạn

Đã đồng bộ 63 task giữa Markdown, JSON và Excel: 21 Hoàn tất, 18 Chờ nghiệm thu, 10 Đang làm, 4 Chờ xử lý, 10 Chưa làm. NH/LS/R1 là task con, không tăng mẫu số 63.

DD-06 có UI hoàn tất online từ 23/12, nhưng task tổng được ghi Chờ nghiệm thu do DD-03/DD-04/NT-09 chưa đóng. Cách này tránh số tổng và cảnh báo thiếu hồ sơ lệch nhau. Những chức năng đã có không bị coi là Chưa làm chỉ vì bảng cũ chưa cập nhật.

NT-07/HS-03 giữ Đang làm: mã R1-A đã ghép/test, chưa chạy lại Storage online. Bộ duyệt tự động từ chối tải toàn bộ dữ liệu production và truy xuất API key; các thao tác đó không thực hiện. Chỉ lưu schema cùng số lượng tổng để đối chiếu, không có bản sao dữ liệu cá nhân hoặc kiểm chứng khôi phục đầy đủ. Không có job xóa Storage.

34 Forms, đối chiếu lịch sử/thang điểm cũ, lịch học bù riêng, chuyển lớp/trường, AI đầy đủ, thử tải 130 em và nghiệm thu 3 lớp vẫn chưa hoàn thành. Không tự nhập lại đề đã được người dùng xóa. Đây là bản chạy thử có các chức năng đã ghép, không tuyên bố hoàn tất toàn hệ thống.
