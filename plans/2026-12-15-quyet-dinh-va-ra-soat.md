# Quyết định đã chốt và các điểm còn mở

Tài liệu bổ sung cho thiết kế và Kế hoạch 1–6. Chỉ cập nhật tài liệu; chưa triển khai phần mềm. Những mục còn mở bên dưới phải được giải quyết trước khi triển khai tác vụ liên quan.

## Quyết định của chủ dự án

- Ngày 16/12/2026: dùng trực tiếp project Supabase Singapore hiện tại `rugtzfigswpodskbqflr`; dừng tạo project staging riêng. Đây là ngoại lệ môi trường do chủ dự án quyết định, thay yêu cầu ba môi trường cloud ở các kế hoạch cũ. Kiểm thử tự động, reset và fixture demo tiếp tục chỉ dùng DB local. Pages preview chưa có đích API riêng nên được cấu hình tắt; bản online dùng origin ổn định.

- Học sinh trùng tên trong một lớp: thêm hậu tố A, B, C… theo thứ tự danh sách nguồn từ trên xuống. Giữ ánh xạ tên nguồn và định danh của từng em; không đánh lại hậu tố khi sắp xếp giao diện. Bài nộp cũ chỉ có tên và khớp nhiều em được giữ riêng để đối chiếu, không tự gán cho A hoặc B. Điểm danh và báo hoàn thành nhập theo tên cũng phải báo trường hợp khớp nhiều em.
- Nhập dữ liệu lần nữa giữ PIN đã cấp; không tự đổi PIN của học sinh đã có. Mã băm không khôi phục được PIN rõ: giữ tệp PIN đã xuất và không ghi đè bằng PIN mới không khớp CSDL.
- Khi mất bản in/tệp PIN, giáo viên chỉ đặt lại cho từng học sinh cần cấp lại. Không đọc lại PIN cũ từ mã băm, không tự đặt lại cả lớp và không đổi PIN khi nhập dữ liệu lần nữa. PIN mới chỉ hiện một lần để in/cấp lại; các em còn lại dùng PIN cũ.
- Nhập điểm danh ở Kế hoạch 3. Kế hoạch 1 phải có đầy đủ API, trang và luồng đổi mật khẩu lần đầu.
- Luyện tập: học sinh được mở gợi ý AI ngắn ngay khi đang làm; nút “Xem chi tiết” mở dialog có giải thích và đáp án.
- Bật chế độ thi tự động tắt AI của trường. Tắt chế độ thi khôi phục trạng thái AI trước khi bật thi; trạng thái cũ là tắt thì vẫn tắt. Cả API và giao diện áp dụng quy tắc này.
- Tắt thi sau khi bài bị hủy: giữ nguyên bản ghi “Bị hủy” và nhật ký; học sinh bắt đầu lượt mới với attemptId/seed mới, đáp án trống. Không khôi phục bài cũ, kể cả sau mở khóa; gọi nộp attemptId đã hủy vẫn bị từ chối. Lượt chưa bị hủy được tiếp tục bình thường.
- Mỗi lượt làm giữ nguyên đề, đáp án, điểm từng câu và cờ bắt buộc tại thời điểm bắt đầu. Nháp, chấm và xem lại dùng phiên bản đó, kể cả khi giáo viên sửa/xóa câu gốc.
- Bài thuộc ngày nào chỉ tính nhiệm vụ ngày đó. Máy chủ chỉ nhận bài mới trước 00:00 ngày kế tiếp theo Asia/Ho_Chi_Minh; đúng 00:00 hoặc trễ dù 1 giây đều từ chối, kể cả đã bấm nộp lúc mất mạng trước hạn. Không nhận bù, không chuyển ngày/nhiệm vụ. Chỉ gửi lại để đọc kết quả một bài đã được lưu đúng hạn thì được, không tạo thêm bài.
- API nộp quá hạn trả 410 `{ code: 'ATTEMPT_EXPIRED', error: 'Bài làm đã hết hạn nộp trong ngày. Em không thể nộp bài này nữa.' }`. Hàng đợi dừng gửi lại sau phản hồi này, giữ dữ liệu ở trạng thái hết hạn để hiện thông báo, không báo đã nộp và không tự chuyển đáp án sang lượt mới.
- Câu mới mặc định bắt buộc; giáo viên được bỏ chọn. Học sinh phải trả lời đủ câu bắt buộc trước khi nộp; câu bảng bắt buộc phải chọn đủ từng dòng. API cũng kiểm tra điều kiện này.
- Câu không bắt buộc bị bỏ qua nhận 0 điểm; điểm tối đa của câu vẫn nằm trong mẫu số khi quy đổi tổng 1000. Câu bảng không bắt buộc được chấm từng dòng đã trả lời, dòng bỏ trống nhận 0.
- Giáo viên phải khai báo đủ đáp án đúng trước khi lưu câu hỏi, kể cả mỗi dòng câu bảng. Quy tắc này độc lập với cờ học sinh có bắt buộc trả lời hay không. Dữ liệu cũ thiếu đáp án phải báo riêng, không âm thầm coi là câu hợp lệ.
- Đề cũ thiếu đáp án/vùng bấm đúng vẫn được nhập để bảo toàn dữ liệu, nhưng chưa được giao bài hay tạo lượt mới cho đến khi hoàn thiện đáp án. Báo rõ mã đề, câu/dòng thiếu; không tự gán đáp án giả hoặc bỏ câu khỏi mẫu số để coi đề hợp lệ. Quy tắc từ chối lưu câu mới thiếu đáp án vẫn giữ nguyên. Cách bổ sung đáp án kho chung/nhập lại nguồn cần cụ thể hóa khi chốt hợp đồng xuất nhập.
- Quy mô do chủ dự án cung cấp: trong một trường, cùng một tiết có khoảng 3 lớp, tổng tối đa khoảng 130 học sinh cùng dùng. Đây là mức đồng thời của một trường, chưa phải tổng mọi trường. Hướng hosting miễn phí phải được đánh giá theo số lượt gọi, dung lượng ảnh/phiên bản đề và số trường cùng hoạt động; không suy ra hiệu năng chỉ từ số tài khoản.
- Đã chốt Cloudflare Pages + Supabase cho một trường, khoảng 130 học sinh đồng thời. Ưu tiên đưa mọi xử lý phù hợp sang client để giảm tải; phần quyết định quyền/điểm/hạn/thi vẫn do máy chủ xác minh. [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md) là hợp đồng triển khai nền tảng mới.
- Hướng cache cần cụ thể hóa khi chọn nền tảng: tệp giao diện và ảnh theo phiên bản; nội dung đề học sinh không có đáp án, gắn phiên bản đề đã phát; danh sách theo trường/lớp và làm mới khi điểm danh/thông tin thay đổi. Dữ liệu riêng và bài làm tách theo tài khoản; đăng xuất không để em tiếp theo đọc cache em trước. Cache không quyết định quyền đăng nhập, hạn nộp, trạng thái hủy hoặc điểm. Chỉ đồng bộ nháp khi có thay đổi, gộp các thay đổi gần nhau; không tải lại đề cho mỗi lần chọn đáp án. Ước lượng phải phân biệt lượt HTTP, Edge Function, truy vấn CSDL và kết nối Realtime; cache ở máy chủ giảm truy vấn nhưng không mặc nhiên loại lượt HTTP/Function.

