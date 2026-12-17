# Nhập từ Google Forms trong Bộ đề

Chủ dự án chọn kết nối tài khoản Google trực tiếp trong web mới ngày 16/12/2026. Triển khai cuốn chiếu theo quyền tự chuyển task đã có; không cần thay Apps Script cũ.

## Thiết kế

Tại mỗi Topic có link Forms, nút **Nhập từ Forms** mở dialog. Link nguồn được lấy từ server theo Topic, không cho client yêu cầu server đọc URL tùy ý. Giáo viên chọn tài khoản Google, cấp scope `forms.body.readonly`, xem trước câu hỏi/đáp án/điểm/required/ảnh và lỗi trước khi xác nhận nhập. Google Identity Services token model giữ access token ngắn hạn trong RAM; không lưu refresh token, không thay đăng nhập giáo viên hiện tại. Cần bật Google Forms API và khai báo OAuth web client/origin một lần. Google client ID là cấu hình công khai; không cần client secret.

Phương án đã chọn: Google trực tiếp, thuận tiện dùng lâu dài. Apps Script cầu nối tận dụng quyền cũ nhưng phải duy trì thêm deployment, nên không chọn. Xuất file thủ công vẫn phục vụ đối chiếu lịch sử; không phải luồng chính của chức năng này.

Server đọc Forms API bằng quyền người dùng, chuẩn hóa lại và tải ảnh vào bucket riêng; chỉ nhận ảnh Google, không chuyển bearer token tới URL ảnh. Xem trước được ký, gắn actor+phiên+Topic+trạng thái hiện tại+hạn dùng. Xác nhận kiểm tra chữ ký/quyền/trạng thái và ghi nguyên tử, retry cùng preview không nhân bản. Chưa tự phát bài sau nhập: ready=false để giáo viên kiểm tra. Câu thiếu đáp án/điểm, loại chưa hỗ trợ hoặc ảnh lỗi chặn nhập; không bỏ câu âm thầm.

Kho chung giữ chỉ đọc với teacher: nhập tạo/cập nhật bản riêng cùng Forms của giáo viên. Admin mới cập nhật kho chung. Bộ đề riêng của người khác bị từ chối. Phiên bản bài đang làm giữ snapshot hiện có. Metadata Topic (khối/chủ đề/tên) giữ từ danh mục; tiêu đề Forms dùng đối chiếu.

## Kế hoạch triển khai

1. Viết test RED→GREEN cho chuẩn hóa Forms: mc/cb/dropdown/grid, điểm từng dòng, required, INFO, ảnh, câu lạ/đáp án mơ hồ. File `supabase/functions/api/forms/normalize.ts`.
2. Viết test RED→GREEN cho API fetch giới hạn, ký preview/session/TTL, lỗi quyền, Storage ảnh; SQL context/commit/receipt cùng test DB local. Files `forms/source.ts`, `routes/formsImport.ts`, migration `20261215000210_forms_import.sql`.
3. UI dialog + GIS lazy, nút theo Topic, xem trước và xác nhận/retry; test không ghi khi preview, cập nhật sau commit/mất phản hồi, lỗi tải lại danh mục. Không đưa token vào localStorage/log.
4. Full suite/typecheck/build, một reviewer cuối, sửa có regression. Cập nhật tracker NT-08/GV-03; rollout migration/API/Pages theo quyền sẵn có. Nếu thiếu Google client ID, ghi rõ cấu hình còn chờ và không tuyên bố đã nhập thật từ Forms.

Review chú ý: ảnh Google đổi host/redirect; Form không phải quiz; câu bảng required hỗn hợp/checkbox; preview cũ ghi đè chỉnh sửa mới; mất phiên khi đang đọc nguồn; teacher sửa kho chung; token Google không xuất hiện trong response/log/receipt. Xem trước chỉ giáo viên được đọc, key không đi qua API học sinh.

Nguồn chính thức: [forms.get](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms/get), [cấu trúc Form](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms), [Google token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model).
