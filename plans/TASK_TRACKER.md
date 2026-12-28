# Bảng theo dõi triển khai IC3

**Hiện tại 28/12/2026:** Code đã hợp nhất tại D:/GameApps/ic3moslearning, nhánh main. Tiến độ thống nhất: **21 Hoàn tất, 18 Chờ nghiệm thu, 10 Đang làm, 4 Chờ xử lý, 10 Chưa làm**. [Đủ 63 task](tracking/CURRENT_PROGRESS.md) · [Báo cáo hợp nhất](reviews/CONSOLIDATION_20261228.md). Các cập nhật theo ngày bên dưới là lịch sử; dùng bảng hiện tại để giao việc tiếp.

Ngày lập: 15/12/2026. Phạm vi: một trường, khoảng 130 học sinh đồng thời; Cloudflare Pages + Supabase, ưu tiên client.

**Cập nhật 23/12 — Menu giáo viên:** Đã online đủ 7 nhóm/19 mục theo thứ tự đã chốt; accordion mặc định Hoạt động giảng dạy và menu trượt ở màn hình <=1000px. Năm mục chưa có chức năng để trang trống theo quyết định chủ dự án. Web 136/136, typecheck/Pages build và Chrome trên tài nguyên production ở 4 kích thước đạt. Ghi chú GV-02 trong workbook đã cập nhật, không đổi trạng thái các chức năng chưa hoàn thành. [Bằng chứng](reviews/TEACHER_MENU_20261223.md).

**Cập nhật 23/12 — DD-06 hoàn tất:** Đã khôi phục màn Điểm danh dạng lưới theo mã cũ, lịch sử đủ các ngày, cột cố định và đếm Có mặt/Vắng; thêm học sinh lấy ngày đang điểm danh theo xác nhận chủ dự án. Web 145/145, DB thử 13/13, typecheck/Pages build và Chrome production ở 5 kích thước đạt. Đã đồng bộ API, migration 00660 và Pages. [Bằng chứng](reviews/ATTENDANCE_REFERENCE_20261223.md).

**Phản hồi Điểm danh 23/12:** Đã online bóng liền hai bên cột, nút Nghỉ học rõ chữ, focus nhẹ, Ngày/Lớp không đậm và nhóm lớp theo khối. Đăng nhập theo điểm danh thay thế cấu hình PIN cũ theo xác nhận: bật = theo điểm danh, không PIN; tắt = bắt buộc PIN. Toàn bộ 341 kiểm thử và 7 tổ hợp Chrome production đạt. [Bằng chứng](reviews/ATTENDANCE_LOGIN_POLICY_20261223.md).

**Chỉnh giao diện 23/12:** Đã bỏ KHÔNG GIAN GIẢNG DẠY/Đã sẵn sàng khỏi bố cục chung; bóng Điểm danh không phủ hàng tổng tiết, giảm độ đậm tổng và bỏ đậm Đăng nhập theo điểm danh. 35 kiểm thử, build/typecheck và Chrome production 4 tổ hợp đạt. [Bằng chứng](reviews/ATTENDANCE_LABEL_CLEANUP_20261223.md).

**Sửa lỗi 23/12 — Công tắc đăng nhập:** Đã tách trạng thái lưu để bật/tắt Đăng nhập theo điểm danh không làm mờ/khóa cả bảng; giữ bản nháp, vị trí cuộn và xử lý phản hồi chậm/lỗi. Toàn bộ 344 kiểm thử và Chrome production desktop/mobile đạt. [Bằng chứng](reviews/ATTENDANCE_MODE_FLICKER_20261223.md).

**Sửa Điểm danh 23/12:** Hàng Nghỉ học mờ/khóa ngay và vẫn Bỏ nghỉ được; thanh thao tác cố định ở đáy khi cuộn; chặn ngày tương lai ở UI/API/DB theo giờ Việt Nam. Đã online migration 00680, API và Pages 2c6bb544; 348/348 kiểm thử, typecheck/build và Chrome production desktop/mobile đạt. [Bằng chứng](reviews/ATTENDANCE_ROWS_FOOTER_DATE_20261223.md).

**Ngân hàng đề 24/12 — NH-01..06 đã online:** CRUD/Import ba cấp, chia sẻ kế thừa có chọn trường, bản sao riêng trước giao bài, môn học thực cho học sinh và tài khoản admin riêng đã hoàn tất. 397/397 kiểm thử, typecheck/build, Chrome production và Storage/làm/nộp/xem lại thật đạt. Giữ nguyên 36 đề, 18 câu và 2 bài nộp; lienpv vẫn teacher. GV-03/GV-04 tổng còn theo NT-07/nghiệm thu, 34 Forms chưa nhập. [Tiến độ](tracking/NGAN_HANG_DE_TRACKER.md) · [Bằng chứng](reviews/QUESTION_BANK_ROLLOUT_20261223.md).