## Các điểm cần đối chiếu hoặc kiểm chứng trước triển khai

1. **Thang điểm cũ:** CB-01 đã xác nhận got/thr là điểm gốc, timestamp giải mã milliseconds và ngày theo Asia/Ho_Chi_Minh. Nguồn không lưu tổng điểm lịch sử; chủ dự án không nhớ chắc đã đổi thang điểm. Bài cũ giữ nguyên điểm/ngưỡng/kết quả để đối chiếu, không tự quy đổi bằng raw_total hiện tại hoặc tính vào nhiệm vụ mới. Số lượng/bản ghi thật cần đối chiếu ở NT-06; CB-04 cụ thể hóa nơi giữ bản nguồn.
2. **Vùng bấm hình cũ:** CB-01 đã xác nhận hot/{topicId}.regions gồm q/id/opt/x/y/w/h, đơn vị phần trăm, ghép ưu tiên ID; NT-06 xuất hotspots.json, AI-01 nhập/kiểm tra theo Plan 5 đã cập nhật. Mẫu thật, vùng trùng/thiếu và ảnh lỗi kiểm chứng khi xuất/nhập, không bỏ câu khỏi mẫu số.
3. **Quyền truy cập:** hợp đồng đã được đưa vào Plan 0: API/RPC xác minh phiên/quyền theo lớp/đề được giao, login kiểm tra điểm danh. Cần kiểm thử truy cập chéo, không dựa vào cache hoặc lọc UI để cấp quyền.
4. **Hàng đợi:** hợp đồng theo chủ bài/attemptId và xử lý 401/409/410 đã có trong Plan 0/2. Cần nghiệm thu đổi tài khoản, tải lại trang, gửi lại sau mất phản hồi; không gửi bài của em trước bằng phiên của em sau.
5. **Chế độ thi:** Plan 0/6 đã định nghĩa eventId/attemptId và khóa chung lượt nộp/hủy. Cần kiểm thử đồng thời và log cũ thiếu định danh; không suy diễn đã chạy đúng chỉ từ tài liệu.
6. **Vận hành dữ liệu:** cần route phục vụ ảnh; lệnh cấp vai trò admin cho AI kho chung; tránh reset CSDL thử nghiệm trỏ nhầm CSDL thật. [CB-01 đã đối chiếu 12 tệp Apps Script](reviews/CB-01-legacy-contract.md), sửa phụ thuộc bộ xuất giáo viên và giữ phiên bản AI; chưa xuất/đọc dữ liệu thật. Chủ dự án chốt ngày 15/12/2026: lịch học bù meta/lhb **Pending (PEND-01)** đến khi hệ thống ổn định và có rule mới; giữ nguồn đối chiếu, chưa triển khai chức năng. Mục này không chặn CB-01. Ghi chú tháng stat/slhs_note phải được nhập vào headcount_notes của Plan 4.
7. **Đánh giá vận hành nền tảng đã chọn:** Cloudflare Pages + Supabase đã chốt cho một trường, khoảng 130 em đồng thời; kiến trúc tại [Plan 0](2026-12-15-plan-0-cloudflare-supabase-client.md). Chưa đo tải hoặc băng thông thực tế nên chưa khẳng định Free đủ cho toàn năm; kiểm tra khi triển khai theo kịch bản cache lạnh/ấm.

## Kiểm tra tài liệu khi cập nhật

- Đọc Plan 0 trước Kế hoạch 1–6; các file migration dùng timestamp Supabase theo bảng chuyển đổi, AI đứng trước thi; không tạo song song migration cũ/mới. URL nghiệp vụ được giữ trừ GET báo cáo chuyển sang source cho client tính như đã ghi rõ.
- Các kiểm thử trong kế hoạch là yêu cầu nghiệm thu trong tương lai, chưa phải kết quả đã chạy.
- Mỗi lần chốt một mục còn mở, cập nhật các kế hoạch liên quan và bỏ mục đó khỏi danh sách còn mở.
