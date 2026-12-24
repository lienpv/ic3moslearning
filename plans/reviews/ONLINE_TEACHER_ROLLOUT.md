# Đồng bộ bản tích hợp lên online ngày 22/12/2026

Địa chỉ production https://ic3moslearning.pages.dev và trang giáo viên https://ic3moslearning.pages.dev/giao-vien.

Mã nguồn phát hành cde0f44 trên nhánh codex/teacher-integration-20261221, đã đẩy lên GitHub. Pages deployment 59dcb2f3. API Supabase triển khai trên project rugtzfigswpodskbqflr tại Singapore.

## Nội dung phát hành

- Gói giáo viên A/B/C và các sửa lỗi tích hợp, gồm soạn đề, ảnh riêng tư, điểm danh, buổi bù, thời khóa biểu và giờ ra vào lớp.
- Luồng giao bài, làm bài, nộp bài bằng dialog, xem lại đáp án và báo hoàn thành.
- Giao diện quản lý dùng toàn chiều rộng.
- Cấu hình PIN, thi và AI theo trường hoặc từng lớp. Tự tính trạng thái AI hiệu lực và giữ lựa chọn trước khi thi.
- Sửa import module cho Deno và chuẩn hóa phản hồi chuyển hướng khi lưu giao diện ngoại tuyến trên Cloudflare.

Đã áp tuần tự 9 migration từ 20261215000360 đến 20261215000650. Đã sao lưu dữ liệu và schema public trước cập nhật trong thư mục cục bộ .superpowers/deploy-20261222, được loại khỏi Git.

## Kiểm chứng production

API health trả 200 JSON với db=true. Các API phiên, cấu hình giáo viên và cấu hình học sinh trả 401 khi chưa đăng nhập. API dùng Cache-Control no-store. Cả 26 bảng public đều bật RLS.

Chrome online xác nhận hai lớp thử độc lập có trạng thái thi/AI đúng, cấu hình giữ sau khi tải lại trang, đăng nhập được khi tắt PIN và phiên chọn tên bị thu hồi khi bật lại PIN. Giao diện ở chiều rộng 390 px hiển thị vừa màn hình.

Trước phát hành, bộ hồi quy đạt 303/303 kiểm thử. Sau sửa import, 11 kiểm thử module chia sẻ đạt. Bộ service worker có 4 kiểm thử đạt, gồm phản hồi index.html qua chuyển hướng HTTP thật.

Luồng giải thích AI và giám sát thi đầy đủ vẫn theo các task Plan 5/6. Công tắc và API trạng thái hiệu lực đã có trong bản online.

Chrome production đạt toàn luồng giáo viên tạo đề, tải PNG lên Storage private, mở luyện tập, giao nhiệm vụ. Học sinh thấy ảnh, tải lại ngoại tuyến, nộp bài bằng dialog và xem lại đạt 1000/1000. Snapshot giữ đường dẫn ảnh ổn định. Đã xóa dữ liệu và ảnh thử qua Storage API. Bằng chứng máy lưu tại .superpowers/deploy-20261222/online-settings và online-media.

## Hai tab giáo viên và học sinh

Bản sửa f185a06, Pages 6f539fed, đã online ngày 22/12/2026. Hai vai trò dùng cookie HttpOnly riêng. Các API chọn cookie theo đường dẫn, còn me/logout nhận vai trò từ giao diện qua Pages proxy. Quyền vẫn do phiên và RPC xác định. Phiên giáo viên cũ được chuyển sang cookie riêng khi khôi phục.

Chrome cục bộ và production cùng xác nhận hai trang trong một browser context đăng nhập đúng vai trò, giữ phiên sau reload, giáo viên giữ phiên khi học sinh đăng nhập/đổi học sinh, học sinh giữ phiên khi giáo viên đăng xuất. Các kiểm thử API/DB đăng nhập, đăng xuất, tương thích cookie cũ, chặn cookie lỗi/trùng và proxy đạt. Typecheck và build đạt. Dữ liệu thử đã dọn. Kết quả máy và ảnh lưu trong .superpowers/deploy-20261222/two-tabs-local và two-tabs-online.