## Cách dùng

- [Mở bảng Excel theo dõi](tracking/IC3_Task_Tracker.xlsx).
- File Excel đi kèm là nơi cập nhật tiến độ hằng ngày: trạng thái, người phụ trách, ngày bắt đầu/kết thúc, bằng chứng và ghi chú. Tài liệu Markdown này là danh mục task và tiêu chí nghiệm thu, không tự đồng bộ với Excel.
- Ban đầu toàn bộ 63 task là **Chưa làm**; chưa có mã triển khai được xác nhận hoàn tất. Không tính việc đã viết kế hoạch thành tiến độ phần mềm.
- Trạng thái: Chưa làm → Đang làm → Chờ nghiệm thu → Hoàn tất; dùng Chờ xử lý khi vướng dữ liệu/tài khoản hoặc lỗi cần gỡ.
- Chỉ đánh Hoàn tất khi đạt tiêu chí, các phụ thuộc đã hoàn tất, có ngày kết thúc và đường dẫn bằng chứng. Task chờ chủ dự án kiểm tra giữ Chờ nghiệm thu.
- Chủ dự án cho phép làm cuốn chiếu ngày 15/12/2026: tự kiểm tra và chuyển task khi đủ tiêu chí; không chờ xác nhận giữa các task. Ưu tiên bản local chạy thử theo luồng. Phần cloud còn chờ tài khoản được ghi riêng, không tính hoàn tất nhầm; có thể làm phần local độc lập với phụ thuộc cloud và phải ghi rõ ngoại lệ trong nhật ký.
- Chưa ấn định người thực hiện hoặc lịch hoàn thành. Ghi chú lý do cụ thể khi chờ xử lý; không dùng phần trăm ước lượng để thay kiểm tra.
- Các mục Plan 0 được phân bổ vào task tương ứng của Plan 1–6 và triển khai; không thực hiện Plan 0 thành một dự án riêng rồi làm lại các phần đó.

## Tổng hợp tiến độ

**Cập nhật21/12:**20/63Hoàn tất,12Đang làm; GV-04 đã có UI Bộ đề/QuestionEditor MC/CB/Grid/ảnh/required và fullwidth8trang quản lý.245tests+typecheck/build+Chrome fixtureUI cùng regression thực/offline qua; review đã sửa một lượt. GV-04 giữ Đang làm vì chờ A/B/C để xác minh API/Storage mới và tích hợp, chưa deploy trong ca thi. [Bằng chứng](reviews/TEACHER_EDITOR_UI_CHECKPOINT.md).

**Mốc 17/12:** bản học sinh đã online; mốc cache giao diện/offline vừa qua146/146 tests, typecheck/build và Chrome qua Pages proxy/Hono/Postgres. HS-04/06 hoàn tất, tổng16/63; HS-03 còn Storage/cache ảnh NT-07. Agent khác tiếp tục nhiệm vụ/kết quả trong checkout riêng; không tính các phần đó đã xong. [Bằng chứng](reviews/STUDENT_OFFLINE_CHECKPOINT.md).

**Mốc khung online đầu ngày 16/12/2026:** bản khung đã online tại https://ic3moslearning.pages.dev, dùng CSDL Singapore hiện tại theo quyết định của chủ dự án; staging riêng dừng. Core 11 bảng bật RLS, Edge/Pages đã deploy và kiểm tra thực. **10/63 task hoàn tất:** CB-01–04, NT-01–05 và HS-01. Chủ dự án đã đăng nhập/đổi mật khẩu thành công, metadata cloud xác nhận must_change_password=false. Suite nền **46/46 tests**, typecheck qua; build đã kiểm tra ở checkpoint online. [Bằng chứng](reviews/CLOUD_PREVIEW_VERIFICATION.md). Bổ sung [import Excel](EXCEL_IMPORT.md) để đưa dữ liệu vào nhanh hơn. Các mốc cũ bên dưới giữ để đối chiếu lịch sử.

Tiến độ thực tế hiện xem tại Excel và [nhật ký triển khai cuốn chiếu](reviews/IMPLEMENTATION_LOG.md). CB-01/CB-03/CB-04 đã có hồ sơ đủ tiêu chí; CB-02 đã có tài khoản, project Singapore và Supabase CLI, còn Cloudflare CLI và cấu hình cloud. Bản local đăng nhập chạy được; chưa có luồng làm/nộp bài hoặc dữ liệu thật.

Cập nhật Excel import 16/12: NT-08 **Đang làm**, đã có mẫu, UI xem trước, API/RPC nhập lô giữ PIN/receipt retry; **59/59 tests**, typecheck và Pages build qua, dependency runtime 0 lỗ hổng. [Bằng chứng](reviews/EXCEL_IMPORT_CHECKPOINT.md). BoDe chỉ nhận metadata/link chỉnh sửa Forms, còn cần NT-06/07 và dữ liệu thật để nhập câu/đáp án/ảnh, đối chiếu rồi đóng NT-08. Chrome local đang bị phần mềm quản lý máy chuyển sang danh sách website được phép nên chưa nghiệm thu trực quan luồng Excel trên trình duyệt.

