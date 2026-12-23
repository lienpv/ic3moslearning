# Ngân hàng đề — quyết định đã xác nhận

Ngày: 23/12/2026. Trạng thái: yêu cầu chính đã được xác nhận từng câu; kế hoạch triển khai chờ review. Chưa triển khai thay đổi phần mềm.

## Đã xác nhận

1. Cấu trúc: Chương trình/Môn học → Chủ đề → Bộ đề → Câu hỏi.
2. Mỗi Chương trình/Môn học thuộc một khối.
3. Quản trị quyết định nội dung riêng hoặc dùng chung; hỗ trợ giáo viên cùng trường và khác trường.
4. Giáo viên được xem và sao chép bộ đề dùng chung về kho riêng; giao nhiệm vụ bằng bản riêng theo mục 12. Chỉ quản trị sửa bản gốc dùng chung.
5. Có thể tick chọn một hoặc nhiều Chủ đề/Bộ đề, thiết lập Riêng/Dùng chung và xác nhận một lần.
6. Chủ đề dùng chung thì mọi bộ đề bên trong đều dùng chung, bao gồm bộ đề thêm sau. Không đặt riêng một bộ đề bên trong chủ đề dùng chung; nội dung riêng đặt trong chủ đề riêng.
7. Chia sẻ có phạm vi trong trường hoặc toàn hệ thống; mặc định toàn hệ thống.
8. Giáo viên được tự tạo Chương trình/Môn học và Chủ đề riêng.
9. Chương trình/Môn học dùng chung thì mọi Chủ đề/Bộ đề bên trong, kể cả thêm sau, dùng chung theo phạm vi đó.
10. Khi sao chép bộ đề dùng chung, giáo viên chọn Chương trình/Môn học và Chủ đề riêng làm nơi lưu bản sao.
11. Dùng tài khoản `admin` làm quản trị toàn hệ thống; `lienpv` tiếp tục là tài khoản giáo viên. Không nâng quyền lienpv. Chưa tạo hoặc đổi quyền tài khoản nào trong đợt chốt yêu cầu.
12. Giáo viên phải có bộ đề riêng (tự tạo hoặc sao chép) trước khi giao nhiệm vụ; không giao trực tiếp từ kho chung. Bản sao có mã riêng, nhiệm vụ tham chiếu mã bản sao. Đổi phạm vi chia sẻ bản gốc không thu hồi hoặc sửa bản sao và các nhiệm vụ dùng bản sao đó.
13. Chương trình/Môn học hoặc Chủ đề còn chứa nội dung thì chưa được xóa; phải chuyển hoặc xóa nội dung bên trong trước. Bộ đề có bài nộp vẫn được bảo vệ.

14. Khi chọn chia sẻ Trong trường, admin chọn trường nhận nội dung; không cố định theo trường người tạo hoặc trường của admin. Phạm vi chia sẻ Toàn hệ thống vẫn là lựa chọn mặc định.

## Hiện trạng đã đối chiếu

- Hai trang Chương trình/Môn học và Chủ đề hiện để trống theo quyết định cũ; Bộ đề đã có CRUD, sao chép, soạn câu hỏi và nhập Google Forms.
- Mô hình cũ lưu Bộ đề trong topics, tên Chủ đề là trường chude; chưa có thực thể Chương trình/Môn học và Chủ đề độc lập.
- Môn học trên màn học sinh đang suy ra tên IC3 GS6 Spark Level theo khối; cần chuyển sang danh mục thực khi triển khai mà giữ bố cục đã chốt.
- DB có vai trò admin/teacher, nhưng bootstrap tài khoản đầu tiên ghi role=teacher. Chưa tự đổi vai trò tài khoản nào trong đợt trao đổi này.
- Các quy tắc cũ bảo vệ lịch sử bài nộp, receipt/retry, đề thiếu đáp án và Import trong từng chức năng tiếp tục được giữ, trừ khi chủ dự án quyết định khác.

## Chờ review kế hoạch triển khai

- [Kế hoạch và hợp đồng tích hợp](2026-12-23-plan-ngan-hang-de.md).
- [Bảng theo dõi NH-01..06](tracking/NGAN_HANG_DE_TRACKER.md).
- Kiểm kê online 23/12: 35 đề chung (7 chủ đề ở mỗi khối 3/4/5), 1 đề riêng khối 4; chưa có assignment tham chiếu trực tiếp đề chung. Lienpv đang role teacher, chưa có admin. Chưa đổi dữ liệu.
