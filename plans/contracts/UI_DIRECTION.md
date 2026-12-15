# Hướng giao diện bản chạy thử

Màn hình dành cho học sinh tiểu học: rõ bước, ít chữ, không phụ thuộc hiệu ứng. Dùng skill frontend-design.

- Màu: giấy trắng #ffffff, nền xanh rất nhạt #f1f8f5, mực xanh đen #183932, xanh bảng lớp #147d72, vàng phím bấm #f4ca64, đường kẻ #d8e5dd.
- Chữ Be Vietnam Pro tự host, 16–18px nội dung, tiêu đề 44px desktop/32px mobile; nhãn thông thường không viết hoa toàn bộ.
- Bố cục: đầu trang tên ứng dụng và liên kết giáo viên; hai cột trái là lời chào và minh họa bàn phím, phải là vùng vào lớp. Điện thoại gom một cột, form đứng trước minh họa. Các bước chọn lớp/tên/PIN có nhãn thật, focus rõ.
- Điểm nhận diện là các phím bàn phím minh họa và bảng chữ ngắn gợi giờ tin học; xung quanh giản dị, không dashboard số liệu hoặc gradient trang trí. Trạng thái kết nối chỉ là một dòng nhỏ, không che form.

Tự rà soát: bỏ thống kê giả, huy hiệu thành tích chưa có thật và các thẻ tính năng trùng nhau. Không đặt từ Supabase/RPC/Node hay secret vào luồng học sinh. Màn đầu tiên thuộc NT-01 chỉ kiểm tra shell/kết nối; form đăng nhập được nối với backend ở NT-05, không giả đăng nhập bằng localStorage.