**Bổ sung mới nhất:** Import đã chuyển vào từng chức năng Lớp học/Học sinh/Bộ đề, mẫu riêng và server kiểm tra scope; **73/73 tests trong 18 tệp**, typecheck/Pages build qua. [Checkpoint](reviews/FEATURE_IMPORT_CHECKPOINT.md). NT-06, NT-08 và GV-02 Đang làm, **tổng hoàn tất vẫn 10/63**. Đã chuẩn bị [bộ xuất nguồn Forms](../legacy/GOOGLE_FORMS_EXPORT.md), chưa chạy Google thật; CRUD thêm/sửa/xóa tiếp tục trong các màn này theo GV-01–04, chưa đánh hoàn tất. Rule lịch học bù không đổi.

Cập nhật 15/12/2026: Supabase CLI đã đăng nhập/link Singapore; đọc từ xa thấy chưa có bảng public hoặc Edge Function, dry-run core chưa áp dụng. Wrangler chưa đăng nhập, Pages/môi trường thử riêng chưa có. NT-01–NT-05 có phần local, 24/24 tests qua; xem [bằng chứng và giới hạn](reviews/LOCAL_PREVIEW_VERIFICATION.md). **Tạm dừng theo yêu cầu chủ dự án sau checkpoint GitHub**, tiếp tục tại máy nhà theo [bàn giao](HANDOFF.md); không tự triển khai task tiếp trong thời gian tạm dừng.

## Hạng mục Pending ngoài 63 task hiện tại

Ngày 16/12/2026, chủ dự án yêu cầu tiếp tục. Đã phục hồi local và kiểm tra lại 24/24 tests; CB-02 tiếp tục phần kết nối cloud, HS-01 bắt đầu phần bộ chấm thuần trong lúc chờ quyền Cloudflare. Ghi chú tạm dừng ngày 15/12 ở trên là mốc bàn giao, không còn là trạng thái hiện hành.

Cùng ngày: bộ chấm/required đã qua RED→GREEN và rà soát riêng; **35/35 tests**, typecheck/build và Pages Function compile qua. Đã kiểm tra Chrome desktop/mobile + login/logout thực. HS-01 chờ nghiệm thu cùng phụ thuộc NT-02; [chi tiết](reviews/HS-01-grading-checkpoint.md). Wrangler đã kết nối; CB-02 chờ phê duyệt tạo project staging riêng.

Cập nhật mới nhất 16/12: chủ dự án chọn dùng trực tiếp CSDL Singapore và dừng staging. Core đã áp cloud, 11/11 bảng bật RLS và secret API đã cấu hình; Pages/Edge chưa deploy, đang chờ phê duyệt tạo Pages + đưa bản khung lên online. Các ghi chú chờ tạo staging ở trên là lịch sử và đã được thay bởi quyết định này.

| Mã | Hạng mục | Trạng thái | Khi xem xét lại | Xử lý hiện tại |
|---|---|---|---|---|
| PEND-01 | Lập và duyệt lịch học bù theo ngày (`meta/lhb`) | Pending — chủ dự án chốt 15/12/2026 | Hệ thống ổn định và chủ dự án cập nhật rule | Giữ dữ liệu nguồn để đối chiếu; chưa triển khai UI/tính toán hoặc nhập thành lịch có hiệu lực. Chia task sau khi chốt rule; không chặn CB-01. |
| PEND-02 | Chuyển lớp, chuyển trường | Để sau — chủ dự án chốt 16/12/2026 | Các chức năng chính đã đưa vào hoạt động ổn định | Bỏ khỏi phạm vi GV-01/GV-02 hiện hành; không có endpoint/nút chuyển lớp/trường. Giữ đặc tả chuyển hồ sơ và lịch sử để quay lại sau. |

PEND-01/PEND-02 không tính thêm vào 63 task hoặc phần trăm hoàn thành. GV-01/GV-02 đã điều chỉnh tên/phạm vi/phụ thuộc trong JSON và workbook, giữ nguyên mã task và tiến độ đã ghi. GV-01 dùng NT-02/04 và nền bảng bảo vệ lịch sử; GV-02 dùng GV-01. Nút thêm học sinh trên màn điểm danh làm cùng DD-06, đối chiếu dữ liệu cũ thật vẫn thuộc NT-08/VH-04.

| Giai đoạn | Số task | Đã hoàn tất |
|---|---:|---:|
| CB — Chuẩn bị | 4 | 4 |
| NT — Nền tảng | 9 | 5 |
| HS — Học sinh làm bài | 10 | 5 |
| DD — Điểm danh và thời khóa biểu | 8 | 1 |
| GV — Quản lý của giáo viên | 10 | 6 |
| AI — Bấm hình và AI | 9 | 0 |
| THI — Chế độ thi | 9 | 0 |
| VH — Triển khai và nghiệm thu | 4 | 0 |
| **Tổng** | **63** | **21** |

