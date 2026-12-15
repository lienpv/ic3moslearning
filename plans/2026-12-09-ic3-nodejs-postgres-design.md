# IC3 Learning trên Node.js + PostgreSQL — Thiết kế

Ngày: 2026-12-09. Nguồn: các quyết định của chủ dự án trong phiên lập kế hoạch; chức năng hiện có mô tả ở docs/01–09 của Project IC3 Learning.

## Mục tiêu

Bảng phân công, phụ thuộc và tiêu chí nghiệm thu: [Bảng theo dõi triển khai](TASK_TRACKER.md).
Chuyển hệ thống ôn luyện IC3 (Apps Script + Firebase + Google Forms) sang Node.js + PostgreSQL để **nhiều trường, nhiều giáo viên dùng chung**. Bản đầu phải giữ đủ mọi chức năng hiện có.

## Quyết định
| # | Chủ đề | Quyết định |
|---|---|---|
| 1 | Mô hình đơn vị | Trường → nhiều giáo viên → mỗi giáo viên quản lý lớp mình dạy |
| 2 | Kho câu hỏi | Chuyển từ Forms về PostgreSQL; kho chung cho mọi trường, chỉ dùng/sao chép, **không sửa/xóa**; giáo viên tự tạo và quản lý câu hỏi riêng |
| 3 | Chấm điểm | Hệ thống tự chấm theo đáp án trong CSDL; mỗi câu có trọng số riêng, quy về **tổng 1000** điểm/bài |
| 4 | Điểm từng phần | Câu dạng bảng chấm từng phần; câu chọn nhiều đáp án và câu bấm vào hình: đúng hết mới có điểm |
| 5 | Dữ liệu cũ | Chuyển toàn bộ (kho câu hỏi, lớp, học sinh, điểm danh, kết quả) bằng một lần nhập; có sẵn 1 giáo viên `phamvilien` (mật khẩu tạm) |
| 6 | Đăng nhập học sinh | Chọn lớp → chọn tên → nhập PIN ngắn do giáo viên cấp |
| 7 | Phạm vi bản đầu | Đủ mọi chức năng hiện có |
| 8 | Triển khai | Cloudflare Pages + Supabase; giai đoạn đầu một trường, khoảng 130 học sinh đồng thời; địa chỉ *.pages.dev; phát triển local bằng Supabase CLI |
| 9 | Hình ảnh | Supabase Storage; CSDL giữ object key theo hash; browser cache ảnh đã tải, ảnh riêng chỉ được cấp sau kiểm tra quyền |
| 10 | AI lời giải | Tạo sẵn, lưu PostgreSQL, Gemini API miễn phí, hàng đợi nền, **giáo viên tự bấm chạy**, hết lượt thì hôm sau chạy tiếp |
| 11 | Ổn định giờ học | Bài làm dở lưu nháp; mất mạng thì tự nộp lại khi có mạng |
| 12 | Công nghệ | Vite + React + TypeScript + Tailwind + shadcn/ui; API TypeScript/Hono trên Supabase Edge Functions, PostgreSQL RPC, Supabase Storage; Cloudflare Pages làm giao diện và proxy cùng origin |
| 13 | Câu bắt buộc | Câu mới mặc định bắt buộc, giáo viên được bỏ chọn; học sinh phải trả lời đủ câu bắt buộc (câu bảng đủ từng dòng). Bỏ câu không bắt buộc nhận 0, vẫn tính điểm tối đa câu vào tổng |
| 14 | Đáp án khi soạn | Giáo viên phải khai báo đủ đáp án đúng trước khi lưu, gồm từng dòng câu bảng, kể cả câu không bắt buộc |
| 15 | Phiên bản đề | Mỗi lượt làm giữ nguyên đề, đáp án, điểm và cờ bắt buộc lúc bắt đầu; chấm và xem lại theo phiên bản đó |
| 16 | AI khi luyện tập | Hiện gợi ý ngắn; nút “Xem chi tiết” mở dialog giải thích kèm đáp án ngay khi đang làm bài |
| 17 | Thi và AI | Bật thi tự tắt AI; tắt thi khôi phục trạng thái AI trước lúc thi, không luôn bật AI |
| 18 | Ngày nhiệm vụ | Chỉ nhận bài mới trước 00:00 ngày kế tiếp theo giờ máy chủ, múi giờ Asia/Ho_Chi_Minh; đúng hạn chót hoặc muộn dù 1 giây đều từ chối. Không chuyển bài sang nhiệm vụ hôm sau. Gửi lại bài đã lưu đúng hạn chỉ đọc kết quả cũ, không tạo bài mới |
| 19 | Bài thi đã bị hủy | Tắt thi không khôi phục bài đã hủy; học sinh bắt đầu lượt mới, đáp án trống; giữ lịch sử hủy và nhật ký, lượt chưa bị hủy vẫn làm tiếp |
| 20 | Đề cũ thiếu đáp án | Vẫn nhập để bảo toàn dữ liệu, báo câu/dòng thiếu; khóa giao bài/tạo lượt mới tới khi hoàn thiện đáp án; không tự bỏ câu thiếu để hợp thức hóa đề |
| 21 | Ưu tiên client | Cache/tải sẵn nội dung được cấp, chọn đáp án, xáo đề, nháp cục bộ, lọc/sắp xếp/thống kê/in và hàng đợi ở client; máy chủ xác thực, giữ đáp án đúng, kiểm tra quyền, chấm và ghi kết quả cuối cùng |

Các quyết định về nhập học sinh, PIN và các điểm còn mở: [Quyết định và rà soát](2026-12-15-quyet-dinh-va-ra-soat.md).

## Thứ tự kế hoạch

Đọc [Plan 0 — Nền tảng Cloudflare/Supabase và phân chia client/server](2026-12-15-plan-0-cloudflare-supabase-client.md) trước mọi kế hoạch. Plan 0 thay chỉ dẫn hạ tầng cũ; các quy tắc nghiệp vụ đã chốt giữ nguyên.
1. **Nền tảng**: dự án, CSDL, đăng nhập giáo viên/học sinh, nhập dữ liệu cũ (lớp, học sinh, kho câu hỏi, bài nộp).
2. **Làm bài và tự chấm**: màn hình học sinh, nháp, nộp lại khi có mạng, xem lại, nhiệm vụ bài học.
3. **Điểm danh và thời khóa biểu** (nhập `att`, `cls.per`, `meta/tkb`, `meta/tgr`, `asg`, `rep`).
4. **Giáo viên: lớp, kết quả, câu hỏi riêng** (quản lý lớp/học sinh/ghi chú/PIN, theo dõi kết quả, dashboard, chủ đề, giao bài).
5. **Câu bấm vào hình và AI lời giải** (nhập `hot`, vẽ vùng, hàng đợi Gemini).
6. **Chế độ thi và quy tắc bổ sung**: vi phạm, hủy/khóa bài, liên kết công tắc AI, ghi bài thành công trước khi báo điểm, nhật ký và sức khỏe dữ liệu.

Thứ tự do chủ dự án chọn: Điểm danh và thời khóa biểu làm trước phần Giáo viên: lớp, kết quả.

## Mô hình dữ liệu cốt lõi (kế hoạch 1)
`schools`, `users` (giáo viên), `classes`, `students`, `topics`, `questions`, `submissions`. Các kế hoạch sau thêm bảng riêng cho phần của mình.

## Ngoài phạm vi
Bảo mật nâng cao (giai đoạn thử nghiệm, hoãn), sửa dữ liệu cũ (không viết hàm vá dữ liệu).
