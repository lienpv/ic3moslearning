# Luồng học sinh làm, lưu nháp và nộp bài

## Hành vi đã thực hiện

- Chọn môn/bài được giáo viên mở, nhập số máy tùy chọn, làm MC/CB/Grid; xáo theo seed và gửi chỉ số gốc. Giao diện theo bản IC3/MOS cũ: thanh navy, đầu câu teal, chữ lớn, outline bên phải, đánh dấu và PREV/NEXT. Mobile có menu mục lục.
- Required dùng chung quy tắc với server: grid đủ từng dòng; câu tùy chọn có thể bỏ. Điểm tối đa 1000, chỉ hiện sau response xác nhận commit; passed=null cho luyện tập chưa gắn nhiệm vụ.
- IndexedDB phân vùng schoolId/studentId lưu snapshot công khai, lựa chọn, số máy, start request và queue. Không chứa key/điểm câu/PIN/token. Web Locks bảo vệ một tab mỗi tài khoản; chờ ngắn để cleanup của React StrictMode hoàn tất, không báo nhầm tab thứ hai.
- Lựa chọn cập nhật local và đồng bộ dirty debounce5s/max15s. Seq đang gửi không xác nhận đáp án mới hơn. Nháp server xung đột trả409; dữ liệu local được giữ/đối chiếu thay vì tự ghi đè.
- Nộp đóng băng payload trước POST, retry cùng attempt/owner. Mạng/429/5xx giữ pending; 401/403 giữ chờ chủ bài đăng nhập lại; 400/409 giữ rejected; 410 giữ expired và dừng retry. Giữ bài qua reload khi API mất mạng; kết quả đã commit trước hạn vẫn replay được sau hạn. Lượt mới bắt đầu trống.
- Giáo viên có Mở/Tạm dừng luyện tập ở bộ đề riêng. Server kiểm tra readiness/hash/owner/session dưới khóa; teacher không sửa kho chung. Không tự mở đề/lớp thật trên cloud. Ảnh/hot chưa đủ hỗ trợ vẫn chặn phát.

## Bằng chứng kiểm tra

135 tests trong35 tệp, typecheck và build:pages qua ở checkpoint dev. `npm run verify:student` là probe được lưu trong repo, giới hạn DB localhost65422 và tạo/dọn riêng dữ liệu giả.

Chrome với API Edge/PostgreSQL/IndexedDB local thật đã kiểm tra: teacher mở đề; chọn đáp án rồi reload vẫn giữ; tab thứ hai bị chặn; server commit xong nhưng mất phản hồi, reload chỉ một submission; bỏ câu tùy chọn được700/1000 theo server; số máy giữ qua reload; tài khoản B không thấy/gửi bài A; mất mạng API rồi reload vẫn giữ pending; nối lại gặp410 dừng, reload không tự nhận bài muộn; fresh không mang đáp án cũ. Desktop1440×1000/mobile390×844 không pageerror/tràn ngang. Không fixture cloud, không kiểm thử tải130 em.

## Review cuối và fix pass

Reviewer có4 Important, đã tái hiện và sửa trong một pass:

1. Lỗi ghi IndexedDB tạm thời làm queue không retry được: flush thử lưu bền lại trước gửi. Regression lỗi quota → phục hồi → một POST/kết quả.
2. SQL từng bỏ qua seq cũ nhưng trả204, khiến client báo nhầm đã đồng bộ và mất lựa chọn khi mở lại: RPC mới trả409 cho seq cũ hoặc cùng seq/khác payload; cùng seq/cùng payload vẫn204. Đây là thay đổi phản hồi có chủ đích, giữ local để đối chiếu.
3. Chọn fresh có thể dùng pending resume fresh=false: từ chối rõ để xác nhận lượt cũ trước, không âm thầm trả đáp án cũ dưới nhãn lượt mới.
4. Bootstrap /auth/me đến muộn có thể đổi UI về actor cũ: generation guard từ lúc bắt đầu login và khi login/logout/reload; test cả khoảng giữa POST login và GET actor.

Một phát hiện Minor về đọc toàn body trước giới hạn được nâng mức vì request chưa xác thực DB có thể gây cấp phát quá lớn; reader nay chặn200byte khi đọc, regression stream chứng minh dừng sớm. Hai Minor giữ để sau: nút Xem bài trong queue cũ đang định vị theo topic (sau fresh có thể mở lượt mới); terminal draft410/conflict cần lối xử lý trực tiếp rõ hơn. Không mất payload trong hai ca này. Không lặp review.

## Phạm vi còn tiếp tục

34 Forms nhập sau theo chủ dự án. Nhiệm vụ, lịch sử/xem lại đầy đủ, thi/AI và ảnh/SW còn tiếp tục. Cache hiện là snapshot/nháp có chủ; chưa tuyên bố toàn bộ app khởi động khi máy mất mạng hoàn toàn hoặc Cache Storage ảnh đã hoàn tất. Test reload offline chỉ chặn API học sinh, không chặn tải shell/auth. HS-03/06/08/09/10 giữ Đang làm theo phạm vi này.

Ruling về phụ thuộc: HS-02 cần hợp đồng nhập và một đề hợp lệ, đã có qua Forms thật; không cần chờ nhập đủ34 Forms/lịch sử của NT-08 đã được hoãn. Bỏ cạnh cứng NT-08→HS-02, giữ NT-08 mở. HS-05 phụ thuộc HS-01/02 và đủ tiêu chí sau backend+UI+E2E; HS-04 còn giữ phụ thuộc cache đầy đủ và chưa đóng.

## Đối chiếu UI cũ và sự cố đã thông báo

Theo lời mời xem lớp4.2 đã mở/giao bài, đã xem selector và runner cũ. Khi đóng màn tham khảo, hệ thống cũ đang bật thi và hiện1/10 cảnh báo rời trang cho tài khoản đang chọn. Đã thông báo ngay cho chủ dự án, dừng thao tác bản cũ; chưa chọn đáp án/nộp bài, không tự xóa/reset cảnh báo. Không đưa tên học sinh vào repo. Các kiểm tra tiếp theo chỉ dùng local/synthetic.

Rollout cloud/Pages và tiến độ cuối ghi trong IMPLEMENTATION_LOG.md; trước khi giáo viên bấm Mở luyện tập, bộ đề thật vẫn ở trạng thái chờ kiểm tra.

## Rollout học sinh đã xác minh — 17/12/2026

Code commit665507f ở nhánh codex/student-release-20261217 đã đẩy lên origin. Pages production b73f764e được triển khai từ commit này, địa chỉ chính https://ic3moslearning.pages.dev. Nhánh production cấu hình của Pages vẫn feat/first-playable; đây là nhãn đích triển khai thủ công, không phải thao tác merge vào nhánh Git đang có agent khác làm.

Probe HTTPS: home/teacher route/student deep route200;16 tài nguyên JS/CSS khớp SHA256 với dist mới; health200/db=true; student topics và availability chưa đăng nhập401; Origin sai403; chuyển lớp/trường deferred404. Không đăng nhập học sinh thật, không thêm fixture cloud hoặc mở đề/lớp thật. Nhiệm vụ/lịch sử đầy đủ/ảnh/app-shell offline vẫn còn trong bảng theo dõi. 34 Forms tiếp tục hoãn nhập.

Worktree riêng đã xanh135/135 trong35files, typecheck/build:pages qua. E2E Chrome local thật đã có bằng chứng ở checkpoint trên; chưa đo tải130 em. Snapshot Excel14/63hoàn tất,10đang làm; không ghi đè workbook của agent nhiệm vụ sau khi tách.