## Trình tự và các mốc kiểm tra

1. Bắt đầu CB-01 và CB-02; các task khác theo cột phụ thuộc.
2. Sau NT-09: kiểm tra đăng nhập và dữ liệu cũ đã nhập.
3. Sau HS-10: thử làm bài, mất mạng, nộp và xem lại; dùng fixture nhiệm vụ trong lúc UI giao bài chưa có.
4. Sau DD-08: kiểm tra điểm danh và danh sách học sinh được vào bài.
5. Sau GV-06/GV-10: giáo viên tự quản lý, giao bài và kiểm tra báo cáo.
6. Sau AI-09: kiểm tra bấm hình và lời giải AI thật.
7. Sau THI-09: kiểm tra vi phạm, bài hủy, lượt mới và công tắc AI.
8. Chỉ phát hành sau VH-04. Môi trường demo từng giai đoạn có thể dùng fixture; không coi demo là nghiệm thu tải thực tế.

## CB — Chuẩn bị

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| CB-01 | Đối chiếu mã nguồn và dữ liệu cũ | Không | Xác nhận JSON, điểm gốc, ngày, vùng bấm và lời giải; ghi rõ dữ liệu thiếu. | P1/6;P1/7;P3/2;P5/1;P5/7;P6/6 |
| CB-02 | Chuẩn bị Cloudflare, Supabase và kho mã | Không | Có project, môi trường local/staging/production và nơi giữ secrets riêng. | P0/0.1;P0/0.6;P1/1 |
| CB-03 | Chuẩn bị bộ dữ liệu thử đã ẩn danh | CB-01 | Có tên trùng A/B, câu bắt buộc/tùy chọn, đề lỗi và dữ liệu nghỉ/học lại. | P1/7;P2/1;P3/1;P4/1 |
| CB-04 | Lập danh mục RPC, migration và quyền | CB-01 | Có hợp đồng API/RPC, thứ tự migration và ma trận quyền; theo Plan 0. | P0/0.3;P1/2 |

## NT — Nền tảng

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| NT-01 | Dựng React, Edge API và proxy cùng origin | CB-02, CB-04 | Health hoạt động; proxy đúng cookie/body; frontend không có secret. | P1/1;P0/0.1 |
| NT-02 | Tạo CSDL, phiên và revision tài nguyên | NT-01 | Migration local chạy được; có ràng buộc, RLS và reset không trỏ production. | P1/2;P0/0.1;P0/0.3 |
| NT-03 | Đăng nhập và đổi mật khẩu giáo viên | NT-02, CB-03 | Đăng nhập/đăng xuất đúng; buộc đổi mật khẩu tạm; thu hồi phiên. | P1/3;P0/0.1 |
| NT-04 | Đăng nhập PIN và giới hạn thử sai | NT-02, CB-03 | PIN 4 số giữ số 0 đầu; giới hạn sai trên DB; không lộ PIN/ghi chú. | P1/4;P0/0.1 |
| NT-05 | Làm giao diện đăng nhập và đổi mật khẩu | NT-03, NT-04 | Đi đúng trang theo vai trò; hiện lỗi tiếng Việt; đổi mật khẩu hoàn chỉnh. | P1/5 |
| NT-06 | Xuất dữ liệu thật từ Apps Script | CB-01, CB-03 | Xuất tiếp được; có số lượng đối chiếu; không commit dữ liệu học sinh. | P1/6 |
| NT-07 | Lưu và đọc ảnh bằng Supabase Storage | NT-02 | Ảnh trùng dùng chung object; ảnh riêng không bị đọc chéo; không lưu ổ đĩa Edge. | P0/0.4;P4/3;P1/7 |
| NT-08 | Nhập lớp, học sinh, đề và bài nộp cũ | NT-04, NT-06, NT-07 | Nhập lại không trùng/đổi PIN; tên A/B đúng; đề thiếu đáp án được giữ và khóa giao. | P1/7;P0/0.4 |
| NT-09 | Tạo trang tổng quan đối chiếu dữ liệu | NT-05, NT-08 | Giáo viên thấy đúng lớp/sĩ số/số đề/bài nộp; không thấy lớp người khác. | P1/8 |

