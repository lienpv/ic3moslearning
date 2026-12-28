# Bàn giao hiện tại — 28/12/2026

Mở dự án tại **D:/GameApps/ic3moslearning**, nhánh **main**. Đây là nơi đã hợp nhất code; không cần chuyển sang worktree cũ để tiếp tục.

- [Tiến độ đủ 63 task](tracking/CURRENT_PROGRESS.md)
- [Bảng Excel](tracking/IC3_Task_Tracker.xlsx) và [nguồn JSON](tracking/tasks.json)
- [Báo cáo hợp nhất/kiểm thử/phát hành](reviews/CONSOLIDATION_20261228.md)
- [Trạng thái các gói agent](tracking/AGENT_WORK_TRACKER.md)
- [Hướng dẫn thư mục](handoffs/00-THU-MUC-VA-MOC-CODE.md)

Bản ứng dụng online: 484df5b / Pages ce142d48; API và migration 00750/00760/00761 ở project Supabase Singapore hiện tại. Đóng các tab ứng dụng cũ rồi mở lại để service worker nhận bản mới; không ép cập nhật khi học sinh đang làm bài.

Thay đổi chưa commit trước hợp nhất đã được lưu nguyên trạng ở nhánh codex/archive-main-before-consolidation-20261224, commit fa95d63. Không merge nhánh này đè lên main: nó giữ phiên bản cũ để đối chiếu/khôi phục từng tệp.

Các worktree A/B/C/D và nhánh cũ được giữ để tra cứu. Task mới phải dựa trên origin/main cập nhật; dùng nhánh riêng và tránh sửa cùng checkout. Không reset/clean thay đổi của người khác hoặc DB cloud để chạy test.

Các hướng dẫn cũ yêu cầu làm tại worktree và chỉ review đã được thay bằng yêu cầu mới của chủ dự án: trợ lý chính hợp nhất, sửa lỗi tích hợp, cập nhật tiến độ và phát hành. Các mốc cũ nằm trong lịch sử Git và plans/reviews.

Chưa tự nhập 34 Forms/dữ liệu cũ, triển khai AI/hotspot, lịch bù riêng hoặc chuyển lớp/trường. Xem từng task để biết phần đã có và phần còn chờ.
