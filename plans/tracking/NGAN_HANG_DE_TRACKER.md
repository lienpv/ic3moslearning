# Theo dõi hoàn thiện Ngân hàng đề

Kế hoạch: [Ngân hàng đề](../2026-12-23-plan-ngan-hang-de.md). Yêu cầu: [Quyết định](../2026-12-23-ngan-hang-de-quyet-dinh.md).

| Mã | Công việc | Phụ thuộc | Phụ trách | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| NH-01 | Danh mục ba cấp, migration giữ ID/lịch sử và read model | — | Codex | Hoàn tất online | 5/5 DB tests, typecheck; đã áp migration 00690 |
| NH-02 | CRUD/API, quyền admin, chia sẻ kế thừa và Import | NH-01 | Codex | Hoàn tất online | 199/199 API+DB tests, typecheck; replay/lock race RED→GREEN |
| NH-03 | Hoàn thiện ba trang quản lý, form/modal, chọn nhiều | NH-02 | Codex | Hoàn tất online | 165 web/parser tests; typecheck/build; Chrome 4 tổ hợp + Excel thật |
| NH-04 | Sao chép riêng → giao nhiệm vụ, danh mục học sinh và ảnh | NH-02, NH-03 | Codex | Hoàn tất online | 56/56 test sao chép/giao/làm bài; typecheck; ảnh và thu hồi nguồn đã kiểm tra |
| NH-05 | Công cụ tạo admin riêng, giữ lienpv/teacher | NH-02 | Codex | Hoàn tất online | 4/4 test fixture; typecheck; admin đã tạo; login/đổi mật khẩu bắt buộc đã kiểm tra |
| NH-06 | Review, test toàn bộ, triển khai và cập nhật tiến độ | NH-01–05 | Codex | Hoàn tất online | 397/397 tests; Chrome mock + Storage/làm/nộp/xem lại thật; Pages 47a45090 |

Các mã NH là task con của đợt hoàn thiện Ngân hàng đề (GV-03/GV-04 và tích hợp liên quan), không tự tăng mẫu số 63 task gốc. Đã triển khai 24/12/2026. [Bằng chứng rollout](../reviews/QUESTION_BANK_ROLLOUT_20261223.md). Giữ trạng thái tổng GV-03/GV-04 theo phụ thuộc/nghiệm thu.

24/12/2026 — Đã sửa thông báo xóa đề có lịch sử (migration 00720/API online). Đề có lượt làm/bài nộp báo rõ lý do; đề chưa có lịch sử vẫn xóa được. 403/403 tests + Chrome thật đạt, không thay dữ liệu thật. [Bằng chứng](../reviews/QUESTION_BANK_DELETE_HISTORY_20261224.md).

24/12/2026 — LS-01..03 hoàn tất online: Xóa lịch sử có thống kê/xác nhận, quyền theo chủ đề và lớp, bảo toàn câu hỏi/dữ liệu đề khác, phục hồi lượt offline và xóa đề sau purge. [Tiến độ](HISTORY_PURGE_TRACKER.md) · [Bằng chứng](../reviews/QUESTION_BANK_HISTORY_PURGE_20261224.md).