Trình duyệt có tab cũ đang giữ service worker cần đóng các tab ứng dụng một lần rồi mở lại để kích hoạt bản cập nhật.

Bản sửa 873d2e1, Pages 9b4ef170, tách ô tìm lớp/tên ra khỏi form PIN và dùng input tìm kiếm có autocomplete off. Form giáo viên có tên và trường credential riêng. 14 kiểm thử LoginPanel/App, typecheck và Pages build đạt. Kiểm thử Chrome production xác nhận chọn lớp/tên và hai phiên độc lập vẫn hoạt động. Người dùng dừng điều khiển Chrome bằng Esc nên chưa xác nhận lại popup của trình quản lý mật khẩu trên hồ sơ Chrome đang lưu tài khoản.

Bổ sung d04ff68, Pages 37ac85e9 — sửa trường hợp tab học sinh đang chạy giao diện cũ không gửi X-Session-Role. Pages proxy lấy phạm vi từ Referer cùng origin cho me/logout khi thiếu header. Header tường minh được giữ nguyên; Referer khác origin bị bỏ qua. 12 kiểm thử proxy/phiên, typecheck và Chrome cục bộ đạt. Chrome production tái hiện đúng chuỗi mở học sinh trước, mở và đăng nhập giáo viên, reload học sinh trước khi đăng nhập học sinh; tab học sinh giữ URL và form của mình. Kiểm thử mô phỏng client cũ bỏ header vai trò cũng đạt đăng nhập, reload và đăng xuất độc lập, không có lỗi JavaScript. Dữ liệu thử đã dọn.


Bản f6a4424, Pages 12258f69 — đã sửa ô PIN hiện trước khi chọn lớp. UI chờ chính sách lớp, chặn đăng nhập khi chưa tải được và tải lại chính sách khi tab được focus/hiển thị. 16 kiểm thử LoginPanel/App, typecheck và Pages build đạt. Chrome production xác nhận ẩn PIN ban đầu, tắt PIN toàn trường thì lớp không hiện ô PIN, bật/tắt từ tab giáo viên rồi quay về tab học sinh cập nhật đúng, giữ học sinh đã chọn và đăng nhập không PIN thành công. Phiên giáo viên và PIN lưu trong DB được giữ. Dữ liệu thử đã dọn. Bằng chứng máy trong .superpowers/deploy-20261222/pin-visibility-browser. Tab đang giữ service worker cũ cần đóng các tab ứng dụng rồi mở lại một lần để nhận giao diện mới.


Bản 109d611, Pages c15f32a8 — chuyển Số máy về màn Đăng nhập theo quyết định mới. Nhập không bắt buộc, bỏ trống thành 0. Metadata phiên học sinh giữ số máy theo đúng chủ bài; StudyClient giữ số máy cho lượt làm mới và giữ nguyên payload của hàng đợi đã có. API chuẩn hóa machine thiếu/rỗng thành 0 cho bài nộp và báo hoàn thành. 51 kiểm thử đăng nhập, metadata ngoại tuyến, StudyClient, StudyArea và DB quiz đạt; typecheck/build đạt. Chrome production dùng hai học sinh tổng hợp xác nhận máy 12 giữ qua reload/ngoại tuyến và lưu vào submissions; học sinh tiếp theo bỏ trống được lưu máy 0. Màn chọn test không có ô Số máy. Kiểm thử cũng qua ảnh Storage, giao bài, nộp và xem lại. Dữ liệu thử đã dọn. Bằng chứng máy tại .superpowers/deploy-20261222/login-machine-browser.


Bản 3656aac, Pages 4725bee6 — bỏ Tải lại danh sách cạnh Mở bài làm. Giữ nút Tải lại trong khung Nhiệm vụ bài học khi chưa có nhiệm vụ, đặt bên phải với viền gọn theo mẫu. Nút báo giáo viên dùng chiều rộng theo nội dung, căn giữa; ghi chú cách nút 10px. Typecheck/build và 7 kiểm thử StudyArea đạt. Chrome trên tài nguyên production với API mô phỏng dữ liệu tổng hợp đã kiểm tra 6 tổ hợp chưa giao/chưa hoàn thành/hoàn thành ở 1440px và 390px. Nút tải lại rộng khoảng 63px, nút báo hoàn thành khoảng 253px, ghi chú cách 10px. Click tải lại và báo hoàn thành hoạt động đúng trên dữ liệu mô phỏng; không tràn ngang hoặc lỗi JavaScript. Không ghi dữ liệu lên máy chủ trong kiểm thử bố cục. Bằng chứng máy và ảnh lưu tại .superpowers/deploy-20261222/task-layout.


