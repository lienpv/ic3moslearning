# Đọc trước — thư mục dự án và mốc code

Thư mục dự án chính để chủ dự án mở và đọc kế hoạch: **D:\GameApps\ic3moslearning**.

Bộ kế hoạch mới đã được chép vào `plans/handoffs` từ commit đã công bố `67fe49e`. Bốn prompt A/B/C/D có trong cùng thư mục. Các file đã tồn tại khác nội dung và mọi thay đổi code đang có đều được giữ nguyên.

## Cần phân biệt

| Vị trí / mốc | Vai trò hiện tại |
|---|---|
| `D:\GameApps\ic3moslearning` | Thư mục chính, nhưng checkout đang ở `feat/first-playable` / `2eb7eff`, có thay đổi chưa commit. Chưa phải bản code online mới nhất. |
| `C:\Users\HI\.codex\worktrees\student-ui-20261218\ic3moslearning` | Worktree đã tích hợp và triển khai các bản trước; mã ứng dụng online đã kiểm chứng ở `44030a9`, Pages `45f6a8e1`. |
| `origin/codex/teacher-integration-20261221` | Nhánh đã công bố code/báo cáo/kế hoạch mới. Mốc chuẩn đợt 1: `2662ea454dbe224344226ae8b2964c0759aebc81`; commit sau đó `67fe49e` chỉ bổ sung tài liệu phân công. |

## Agent bắt đầu thế nào

1. Có thể mở terminal tại `D:\GameApps\ic3moslearning` để đọc kế hoạch và kiểm tra Git.
2. **Không phát triển tính năng mới từ HEAD cũ của checkout này.** Tạo nhánh/worktree riêng từ mốc chuẩn trong prompt; không cùng sửa một checkout.
3. Không stash/reset/checkout đè hoặc clean phần đang sửa của người khác. Không chép toàn bộ source mới đè lên thư mục chính.
4. Agent D phụ trách việc đưa nhánh đã tích hợp về thư mục chính sau khi kiểm kê và bảo toàn các thay đổi chưa commit. Nếu phần thay đổi có tác giả khác, phải đối chiếu bàn giao trước khi thay thế.
5. Trợ lý chính hiện **chỉ review code**, không tự triển khai gói A/B/C hoặc tích hợp thay D.

Đây là đồng bộ **tài liệu bàn giao**, không phải đã cập nhật mã nguồn trong checkout D. Chỉ sửa đường dẫn kế hoạch không làm hai checkout có cùng code.

- [Kế hoạch phân công](2026-12-24-agent-plan.md)
- [Prompt A](AGENT_A_STORAGE.md)
- [Prompt B](AGENT_B_EXAM_API.md)
- [Prompt C](AGENT_C_EXAM_UI.md)
- [Prompt D](AGENT_D_INTEGRATION.md)
- [Bảng giao nhận](../tracking/AGENT_WORK_TRACKER.md)
