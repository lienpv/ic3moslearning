# Review UI giáo viên — kết luận và một lượt sửa

Reviewer độc lập read-only delta057439e..04c07dd theo TEACHER_EDITOR_UI.md. Không chạy lại suite hoặc chỉnh mã; tác giả chịu trách nhiệm kiểm chứng. Không gọi review lần hai.

- Important1: dữ liệu legacy/hot/shape lỗi chưa có boundary an toàn; hot bị ghi là Grid và mở sai form, options không phải array có thể crash. Đã có6regression mới trong cả đợt: kiểm tra danh sách hot/options lỗi/out-of-range,3ca guard form,group rename và trạng thái manual. Root đã xác nhận RED6→GREEN6, target27/27. Driver chuẩn hóa câu có thể soạn; giữ ID/toàn bộ tập câu và notice cho câu chưa hỗ trợ, chặn form sai. Không ép hot thành MC/Grid hoặc mất câu khi reorder.
- Important2: thiếu đổi tên cả nhóm chủ đề dù plan có. Đã có action và modal chọn khối/chủ đề hiện tại/tên mới, GET danh mục một lần để lấy etag từng bộ đề riêng, POST rename-chude với tập expectedEtags và requestId. Retry không xác định giữ đúng toàn bộ payload/ID; không đưa kho chung vào scope. Đây là driver tạm, sẽ khớp DTO thật với A khi bàn giao.
- Minor được root nâng Important: bộ đề tạo thủ công trống bị ghi Chờ dữ liệu Forms, thể hiện sai điều kiện vận hành của chức năng mới. Đã đổi thành Chưa có câu hỏi khi không có formId; đề có link Forms vẫn giữ trạng thái cũ. Không thêm text hướng dẫn hoặc chức năng ngoài phạm vi.

Không còn Minor mới để hoãn sau một fix pass. Full suite sau fix245/245 trong63tệp, typecheck/build:pages qua. Chrome fixture UI sau fix qua MC/CB/Grid/ảnh/required/group rename/frozen retry/fullwidth8trang/mobile. Luồng nền thực Pagesproxy→Hono→Postgres65425 cũng qua giao bài/student/offline/report/results/stats/PDF60097bytes/delete;errors0,overflowfalse,cloudWritesfalse. API/RPC/Storage mới của A/B/C vẫn chưa nghiệm thu.

## Các phần reviewer đặt ngoài phạm vi và quyết định

1. API/RPC/Storage thật, migration và triển khai: giữ pending tới khi nhận A/B/C. Chi phí: bản UI chưa phải nghiệm thu toàn luồng, không deploy để tránh nút mới gặp API chưa có.
2. Busy khi đổi topic prop mà không remount: giao diện thật dùng key=editorId và owner key nên không có đường đi đó; giữ điều kiện này. Nếu tái sử dụng component mà bỏ key, cần xử lý trạng thái busy riêng; chưa thay code chỉ để hỗ trợ đường dùng chưa tồn tại.
3. Nháp qua browser Back: plan đóng dialog khi đổi route, không dùng navigation blocker. Người dùng chủ động chuyển trang sẽ bỏ nháp chưa lưu; Hủy/đóng form tại chỗ vẫn có modal xác nhận bỏ sửa, lỗi API vẫn giữ draft.

Quyết định bố cục của root: form câu hỏi dùng dialog như hệ giáo viên hiện hành; chi phí một bước mở/đóng so với form thường trực. Yêu cầu mới full width của chủ dự án áp dụng shell/trang quản lý, giữ dialog có độ rộng dễ đọc.
