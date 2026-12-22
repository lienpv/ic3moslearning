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
