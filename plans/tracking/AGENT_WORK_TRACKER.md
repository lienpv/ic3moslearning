# Theo dõi bàn giao agent — 24/12/2026

Kế hoạch: [Phân công](../handoffs/2026-12-24-agent-plan.md). Task hiện tại LS-01..03 đã hoàn tất online; từ mốc này trợ lý chính chỉ review code.

| Gói | Agent | Trạng thái | Nhánh / BASE / HEAD | Bằng chứng / ghi chú |
|---|---|---|---|---|
| R1-A | A — Storage/cache | Chưa giao | BASE 2662ea4; HEAD chờ bàn giao | Prompt AGENT_A_STORAGE.md; audit trước, không viết lại phần đã có |
| R1-B | B — Exam backend | Chưa giao | BASE 2662ea4; HEAD chờ bàn giao | Hợp đồng exam-v1 trước UI; migration 00750..759 |
| R1-C | C — Exam UI | Chưa giao | BASE 2662ea4; HEAD chờ bàn giao | Component/mocks theo contract; D ghép tệp lõi |
| R1-D | D — Tích hợp/release | Chưa giao | BASE 2662ea4; HEAD chờ bàn giao | Quản lý DB65425, ghép sau review PASS |
| Review | Trợ lý chính | Sẵn sàng nhận review | Đọc commit bàn giao, không tự sửa code | PASS / NEEDS_FIX / BLOCKED |

Trạng thái dùng: Chưa giao → Đang làm → Chờ review → Cần sửa / PASS code → Đã tích hợp → Chờ nghiệm thu / Hoàn tất. Không ghi Đang làm khi chủ dự án chưa giao thực tế. Review PASS code không tự thay thế kiểm thử tích hợp hoặc nghiệm thu thật.

Đợt 2/3 chỉ là lộ trình, chưa giao. 34 Forms/lịch sử dữ liệu cũ/lịch bù riêng/chuyển lớp-trường giữ pending theo quyết định hiện tại.
