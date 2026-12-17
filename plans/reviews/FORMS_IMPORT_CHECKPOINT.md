# Nhập Forms và giao diện theo mẫu — 17/12/2026

## Phạm vi đã thực hiện

Chủ dự án chọn Google trực tiếp thay cầu nối Apps Script. Mỗi Topic có link Forms trong mục Bộ đề có nút **Nhập từ Forms**: chọn Google → xem trước → xác nhận. Client GIS chỉ xin `forms.body.readonly`, giữ token trong RAM cho lần đọc, không có refresh token/Client Secret trong ứng dụng. ID Form lấy từ DB theo Topic, không nhận URL tùy ý từ client. Bộ xuất Apps Script cũ vẫn giữ để đối chiếu lịch sử; không còn là điều kiện bắt buộc cho luồng nhập trực tiếp.

Server chuẩn hóa lại câu chọn một/nhiều/dropdown/bảng, key, điểm dòng và required; không tự bỏ câu để làm đề có vẻ hợp lệ. Loại không hỗ trợ, phân nhánh, bảng checkbox/required hỗn hợp, ảnh lỗi, thiếu/khớp đáp án mơ hồ, nội dung quá lớn đều có lỗi chặn. Ảnh rời trước câu/ảnh inline/ảnh đáp án được giữ; nhiều ảnh cần bố cục mà renderer chưa hỗ trợ bị chặn. Chỉ các trường thông tin học sinh không chấm điểm theo quy tắc cũ được nhận diện riêng.

Ảnh được tải từ Google vào bucket private `ic3-quiz-media`; không gửi bearer Google tới ảnh/redirect. Path theo actor + SHA256, tải trùng dùng lại object; xem trước dùng signed URL. Không lưu ảnh vào ổ đĩa Edge. Quyền đọc ảnh phía học sinh/cache/publish vẫn thuộc phần tiếp theo NT-07/HS-03.

Preview ký HMAC domain riêng, gắn phiên/actor/nguồn/etag/hạn 15 phút; commit chỉ dùng nội dung server đã ký. RPC kiểm tra lại actor dưới khóa, chống ghi đè preview cũ và ghi nguyên tử; receipt cho retry cùng thao tác. Teacher nhập kho chung tạo/cập nhật bản riêng, admin mới ghi kho chung. Metadata từ Topic được giữ; sau nhập ready=false để kiểm tra. Lượt đang làm giữ snapshot phiên bản cũ.

## Giao diện theo yêu cầu bổ sung

- Giáo viên theo `C:\Users\HI\AI Projects\ic3learning\wireframes\next-ui\prototype.html`: sidebar navy, thanh trên/profile, nền xanh xám, bảng trắng và nút xanh. Chỉ hiển thị các chức năng đã có; nút đăng xuất hoạt động trong thanh trên mới.
- Học sinh theo [IC3/MOS cũ](https://lienpv.github.io/ic3learning/index.html): hero navy, điểm nhấn đỏ, thẻ trắng có viền đỏ và nền xanh xám, chữ Segoe UI. Link GitHub là trang bọc iframe Apps Script; đã đối chiếu CSS nguồn student/Index.html đang có trong dự án, không nhúng lại ứng dụng cũ hoặc dùng đăng nhập cũ.
- Mẫu là hướng giao diện, không thay quy tắc đăng nhập/PIN hoặc mở các vai trò ngoài scope.

## Kiểm chứng

- Normalizer 6 tests; nguồn/ký preview 3; API 3; PostgreSQL 3; dialog 2. Suite cuối **118/118 trong 30 tệp**, typecheck và build:pages qua.
- Chrome local desktop 1440×1000/mobile 390×844: dialog/key/required, preview chưa commit, mất phản hồi rồi retry giữ cùng preview, kết quả commit còn hiện sau refresh; không pageerror/tràn ngang. Dữ liệu giả chỉ qua route fixture trong trình duyệt, không ghi cloud.
- Storage local thật: upload PNG, tải trùng cùng path, ký và đọc ảnh thành công; dọn fixture local. Không đưa fixture lên cloud.
- Reviewer cuối có 2 Important: ID API hex chưa đổi sang decimal theo hợp đồng nguồn; deadlock shared→private cùng private→private. Đã tái hiện RED→GREEN cả hai; ID dòng bảng vẫn giữ questionId. Một minor về preview quá lớn được nâng mức vì tạo nút xác nhận không thể thực hiện, regression RED→GREEN bằng Form dưới 4 MiB nhưng preview vượt giới hạn. Chặn trước khi cho xác nhận.
- Minor hoãn: ảnh preview đã upload nhưng hủy/chặn sau đó có thể còn object không dùng. Cần job dọn object không được tham chiếu với thời gian đệm trước vận hành dài ngày; chưa tự xóa ảnh vì có thể còn phiên bản lượt làm đang tham chiếu.

## Phạm vi online và cấu hình còn chờ

Migration 00200/00210 bổ sung đã áp trên project Singapore hiện tại; API đã deploy. Không reset/seed dữ liệu thật. Pages `e7fc04ea` từ commit `ade9b61` đã cập nhật địa chỉ ổn định. HTTPS xác nhận asset/theme trùng build mới, home/health 200, config/preview Forms không phiên 401, sai Origin 403, chuyển lớp vẫn 404. Cloud: 17 lớp/35 mục đề/0 câu hỏi; tổng 539 học sinh gồm 538 em nhập từ Sheet và dữ liệu đã có. RLS mới/private RPC/bucket private đều true.

**Đã có và cấu hình Google OAuth Client ID** ngày 17/12 sau khi chủ dự án tự bấm Create. Đã xác nhận Forms API Enabled trong project cũ và đối chiếu digest cấu hình Supabase đúng Client ID vừa tạo; không lưu/dùng Client Secret. Chưa cấp consent hoặc đọc/nhập 35 Forms thật. Xem [hướng dẫn một lần](../GOOGLE_FORMS_SETUP.md). NT-06/NT-07/NT-08/GV-03 tiếp tục; chưa đóng task CRUD/soạn câu/Storage học sinh/lịch sử. Backend HS-02/HS-05 nay có schema/API trên cloud nhưng còn UI/cache/queue/nhiệm vụ/ảnh phía học sinh, vẫn Đang làm.

Client **Web application / IC3 Learning Web** được chủ dự án tạo trong project Google Cloud cũ `ic3learning` (IC3Learning), với origins `https://ic3moslearning.pages.dev` và `http://localhost:5173`. Không đổi cấu hình Apps Script cũ hoặc tạo project Google Cloud mới.

Google Audience đang Testing, 0 test users. Đã điền tài khoản Google của chủ dự án vào draft Add users; thao tác Save bị auto-review từ chối vì chưa có phê duyệt riêng cho thêm tài khoản vào quyền OAuth thử nghiệm. Chưa lưu thay đổi này, không thử lại/bỏ qua; đang chờ chủ dự án quyết định. Bước kế tiếp sau khi được đồng ý: lưu đúng một tài khoản vào Test users, chủ dự án đăng nhập web mới và cấp consent đọc Forms qua Google, rồi kiểm tra một Form thật trước nhập rộng.
