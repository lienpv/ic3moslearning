# Xuất nguồn Google Forms để tiếp tục NT-06

Đã chuẩn bị [GoogleFormsExport.gs](GoogleFormsExport.gs) để thêm dưới dạng **file mới** trong dự án Apps Script **giáo viên cũ**. Chưa sửa hoặc chạy trên dự án Google của chủ dự án. Đây là bước lấy nguồn câu hỏi/đáp án/ảnh; không thay nội dung Forms hoặc dữ liệu hệ thống cũ.

## Cách chạy lần đầu

1. Mở dự án giáo viên cũ trong Apps Script bằng tài khoản đang có quyền chỉnh sửa Forms.
2. Tạo file script mới tên `GoogleFormsExport`, dán nội dung file đi kèm. Giữ nguyên các file cũ: công cụ dùng hai helper đọc `apiGet` và `fbGetDoc` đã có.
3. Với Sheet Topic/Students chủ dự án đã cung cấp, điền ID vào `IC3_EXPORT_SOURCE_SHEET_ID`: công cụ đọc danh mục và danh sách trực tiếp từ Sheet, không dùng danh mục Firestore. Bản riêng đã điền sẵn ở `data/export/GoogleFormsExport-ready.gs` (Git bỏ qua). Để trống ID thì dùng danh mục cũ. Nếu muốn xuất thử một bộ đề trước, điền mã đề trong `IC3_EXPORT_ONLY_IDS = ['MA_DE'];`; để `[]` sẽ lấy tất cả mục nguồn đã chọn. Với Form chưa có trong danh mục, khai báo ở `IC3_EXPORT_EXTRA_FORMS` theo ví dụ trong file.
4. Chọn hàm **IC3ExportFormsStart** và bấm Run. Không cần deploy lại webapp cũ. Google có thể yêu cầu xác nhận quyền tài khoản để đọc Forms và tạo thư mục xuất trên Drive; manifest cũ đã có Forms/Drive scope.
5. Chạy **IC3ExportFormsContinue** nhiều lần đến khi log có `status: DONE` hoặc `DONE_WITH_WARNINGS`. Mỗi lần tối đa 12 bước/90 giây trước khi bắt đầu bước mới; một lời gọi Google có thể lâu hơn. Không chạy đồng thời nhiều cửa sổ.
6. Mở `folderUrl` trong log, tải thư mục xuất về `data/export/`. Giữ riêng dữ liệu thật; thư mục này bị Git bỏ qua. Không gửi token, FB_KEY, mật khẩu hoặc Script Properties qua chat.

Chạy **IC3ExportFormsStatus** để xem tiến độ/link thư mục. Nếu gặp SOURCE_CHANGED hoặc FORM_CHANGED, bản cũ được giữ để đối chiếu, chạy Start để tạo thư mục mới. Nếu lỗi quyền/API tạm thời, khắc phục rồi Continue; bộ đề không bị bỏ qua âm thầm. Không sửa danh mục hoặc nội dung Form trong khi xuất. Nên chạy nối tiếp trong cùng buổi; URL ảnh nguồn có thể hết hạn nếu dừng quá lâu.

## Dữ liệu xuất

- `source-meta.json`: danh mục đề/phiên bản nguồn tại lúc bắt đầu; khi dùng Sheet có thêm danh sách học sinh nguồn. Hash kiểm tra nguồn bao gồm danh sách này.
- `form-0001.json`, …: topic, nguyên tài liệu Forms API (cả đáp án/điểm/cờ required, kể cả câu chưa hỗ trợ), thứ tự/ID/loại mục của FormApp và liên kết ảnh.
- `assets/{sha256}.json`: MIME + ảnh dạng data URI, dùng lại file khi nội dung giống nhau. Mục ảnh lỗi có trạng thái failed; câu hỏi gốc vẫn được giữ.
- `manifest.json`: run ID, thời điểm, timezone, số mục/ảnh, checksum từng file, danh sách cảnh báo, phiên bản và phạm vi fingerprint. Không coi hash các helper đọc là hash toàn dự án đang deploy.
- `state.json`: checkpoint để chạy tiếp; Script Properties chỉ lưu ID thư mục/file checkpoint dưới khóa riêng, không chép toàn bộ properties hoặc thông tin xác thực ra ngoài.

Không tự chia sẻ thư mục hoặc gọi API ghi Forms/Firebase. Ảnh URL chỉ lấy từ máy chủ Google được cho phép, không gửi OAuth token tới URI ảnh. Ảnh không lấy được giữ cảnh báo; không tuyên bố đề đã sẵn sàng.

## Phạm vi nghiệm thu

8 kiểm thử mô phỏng Apps Script đã kiểm tra bảo toàn nguồn/câu chưa hỗ trợ, không xuất secret, resume không trùng file, khóa chạy đồng thời, đổi metadata/Forms revision, ảnh đọc lỗi, phục hồi manifest khi lần ghi cuối bị lỗi và chế độ Sheet không gọi Firestore. **Chưa chạy bộ xuất này với tài khoản Google hoặc Forms thật.** Danh sách học sinh/danh mục trong Sheet đã được nhập bằng công cụ riêng; xem [checkpoint nguồn](../plans/reviews/QUIZ_SOURCE_CHECKPOINT.md).

Đây là **kho nguồn Forms**, chưa phải JSON đã chuẩn hóa của importer, chưa nhập câu hỏi lên web và chưa xuất lịch sử bài nộp/Sheets/các collection Firestore. NT-06 vẫn đang làm; cần nguồn thật và phần đối chiếu lịch sử để hoàn tất. Bộ xuất toàn bộ trong kế hoạch vẫn là công việc tiếp theo; không thay thế bằng việc đánh dấu NT-06 hoàn tất.

Tham chiếu chính thức: [Forms API: tài liệu Form/Question/Grading](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms), [Apps Script Form](https://developers.google.com/apps-script/reference/forms/form). Công cụ giữ nguyên cấu trúc nguồn, để importer kiểm tra key/required/điểm từng dòng trước khi cho phát bài.