## HS — Học sinh làm bài

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| HS-01 | Viết bộ chấm điểm và kiểm tra câu bắt buộc | NT-02, CB-03 | Đúng thang 1000; bỏ câu tùy chọn nhận 0; câu bảng chấm từng dòng. | P2/1 |
| HS-02 | Tạo phiên bản đề, lượt làm và API start | HS-01, NT-04 | Giữ cố định đề/đáp án; đề chưa sẵn sàng không được mở; không lộ đáp án. | P2/2;P0/0.3 |
| HS-03 | Cache đề, ảnh và dữ liệu theo tài khoản | HS-02, NT-05, NT-07 | Mở lại dùng cache; đổi tài khoản không lộ dữ liệu; cập nhật không reload giữa bài. | P2/7;P0/0.2 |
| HS-04 | Lưu nháp tức thời và đồng bộ theo thay đổi | HS-02, NT-05 | Chọn đáp án lưu local ngay; gộp PUT; không gửi khi không đổi; seq chống ghi đè. | P2/2;P2/7;P0/0.2 |
| HS-05 | Nộp bài nguyên tử và kiểm tra hạn trong ngày | HS-01, HS-02 | Gửi trùng chỉ một bài; chỉ báo sau commit; đúng 00:00 bị từ chối. | P2/3;P0/0.3;P6/6 |
| HS-06 | Làm hàng đợi offline theo chủ bài | HS-04, HS-05 | Mất mạng không mất bài; 401 giữ chờ; 410 dừng gửi; không nộp bằng tài khoản khác. | P2/7;P0/0.2 |
| HS-07 | Nhập nhiệm vụ và API lịch sử hôm nay | HS-05, NT-08 | Ngưỡng điểm cũ quy đổi đúng; đếm đạt đúng nhiệm vụ; không chuyển ngày. | P2/5 |
| HS-08 | Làm màn chọn bài, nhiệm vụ và lịch sử | HS-03, HS-07 | Hiện tiến độ và báo hoàn thành đúng; có trạng thái chưa giao bài. | P2/6 |
| HS-09 | Làm màn bài thi và các dạng MC/CB/Grid | HS-04, HS-06, HS-08 | Xáo theo seed; gửi chỉ số gốc; chỉ câu bắt buộc chặn nộp; dùng được trên điện thoại. | P2/7 |
| HS-10 | Làm màn kết quả và xem lại | HS-05, HS-09 | Hiện đúng điểm; xem đúng phiên bản và chủ bài trong ngày; không xem bài người khác. | P2/4;P2/8 |

## DD — Điểm danh và thời khóa biểu

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| DD-01 | Viết quy tắc giai đoạn học và thời khóa biểu | NT-02, CB-03 | Đúng ngày nghỉ/học lại, buổi bù, tiết chồng và lịch áp dụng theo ngày. | P3/1 |
| DD-02 | Nhập điểm danh, giai đoạn học và lịch cũ | DD-01, NT-08 | Nhập lại không trùng; tên không khớp/mơ hồ được báo; giữ khóa lớp. | P3/2 |
| DD-03 | Lọc và kiểm tra đăng nhập theo điểm danh | DD-02, NT-04, NT-05 | Lớp khóa chưa điểm danh không vào; gọi trực tiếp login cũng bị chặn. | P3/3 |
| DD-04 | Tạo RPC điểm danh và nghỉ/học lại/bổ sung | DD-01, DD-02, NT-03 | Ghi nhiều thay đổi nguyên tử; buổi bù/tiết trùng bị kiểm tra; không sửa lớp khác. | P3/4 |
| DD-05 | Tạo API thời khóa biểu và giờ ra vào | DD-01, DD-02, NT-03 | Phiên bản theo giáo viên, giờ theo trường; lưu lỗi không mất bản cũ. | P3/5 |
| DD-06 | Làm khung giáo viên và màn điểm danh | DD-03, DD-04, NT-09 | Bảng đúng lịch sử; chọn lớp/khóa lớp/sửa buổi hoạt động; lỗi không mất thao tác. | P3/6 |
| DD-07 | Làm màn lịch và giờ ra vào lớp | DD-05, DD-06 | Tên lớp dài không bị cắt; tự chọn lớp theo giờ; chỉnh lịch chỉ lưu khi bấm Lưu. | P3/7 |
| DD-08 | Nghiệm thu luồng điểm danh và đăng nhập | DD-06, DD-07 | Kiểm lớp 2 buổi, buổi bù, nghỉ/học lại nhiều lần và thao tác đăng nhập trực tiếp. | P3/1;P3/3;P3/4;P3/6;P3/7 |

