# CB-03 — Bộ dữ liệu giả lập

Tên, điểm và mã được tạo để kiểm thử, không phải dữ liệu học sinh thật hoặc bản xuất hệ thống đang chạy.

- Lớp ghép 4.G1 có tên trùng theo thứ tự nguồn (phải ra A/B), ghi chú và giai đoạn nghỉ/học lại; lớp thiếu khoa mặc định khóa.
- DEMO4INTRO: mc bắt buộc, cb tùy chọn, grid bắt buộc hai dòng; tổng 100 điểm gốc. DEMO4HOT có vùng phần trăm; DEMO4BROKEN thiếu đáp án và required.
- Bài cũ có tên khớp duy nhất, mơ hồ và không khớp, điểm 0 và null/bị hủy. AI có phiên bản khớp/lệch; log thi có n reset nhưng giữ log.
- Chạy `npm run verify:fixtures`. Không có PIN/mật khẩu thật; seed local cấp riêng. Fixture không thay việc nghiệm thu importer/RPC ở task sau.