Bản 53c5c99, Pages f879bffb — đã online 5 chỉnh sửa màn làm bài. Nhãn đồng bộ thành Tự động lưu; dấu tick thay số ngay trong vòng tròn xanh ở Outline khi câu trả lời đầy đủ, xóa lựa chọn thì trả về số câu. Thanh cuộn Outline dùng thin và thumb 6px theo mã cũ. Câu grid dùng dropdown riêng giống nguồn cũ, chỉ đóng khi chọn, Escape, Tab hoặc nhấn trái bên ngoài; chuột phải giữ mở. Dropdown hỗ trợ bàn phím và giữ chỉ số lựa chọn gốc sau xáo trộn. Màn Đang tải dữ liệu... dùng header/card hiện có cùng thanh sọc xanh 16px, thông số padding/font đối chiếu từ legacy/apps-script/student/Index.html. 17 kiểm thử QuizSelect/QuizPage/StudyArea, typecheck/build đạt. Chrome trên tài nguyên production với API và đề mô phỏng 45 câu đã kiểm tra ở 1440px/390px, xác nhận click phải thật giữ dropdown, tick đúng cho MC/CB/Grid, xóa chọn gỡ tick, bản nháp gửi grid [1,0] đúng, scrollbar thin có cuộn thật, không tràn ngang hoặc lỗi JavaScript. Bằng chứng máy và ảnh trong .superpowers/deploy-20261222/quiz-ui. Kiểm thử bố cục không ghi dữ liệu thật lên server.


Bản 21596a9, Pages d10ecd94 — nút Toàn màn hình của học sinh cố định ở góc dưới bên phải trên desktop, cách mép 12px và có safe-area. Đã bỏ các ngoại lệ đưa nút lên thanh đầu, ra giữa hoặc vào luồng trang. Mobile theo breakpoint hiện có 767px ẩn nút. 3 kiểm thử FullscreenButton và build đạt. Chrome trên tài nguyên production với API mô phỏng kiểm tra 6 màn đăng nhập/chọn bài/đang tải/làm bài/kết quả/xem lại ở 1440px và 390px: desktop đều position fixed, right/bottom 12px cả sau cuộn; mobile đều không hiển thị. Không lỗi JavaScript. Bằng chứng .superpowers/deploy-20261222/fullscreen-position/result.json.

23/12/2026 — Bản 8114578, Pages f045e0f4: menu giáo viên 7 nhóm/19 mục, mặc định mở Hoạt động giảng dạy; accordion chỉ mở một nhóm và drawer trên màn hình <=1000px. Năm mục chưa có chức năng mở trang trống theo quyết định chủ dự án. Đã đạt 136/136 web tests, typecheck, Pages build và Chrome trên tài nguyên production ở 1440/1000/768/390px với API mô phỏng; API thật /api/health trả 200, ok/db=true. Không migration hay thay đổi dữ liệu trường. [Báo cáo menu](TEACHER_MENU_20261223.md).

23/12/2026 — Điểm danh: mã 3616c1d/df715c7, Pages e731c3c7. Khôi phục bảng từ nguồn cũ, lịch sử đủ ngày, cột cố định, chép vắng và các dialog; thêm học sinh gắn ngày điểm danh. Web 145/145, DB thử 13/13, typecheck/build đạt. Chrome production kiểm tra 5 kích thước bằng API mô phỏng. Migration 00660 và API đã triển khai; health thật 200 ok/db=true, dry-run hết migration chờ. [Báo cáo](ATTENDANCE_REFERENCE_20261223.md).