## GV — Quản lý của giáo viên

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| GV-01 | Quản lý lớp, học sinh và PIN | NT-02, NT-04 | CRUD bảo vệ lịch sử; tên trùng A/B ổn định; reset PIN đúng một em. Chuyển lớp/trường PEND-02. | P4/1 |
| GV-02 | Làm màn lớp, học sinh và in PIN | GV-01 | Dán danh sách có xem trước/retry; tải/in PIN; lỗi xóa rõ ràng. Nút nhúng điểm danh làm cùng DD-06. | P4/2 |
| GV-03 | Tạo API chủ đề, câu hỏi riêng và sao chép | GV-01, NT-07, HS-02 | Kho chung chỉ đọc/sao chép; required mặc định; thiếu đáp án không lưu. | P4/3 |
| GV-04 | Làm màn soạn câu hỏi và cờ Bắt buộc | GV-02, GV-03 | Soạn MC/CB/Grid có ảnh; giữ lựa chọn khi lỗi; xem kho chung không sửa được. | P4/4 |
| GV-05 | Tạo RPC giao/sửa/sao chép nhiệm vụ | GV-01, HS-02, HS-05 | Đúng khối/quyền; không giao đề thiếu đáp án; sao chép không ghi đè âm thầm. | P4/5 |
| GV-06 | Làm màn giao bài cho nhiều lớp | GV-02, GV-05 | Mặc định 3 lần/900 điểm; chọn cả khối; hiện xác nhận và lỗi theo lớp. | P4/5 |
| GV-07 | Cấp nguồn kết quả và tính dashboard ở client | GV-05, HS-05, GV-01 | Nguồn chỉ đúng phạm vi; lọc/nhóm/biểu đồ từ cache; không tải đáp án để thống kê. | P4/6;P0/0.2 |
| GV-08 | Làm màn theo dõi kết quả và dashboard | GV-02, GV-07 | Bộ lọc/chip điểm/tải lại riêng đúng; xóa bài phải xác nhận và đếm đúng. | P4/7 |
| GV-09 | Cấp nguồn và tính số tiết/sĩ số ở client | GV-01, DD-04, DD-05 | Đúng buổi bù/ngày nghỉ/cuối tháng; đổi giả định dùng nguồn đã cache. | P4/8;P0/0.2 |
| GV-10 | Làm màn thống kê và xuất PDF | GV-08, GV-09 | Tổng ngày/tuần/tháng khớp; ghi chú lưu được; bản in không cắt tên/số. | P4/9 |

## AI — Bấm hình và AI

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| AI-01 | Nhập vùng bấm cũ và chấm câu bấm hình | CB-01, GV-03, HS-01 | Vùng đúng được nhập/đối chiếu; mọi chấm trong vùng mới có điểm; không lộ vùng khi làm. | P5/1;P0/0.4 |
| AI-02 | Làm màn trả lời và xem lại câu bấm hình | AI-01, HS-09, HS-10 | Tọa độ không lệch khi co ảnh; xóa chấm đúng; câu tùy chọn được bỏ qua. | P5/2 |
| AI-03 | Làm công cụ giáo viên vẽ vùng đúng | AI-01, GV-04 | Vẽ lại thay vùng; kéo ngược/ra biên đúng; thiếu vùng không cho lưu. | P5/3 |
| AI-04 | Tạo bảng lời giải và máy khách Gemini | GV-03, NT-07 | Giữ key trên server; prompt có ảnh; parse lỗi rõ; lời giải gắn đúng contentHash. | P5/4 |
| AI-05 | Làm hàng đợi AI, lease và worker ngắn | AI-04 | Một run cùng lúc; lưu tiến độ; retry/quota không mất kết quả; không sleep dài. | P5/5;P0/0.5 |
| AI-06 | Làm gợi ý ngắn và dialog chi tiết cho học sinh | AI-04, HS-09 | Được xem gợi ý/chi tiết khi luyện tập; đúng phiên bản; AI tắt thì API cũng chặn. | P5/6 |
| AI-07 | Làm màn điều khiển AI của giáo viên | AI-05, GV-08 | Bấm chạy/dừng/tiếp tục đúng; hiện hạn mức; đúng quyền kho chung/riêng. | P5/7 |
| AI-08 | Nhập lời giải AI cũ | CB-01, AI-04, NT-08 | Ghép đúng câu/nội dung; báo phần không khớp; nhập lại không trùng. | P5/7 |
| AI-09 | Nghiệm thu bấm hình và chất lượng AI | AI-02, AI-03, AI-06, AI-07, AI-08 | Thử dữ liệu thật; sửa câu không dùng lời giải cũ; dừng/quota/tiếp tục đúng. | P5/1;P5/2;P5/3;P5/4;P5/5;P5/6;P5/7 |

