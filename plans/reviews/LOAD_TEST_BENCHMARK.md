# Kết quả đo tải 130 học sinh đồng thời (VH-03)

Ngày đo: 28/12/2026.
Môi trường: PostgreSQL 16 cô lập tại `127.0.0.1:65425` (`npm run loadtest:130`, [loadTest130.ts](../../tools/scripts/loadTest130.ts)). Không đo trực tiếp trên production để bảo vệ dữ liệu trường.

## Kịch bản và số liệu
- Quy mô: **130 học sinh tổng hợp** chia đều **3 lớp**, cùng mở đề, lưu nháp (gộp 1 lần PUT đại diện cho ~30 thao tác cục bộ debounced) và nộp bài đồng thời.
- Toàn vẹn dữ liệu sau đợt tải:
  - `submissionsRecorded`: **130/130** (0 mất bài, 0 trùng bài).
  - `topicVersionsCreated`: **1** (toàn bộ 130 lượt dùng chung 1 snapshot phiên bản đề).

| Thao tác (130 đồng thời) | p50 (ms) | p95 (ms) | Max (ms) |
|---|---:|---:|---:|
| `student_quiz_source` + `student_start` | 933.01 | 1080.37 | 1324.05 |
| `student_draft` (nháp gộp) | 104.55 | 168.65 | 171.72 |
| `student_submit` (nộp bài nguyên tử) | 156.68 | 231.94 | 238.44 |

## Ước tính hạn mức gói miễn phí (1 buổi học 130 học sinh)
- Số lượt Edge API: ~130 start + ~390 draft PUT (trung bình 3 lần gộp/em) + ~130 submit + ~260 runtime poll ≈ **~910–1.500 invocations / tiết** (nằm rất gọn trong hạn mức miễn phí hàng tháng của Cloudflare Pages Functions và Supabase Edge Functions cho 1 trường).
- Lưu ý: cần đo bổ sung độ trễ thực tế (gồm PBKDF2 đăng nhập + tải ảnh Storage) trên mạng phòng máy của trường trong buổi chạy thử 1 lớp đầu tiên (`VH-04`).