23/12/2026 — Mã fbd7e20/6c819de, Pages 464cb9c3: chỉnh phản hồi Điểm danh và thay cấu hình PIN bằng chế độ đăng nhập theo điểm danh của từng lớp. Toàn bộ 341/341 kiểm thử, typecheck/build đạt. Chrome production đạt 7 tổ hợp lịch sử dài/ngắn và desktop/mobile; API thật lớp 4.2 trả status=open/pinRequired=true. Migration 00670 và API đã triển khai, dry-run hết migration chờ. [Chi tiết](ATTENDANCE_LOGIN_POLICY_20261223.md).

23/12/2026 — Mã 21b0eb3, Pages 8c11f0c2: bỏ nhãn KHÔNG GIAN GIẢNG DẠY và trạng thái khỏe Đã sẵn sàng, giới hạn bóng dưới hàng tổng tiết, tổng dùng 600/nhãn đăng nhập dùng 400. Typecheck/Pages build và 35 kiểm thử đạt; Chrome production 4 tổ hợp desktop/mobile, lịch sử dài/ngắn đạt; health ok/db=true. [Bằng chứng](ATTENDANCE_LABEL_CLEANUP_20261223.md).

23/12/2026 — Mã 896f817, Pages 694864e3: sửa chớp giật khi bật/tắt Đăng nhập theo điểm danh. Trạng thái lưu tách khỏi cả bảng, checkbox phản hồi ngay và giữ bản sửa khi lỗi. Typecheck/build và 344 kiểm thử đạt. Chrome production desktop/mobile với API giữ phản hồi xác nhận chỉ checkbox tạm khóa, không điều hướng/GET lại bảng, giữ scroll/bản nháp; health thật ok/db=true. [Bằng chứng](ATTENDANCE_MODE_FLICKER_20261223.md).

23/12/2026 — Mã 9ed9b58, Pages 2c6bb544: làm mờ/khóa hàng chờ nghỉ, giữ Bỏ nghỉ; neo thanh thao tác ở đáy viewport; chặn ghi điểm danh ngày tương lai tại UI/API/DB theo giờ Việt Nam. Toàn bộ 348 kiểm thử, typecheck/build và Chrome production 1440/390px đạt. Migration 00680/API đã áp; dry-run không còn migration chờ, health ok/db=true. [Bằng chứng](ATTENDANCE_ROWS_FOOTER_DATE_20261223.md).

24/12/2026 — Ngân hàng đề NH-01..06, mã f4634bd, Pages 47a45090: CRUD/Import Chương trình–Chủ đề–Bộ đề, quyền admin/chia sẻ kế thừa và chọn trường, sao chép riêng trước giao bài, chương trình thực ở học sinh. Migration 00690/00700/00710 và API đã triển khai. Full suite 397/397, typecheck/build, Chrome production teacher/admin 1440/390 đạt. Smoke Storage và học sinh thật trên fixture đạt sao chép sau thu hồi nguồn, nộp/xem lại 1000; fixture đã dọn. Mã 36 đề/18 câu/2 bài nộp giữ nguyên; admin riêng bắt đổi mật khẩu, lienpv giữ teacher. Health ok/db=true, hết migration chờ. [Báo cáo](QUESTION_BANK_ROLLOUT_20261223.md).

24/12/2026 — Sửa thông báo khi xóa Bộ đề đã có lịch sử: đã phân biệt BANK_TEST_HAS_HISTORY với xung đột phiên bản, giữ nguyên bảo vệ lượt làm/bài nộp. Full suite 403/403, typecheck và Chrome production chặn/xóa đúng trên fixture đạt. Migration 00720/API đã online, health tốt, hết migration chờ. [Bằng chứng](QUESTION_BANK_DELETE_HISTORY_20261224.md).

24/12/2026 — Xóa lịch sử theo bộ đề, mã 44030a9, Pages 45f6a8e1 / migration 00730: quyền giáo viên đề riêng/lớp mình và admin toàn bộ; preview/xác nhận, stale/retry và pause nguyên tử. Full suite 423/423, typecheck/build; Chrome production đã kiểm tra purge, phục hồi offline, xóa đề sau đó và giữ dữ liệu đề khác. Fixture đã dọn. Receipt lienpv 09:24 xác nhận xóa lịch sử rồi xóa Test 1; dữ liệu ngoài phạm vi giữ nguyên. [Báo cáo](QUESTION_BANK_HISTORY_PURGE_20261224.md).