## THI — Chế độ thi

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| THI-01 | Tạo cấu hình, trạng thái và nhật ký thi | AI-04, GV-08 | Có migration thi; quy tắc ngưỡng, khóa, hủy và giờ máy chủ đúng. | P6/1 |
| THI-02 | Tạo RPC vi phạm và hủy bài nguyên tử | THI-01, HS-05 | Event gửi lại không đếm đôi; nộp/hủy cùng lúc chỉ một trạng thái cuối. | P6/2;P0/0.3 |
| THI-03 | Tạo API làm lại, mở khóa và lượt mới | THI-02 | Đúng redo/lock/close; mở khóa không hồi sinh bài hủy; lượt mới trống đáp án. | P6/2 |
| THI-04 | Làm guard trình duyệt và lớp phủ cảnh báo | THI-02, THI-03, HS-09 | Đếm ngược chỉ khi tab hiện; full-screen đúng cấu hình; queue vi phạm đúng lượt. | P6/3 |
| THI-05 | Che nội dung khi rời mép trên/mất focus | THI-04 | Lớp che hoạt động trên Chrome; overlay vẫn nhìn thấy; ghi rõ giới hạn Lens. | P6/4 |
| THI-06 | Làm cấu hình thi và tự tắt/khôi phục AI | THI-01, AI-07 | Bật thi tắt AI cả UI/API; tắt thi phục hồi đúng trạng thái cũ, không luôn bật. | P6/5;P0/0.2 |
| THI-07 | Hiện nhật ký, bài hủy và nút mở khóa | THI-02, THI-03, GV-08 | Bài hủy không có điểm/không tính đạt; giữ log; đúng quyền giáo viên. | P6/5 |
| THI-08 | Làm sức khỏe dữ liệu và log lỗi nộp bài | NT-08, GV-03, THI-07 | Ghi DB lỗi không báo đã nộp; nhánh bỏ qua có lý do; cảnh báo đề chưa sẵn sàng. | P6/6 |
| THI-09 | Nghiệm thu toàn bộ chế độ thi | THI-05, THI-06, THI-07, THI-08, AI-09 | Thử hai tab, nộp/hủy cùng lúc, tắt thi, mở khóa, AI và hạn 00:00. | P6/2;P6/3;P6/5;P6/6 |

## VH — Triển khai và nghiệm thu

| Mã | Task | Phụ thuộc | Kết quả cần kiểm tra | Nguồn |
|---|---|---|---|---|
| VH-01 | Triển khai môi trường chạy thử | CB-02, THI-09, GV-06, GV-10, DD-08 | Có pages.dev và Supabase đúng secrets, cookie, cache, cron; preview tách production. | P0/0.6 |
| VH-02 | Thiết lập sao lưu và thử phục hồi | VH-01 | Có bản sao DB/danh mục ảnh; thử khôi phục ở môi trường riêng thành công. | P0/0.6 |
| VH-03 | Đo tải 130 học sinh và hạn mức miễn phí | VH-01, HS-06, DD-08, AI-09, THI-09 | Đo cache lạnh/ấm, login/nộp đồng thời, p95, lỗi, request và băng thông. | P0/0.6 |
| VH-04 | Chạy thử 3 lớp và nghiệm thu phát hành | VH-02, VH-03 | Đối chiếu bài/điểm/danh sách; xử lý lỗi còn lại; có xác nhận của chủ dự án. | P0/0.6 |

## Nguồn kế hoạch

Ký hiệu Pn/Tm trong bảng được viết ngắn thành Pn/m; ví dụ P2/7 là Task 7 của Plan 2. P0/0.2 là Task 0.2 của Plan 0.

- [P0 — plan-0-cloudflare-supabase-client](2026-12-15-plan-0-cloudflare-supabase-client.md)
- [P1 — plan-1-nen-tang](2026-12-09-plan-1-nen-tang.md)
- [P2 — plan-2-lam-bai-tu-cham](2026-12-09-plan-2-lam-bai-tu-cham.md)
- [P3 — plan-3-diem-danh-thoi-khoa-bieu](2026-12-09-plan-3-diem-danh-thoi-khoa-bieu.md)
- [P4 — plan-4-giao-vien-lop-ket-qua-cau-hoi](2026-12-10-plan-4-giao-vien-lop-ket-qua-cau-hoi.md)
- [P5 — plan-5-cau-bam-hinh-va-ai](2026-12-10-plan-5-cau-bam-hinh-va-ai.md)
- [P6 — plan-6-che-do-thi-va-quy-tac-bo-sung](2026-12-15-plan-6-che-do-thi-va-quy-tac-bo-sung.md)

## Lưu ý khi thực hiện

- CB-01 xác minh các điểm dữ liệu nguồn còn mở: điểm gốc, thời gian, vùng bấm hình và lời giải cũ; không đoán để báo nhập thành công.
- Đề thiếu đáp án vẫn giữ dữ liệu nhưng chưa cho giao/start. Câu bắt buộc, PIN, AI và bài hủy theo tài liệu quyết định đã chốt.
- Chỉ client xử lý các thao tác phù hợp; quyền, điểm, ngày nộp và trạng thái bài vẫn do máy chủ quyết định.
- Bộ kiểm thử nêu trong bảng là yêu cầu tương lai, chưa phải kết quả đã chạy.

