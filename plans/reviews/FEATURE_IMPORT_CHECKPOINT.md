# Import trong từng chức năng — 16/12/2026

Chủ dự án bổ sung Import phải đặt cùng màn quản lý của từng loại dữ liệu: Lớp học, Học sinh, Bộ đề…, cùng vị trí thêm/sửa/xóa theo các task quản lý đã có.

Cập nhật sau checkpoint này: CRUD lớp/học sinh và cấp/in PIN đã hoàn thiện, xem [mốc quản lý thiết yếu](ROSTER_MANAGEMENT_CHECKPOINT.md). Các dòng “chưa CRUD” bên dưới là trạng thái ở thời điểm tách Import; chuyển lớp/trường hiện PEND-02, CRUD bộ đề vẫn tiếp tục sau.

## Đã triển khai

| Chức năng | Trang | Import |
|---|---|---|
| Lớp học | /giao-vien/lop-hoc | File IC3_LopHoc.xlsx, chỉ sheet LopHoc |
| Học sinh | /giao-vien/hoc-sinh | File IC3_HocSinh.xlsx, chỉ sheet HocSinh, dùng lớp đã có |
| Bộ đề | /giao-vien/bo-de | File IC3_BoDe.xlsx, chỉ sheet BoDe; nội dung câu/đáp án vẫn từ Forms |

- Tổng quan có lối vào các chức năng, không còn nút Import tổng làm luồng chính. Menu/trang theo URL; reload giữ đúng chức năng khi phiên đăng nhập còn hiệu lực.
- Có danh sách, tìm kiếm và lọc lớp/khối tại client từ catalog đã tải; đổi menu/bộ lọc không gọi lại DB. Khu vực giáo viên và công cụ Excel lazy load.
- RPC teacher_catalog chỉ trả lớp/học sinh của giáo viên + đề riêng/kho chung được đọc; không trả PIN/hash. Gate phiên và bắt buộc đổi mật khẩu nằm tại SQL; quyền anon/authenticated bị thu hồi.
- Mỗi request import có scope được server kiểm tra lại. File chứa sheet dữ liệu khác chức năng bị chặn trước khi ghi. Nhập học sinh không tự tạo lớp hoặc cập nhật ghi chú lớp. Receipt của bản cũ vẫn dùng cùng cách fingerprint payload, không buộc đổi PIN sau nâng cấp UI.
- Dialog ở ngoài nhánh tải/lỗi catalog nên vẫn giữ PIN nếu tải lại danh sách thất bại. Mỗi lần có thêm PIN, bản tải trước được đánh dấu cần tải lại.

## Phạm vi còn lại

**Chưa triển khai CRUD** thêm/sửa/xóa/chuyển lớp/đặt lại PIN trên các màn mới. Những thao tác này nằm tiếp tại GV-01–04; GV-02 đang làm phần danh sách/định tuyến/Import, không đóng task. Không có nút giả cho thao tác chưa có API. Quy tắc xóa đã theo Plan 4 (chặn khi có bài nộp/điểm danh), chưa thay bằng xóa lịch sử hoặc rule mới.

Forms source exporter đã chuẩn bị riêng tại legacy/GoogleFormsExport.gs và có hướng dẫn. Chưa chạy Google thật; chưa nhập câu/đáp án/ảnh hoặc lịch sử. NT-06/08 vẫn mở. Lịch học bù PEND-01 giữ Pending.

## Kiểm tra

- Parser scope: RED 2 fail/8 pass → GREEN 10/10.
- Postgres: catalog thiếu migration RED 500 → GREEN 5/5; kiểm tra gate/riêng tư, foreign owner, từ chối file nhiều scope, chỉ học sinh giữ nguyên note lớp.
- UI: workspace RED 2 fail → GREEN 2/2; regression PIN vẫn GREEN 2/2, gồm retry mất phản hồi/partial PIN và catalog refresh lỗi.
- Route: reload chuyển sai về Tổng quan RED → GREEN 2/2 với giữ trang Học sinh.
- Exporter: 6 test ban đầu RED→GREEN; reviewer cuối phát hiện trạng thái DONE lưu được nhưng manifest lỗi không phục hồi. Regression RED → GREEN, nay 7/7. Một fix pass, không lặp review cùng phạm vi. Không có Important/Critical khác trong scope/cross-owner/PIN được reviewer chỉ ra.
- Template riêng đã export thành công bằng artifact-tool. Kiểm tra Chrome đầy đủ còn chờ máy cho phép localhost; không bỏ qua phần mềm quản lý máy. PostgreSQL local đã phục hồi riêng, toàn stack local REST chưa chạy do registry thiếu image PostgREST CLI chọn.

Suite cuối/typecheck/build và rollout cloud được cập nhật trong IMPLEMENTATION_LOG.md sau khi có kết quả.

Kết quả cuối: **73/73 tests trong 18 tệp**, typecheck/Pages build qua. Migration catalog 00115 + Edge API đã deploy; Pages deployment `fca286f0` trên địa chỉ ổn định. HTTPS thực xác nhận 3 route quản lý trả bản frontend mới, hash 3 mẫu online khớp local, health 200/DB true, catalog/import chưa đăng nhập 401. Quyền EXECUTE catalog cho anon/authenticated đều false. Không thực hiện đăng nhập bằng mật khẩu cá nhân hoặc ghi dữ liệu giả trên cloud. Mẫu đã đọc lại xác nhận chỉ HuongDan + sheet đúng chức năng và hàng tiêu đề, không có dữ liệu thử trong sheet nhập.
