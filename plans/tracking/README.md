# Theo dõi tiến độ

`IC3_Task_Tracker.xlsx` là bản tiến độ hiện hành, được commit để mở tiếp ở máy khác. `tasks.json` là danh mục ban đầu, không phản ánh trạng thái mới nhất. Mở và cập nhật Excel trực tiếp hoặc dùng công cụ bảng tính của Codex.

`update_task.mjs` dùng `@oai/artifact-tool` do runtime Codex cung cấp, không phải dependency npm của ứng dụng. Máy khác cần runtime này và nối `node_modules` theo skill spreadsheets; không cần nó để chạy webapp hoặc mở Excel. Script xác định thư mục dự án tương đối, cập nhật bản Excel trong thư mục này và xuất bản sao vào `outputs/`.

Không chạy `build_tracker.mjs --rebuild` trên bản đang theo dõi: lệnh đó tạo lại từ danh mục ban đầu và mất tiến độ. Bản dựng thường sẽ từ chối nếu Excel đã có.