18/12/2026 — Tích hợp giáo viên: GV-05 phụ thuộc API lớp/lượt/chấm đã hoàn tất (GV-01, HS-02, HS-05); kho Forms hợp lệ cho phép giao bài trước trình soạn tay GV-03 và nhập lịch sử HS-07. GV-06 dùng GV-02/GV-05, không chờ trình soạn GV-04. GV-07 dùng nguồn lớp/bài nộp, không chờ màn điểm danh DD-06. Bằng chứng ở [checkpoint](reviews/TEACHER_SYNC_CHECKPOINT.md). Ảnh, nhập lịch sử và lịch bù vẫn chưa nghiệm thu; GV-09/10 giữ Đang làm. Thay đổi này chỉ tách phụ thuộc không cần thiết, giữ tiêu chí chức năng từng task.

Kiểm thử Chrome phần giao và làm bài đạt cho đề thường và đề có ảnh, gồm lưu ngoại tuyến, nộp lại sau mất phản hồi và xem lại đáp án. Smoke Supabase Storage online đã đạt tải ảnh, đọc bằng URL ký, so byte, giải mã trên Chrome và xóa ảnh thử. GV-04 còn chờ nghiệm thu toàn luồng ảnh trên bản online. [Kết quả kiểm thử](reviews/ASSIGNMENT_CHROME.md).


Cập nhật Cấu hình — 20/63 hoàn tất, 13 Đang làm. THI-06 đã có công tắc PIN/thi/AI cho trường và từng lớp, giữ lựa chọn khi áp dụng toàn trường và khôi phục AI sau thi. 303/303 kiểm thử, typecheck/build và Chrome cục bộ đạt. Còn chờ tích hợp luồng AI, giám sát thi và triển khai online. [Kiểm chứng](reviews/SETTINGS_CHECKPOINT.md).

Đã đồng bộ production ngày 22/12/2026, gồm 9 migration, API Supabase và Pages có Functions proxy. Chrome online đạt cấu hình theo trường/lớp và tạo đề ảnh, giao bài, ngoại tuyến, nộp, xem lại. Đã cập nhật workbook với bằng chứng thật. THI-06 vẫn Đang làm do phần giải thích AI và giám sát thi còn phụ thuộc. [Hồ sơ triển khai](reviews/ONLINE_TEACHER_ROLLOUT.md).

Bổ sung NT-03 ngày 22/12/2026 — đã online phiên đăng nhập độc lập cho tab giáo viên/học sinh cùng trình duyệt. Chrome production đạt đăng nhập, tải lại và đăng xuất từng vai trò. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Sửa lỗi gợi ý tài khoản ở màn học sinh ngày 22/12/2026 — ô tìm lớp/tên được tách khỏi form PIN để tránh nhận nhầm trường đăng nhập. Đã lên online, 14 kiểm thử và Chrome production đạt. Popup trên hồ sơ Chrome có lưu mật khẩu còn chờ xác nhận trực tiếp sau khi người dùng dừng điều khiển bằng Esc. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Sửa bổ sung NT-03 — d04ff68 đã online, xử lý yêu cầu me/logout từ tab giữ giao diện cũ. Chrome production đạt đúng tình huống học sinh mở trước, giáo viên đăng nhập sau rồi reload học sinh. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Sửa hiển thị PIN — đã online, Chrome production đạt bật/tắt từ giáo viên, cập nhật khi quay lại tab học sinh và đăng nhập không PIN. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Cập nhật Số máy — đã online tại màn Đăng nhập, tùy chọn và mặc định 0. Chrome production đã đối chiếu submissions cho máy 12 qua reload/ngoại tuyến và bỏ trống thành máy 0. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Chỉnh bố cục nhiệm vụ học sinh — đã online nút tải lại đúng khung khi chưa có nhiệm vụ, nút báo hoàn thành vừa nội dung và ghi chú cách 10px. Chrome desktop/mobile đạt cả ba trạng thái với API mô phỏng. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Màn làm bài — đã online nhãn Tự động lưu, tick trong vòng tròn xanh, thanh cuộn Outline mảnh, dropdown giữ mở khi chuột phải và màn tải theo mã cũ. 17 kiểm thử và Chrome production assets/API mô phỏng đạt desktop/mobile. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

Toàn màn hình học sinh — đã online vị trí cố định góc dưới bên phải trên desktop và ẩn trên mobile. Chrome kiểm tra đủ 6 màn ở hai kích thước đạt. [Bằng chứng](reviews/ONLINE_TEACHER_ROLLOUT.md).

24/12/2026 — LS-01..03 (xóa lịch sử theo bộ đề) hoàn tất online; 423/423 tests và Chrome thật đạt. [Theo dõi](tracking/HISTORY_PURGE_TRACKER.md) · [Bằng chứng](reviews/QUESTION_BANK_HISTORY_PURGE_20261224.md).

24/12/2026 — Theo yêu cầu mới của chủ dự án, sau LS-01..03 trợ lý chính chỉ review code. Các agent khác triển khai và agent D tích hợp/release. [Kế hoạch/prompt phân công](handoffs/2026-12-24-agent-plan.md) · [Bảng giao nhận](tracking/AGENT_WORK_TRACKER.md). Chưa tự giao các task mới hoặc đổi các mục pending.
