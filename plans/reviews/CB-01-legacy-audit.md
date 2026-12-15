# CB-01 — Đối chiếu mã nguồn và dữ liệu cũ

Trạng thái: Hoàn tất hồ sơ đối chiếu theo quyền tự nghiệm thu/chuyển task ngày 15/12/2026. Bắt đầu/kết thúc: 15/12/2026. Người thực hiện: Codex. Chưa xuất/nhập bản ghi thật (NT-06/NT-08).

## Phạm vi

Xác nhận hợp đồng dữ liệu của hệ thống Apps Script trước khi tạo fixture và công cụ nhập: lớp/học sinh, câu hỏi/đáp án/điểm gốc, thời gian bài nộp, vùng bấm hình, điểm danh và lời giải AI. Đây là bước đọc/đối chiếu, chưa chạy xuất dữ liệu hoặc thay đổi hệ thống đang dùng.

## Nguồn cần đối chiếu

- Dự án học sinh: https://script.google.com/home/projects/1epd9jiTLQq0vVgRyki2SDEZ5M-fiR38FIPJGjlsOEmpC0bxUhc8KARBm/edit
- Dự án giáo viên: https://script.google.com/home/projects/1B6pV5G5zSb5FIEru0m5aqBqDC2RcFGdDpz6Bq8MKg8Kz_bi2idePT2rH/edit
- Bộ kế hoạch trong plans. Định dạng nêu trong kế hoạch là giả định cần kiểm chứng, chưa phải bằng chứng từ dữ liệu nguồn.

## Kết quả hiện tại

- Đã nhận 12 tệp mới từ chủ dự án trong [student và teacher](../../legacy/apps-script/README.md). Đã đọc các hàm đọc/ghi/chấm/lời giải/thi/lịch; [hợp đồng nguồn chi tiết](CB-01-legacy-contract.md) là kết quả hiện hành. Bản tháng 10 bên dưới chỉ lưu nhật ký tham khảo.
- Kiểm tra cú pháp 7 tệp .gs và đọc 2 manifest JSON thành công, xác nhận hai bản Fb.gs/Quiz.gs giống nhau; [danh mục SHA-256 và phụ thuộc](CB-01-source-inventory.json). Chưa chạy Apps Script, gọi Google/Firebase hoặc đọc bản ghi thật. Không sửa mã nguồn chủ dự án đã cung cấp.
- Đã sửa giả định bộ xuất ở Plan 1: quizRaw/keyOf chỉ có ở học sinh; bộ xuất giáo viên phải dùng helper riêng + quizBuild/apiGet/fbQuery. Đã cập nhật Plan 0/1/2 về điểm lịch sử, Plan 3/4 về trường nguồn, Plan 5 về hotspots/phiên bản AI và Plan 6 về log bị cắt.
- Chủ dự án không nhớ chắc đã đổi tổng điểm đề hay chưa. Giữ got/thr/kq gốc để đối chiếu, không lấy tổng điểm hiện tại quy đổi bài cũ; không cộng bài cũ sang nhiệm vụ mới. Đây áp dụng quyết định trước đó về bài cũ, không khẳng định phục hồi được thang điểm lịch sử.
- Chủ dự án chốt ngày 15/12/2026: chức năng lập/duyệt lịch học bù theo ngày (`meta/lhb`) **Pending**, chờ hệ thống ổn định và chủ dự án cập nhật rule. Giữ dữ liệu nguồn để đối chiếu, chưa nhập thành lịch có hiệu lực hoặc triển khai giao diện/tính toán thay lịch thường. Mục này được theo dõi riêng tại PEND-01, không chặn nghiệm thu CB-01. Ghi chú báo cáo sĩ số tháng đã có màn tương ứng trong Plan 4, cần bổ sung nhập từ stat/slhs_note.
- Bản ghi thật, số lượng, tính đầy đủ ảnh/đáp án và đối chiếu Sheet thuộc NT-06. Thiếu mẫu dữ liệu thật được ghi rõ, không coi kiểm tra cú pháp là kiểm chứng dữ liệu vận hành.

## Lưu trữ: phát hiện từ bản tham khảo 22/10/2026

Đường dẫn và dòng dưới đây thuộc bản nguồn cũ nêu trên. Phần vắng mặt ở bản này chưa thể kết luận vắng mặt trong hệ thống đang chạy.

| Nội dung | Phát hiện lịch sử | Bằng chứng |
|---|---|---|
| Lớp/học sinh | `meta/classes.list`, `cls/{lop}.students` là mảng tên, `per` lưu giai đoạn học. Tên trùng bị bỏ qua khi thêm; đổi tên không đổi lịch sử bài làm. | `Code.gs:111–151`; `admin/Code.gs:668–732` |
| Đề/câu hỏi | `meta/topics.list` có `id,khoi,cd,t,fid,type`; `quizRaw` dùng Form hoặc cache `qz/qimg`. `parse` lấy mc/cb/grid nhưng không lấy required, điểm hoặc đáp án. LIST thành mc. | `Code.gs:56–106`; `Quiz.gs:21–41` |
| Ảnh | Data URI; cache thay ảnh bằng `@n`, ảnh ở `qimg/{id}_{n}.d`. Chuỗi ảnh lớn hơn 900000 bị thay null khi ghi cache. | `Quiz.gs:66–101` |
| Điểm | got/thr là điểm gốc. Grid đọc điểm Sheet; `sub` không lưu tổng điểm tối đa hoặc đáp án từng câu. Chưa đủ cơ sở quy đổi lịch sử chỉ từ sub. Forms API có grading.pointValue và grading.correctAnswers. | `Code.gs:156–215,280–289,507–515`; `admin/Code.gs:475–510` |
| Ngày/bài nộp | `sub/{topicId}_{epochMs}` có ts/name/lop/day/khoi/cd/t/id/got/thr/kq/may/no; `sd.rows[].ms` là epoch milliseconds. ts ghi timestamp, giải mã ra milliseconds. Ngày theo Asia/Ho_Chi_Minh; got/thr thiếu lưu null. | `Code.gs:3,474–515`; `Fb.gs:69–94` |
| Nhiệm vụ | `asg/{day}_{lop}.tasks` có no/at/items(id,times,thr). `sd` ghép ngày, lớp và 12 ký tự MD5 tên. Phải giữ ID nguồn và phát hiện trùng; không tự gộp học sinh theo tên. | `admin/Code.gs:160–192`; `Code.gs:307–345,503–512`; `Fb.gs:92–94` |
| Vùng bấm | `hot/{topicId}.regions`: q/id/opt/x/y/w/h, đơn vị phần trăm. Ghép ưu tiên ID, thiếu ID mới dùng tiêu đề. Chấm theo vùng đầu tiên; có chấm và mọi tâm trong vùng, tính cả biên. | `Code.gs:74–79,264–271`; `admin/Code.gs:305–312`; `Index.html:1437–1443` |
| Điểm danh | `att/{lop}_{day}_{n}` có day/lop/n/tiet/so/bu/vang/bo/t/src. t là milliseconds, bu là ngày được bù; giai đoạn học xét f <= ngày < o, khoa mặc định bật. | `admin/Att.gs:1–12,118–176`; `Code.gs:123–147` |
| AI/thi/lịch | Chưa tìm thấy triển khai keyOf, ai/, meta/exam, vio/, tkb hoặc tgr trong các tệp .gs của bản tham khảo; cần đọc bản mới. | Kiểm kê toàn bộ .gs của bản cũ |

Hai bản Quiz.gs học sinh/giáo viên giống nhau, SHA-256 `E87B93C6B4078E2289BAB3EE0E7232FBA139B50EF90B79CC7CD3C84197D5813D`; Fb.gs cũng giống nhau, SHA-256 `1DB58104FC01E4B582C57E07B66998F531546809C3BFB1EEEFCCEC22F0CAA069`.

## Việc tiếp theo

1. CB-01 đã hoàn tất hồ sơ theo quyền làm cuốn chiếu của chủ dự án; phạm vi và giới hạn nguồn đã ghi trong hợp đồng. PEND-01 chỉ xem xét lại khi hệ thống ổn định và có rule mới.
2. CB-03 tạo fixture ẩn danh, CB-04 cụ thể hóa nơi giữ điểm/bản ghi nguồn và quyền; chưa tự triển khai các task đó.
3. NT-06 xuất thật theo hợp đồng đã đối chiếu, đối chiếu số lượng sub/sd/rv/Sheet và dữ liệu thiếu; số liệu thật là điều kiện nghiệm thu NT-06/NT-08, chưa có ở CB-01.

## Danh sách kiểm tra

| Nội dung | Trạng thái | Bằng chứng cần có |
|---|---|---|
| Lớp, học sinh, tên trùng, ghi chú | Xác nhận theo mã | Hợp đồng mục 2; mẫu và số lượng thật chờ NT-06 |
| MC/CB/Grid, bắt buộc, ảnh | Xác nhận cách lấy; cache thiếu trường | Hợp đồng mục 3–4; required/điểm phải lấy từ Form, ảnh cache có thể thiếu |
| Điểm gốc, ngưỡng và kết quả cũ | Xác nhận got/thr gốc; tổng điểm lịch sử chưa xác định | Hợp đồng mục 5; chủ dự án không nhớ chắc lịch sử đổi thang |
| Thời gian/ngày/múi giờ | Xác nhận theo mã | Timestamp giải mã milliseconds, ngày Asia/Ho_Chi_Minh; chưa đối chiếu bản ghi thật |
| Vùng bấm hình | Xác nhận theo mã | Hotspot phần trăm, ghép ID, mọi tâm trong vùng, kể cả biên |
| Điểm danh/giai đoạn học/thời khóa biểu | Xác nhận nguồn; lhb Pending theo quyết định | Hợp đồng mục 7; phân biệt meta/lhb và att.bu; PEND-01 chờ rule mới |
| Lời giải AI | Xác nhận theo mã | Hợp đồng mục 6; ver phải khớp, không nhập stale như hợp lệ |
| Chế độ thi/vi phạm/bài hủy | Xác nhận theo mã | Hợp đồng mục 8; log chỉ 50 cuối, thiếu attemptId/eventId lịch sử |

## Nhật ký

- 15/12/2026: bắt đầu kiểm kê nguồn và cập nhật CB-01 sang Đang làm trong bảng theo dõi.
- 15/12/2026: đọc bản cũ 22/10 và ghi phát hiện tham khảo. Chủ dự án xác nhận bản cũ, yêu cầu tạo thư mục mới. Đã tạo thư mục nhận mã và chuyển CB-01 sang Chờ xử lý.
- 15/12/2026: nhận 12 tệp mới, chuyển lại Đang làm, kiểm kê SHA-256/cú pháp và đối chiếu dữ liệu trong mã; cập nhật các hợp đồng kế hoạch sai/thiếu. Chủ dự án trả lời không nhớ chắc lịch sử đổi thang điểm; ghi rõ giới hạn và giữ điểm gốc. Chờ một quyết định về lịch học bù.
- 15/12/2026: chủ dự án quyết định lịch học bù Pending đến khi hệ thống ổn định và cập nhật rule. Tách thành PEND-01 trong bảng theo dõi; cập nhật CB-01 sang Chờ nghiệm thu, chưa đánh Hoàn tất và chưa thực hiện xuất/nhập thật.
