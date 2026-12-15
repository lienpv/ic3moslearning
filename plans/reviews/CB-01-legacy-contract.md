# CB-01 — Hợp đồng nguồn Apps Script đã đối chiếu

Ngày: 15/12/2026. Nguồn: 12 tệp chủ dự án cung cấp trong `legacy/apps-script/student/` và `teacher/`. [Danh mục, SHA-256 và kiểm tra cú pháp](CB-01-source-inventory.json).

Tài liệu này sửa các giả định về **nguồn cũ** trong kế hoạch. Đây là kết quả đọc mã, chưa phải kết quả xuất hoặc nhập dữ liệu thật. Định dạng bên dưới được xác nhận từ hàm đọc/ghi; số lượng bản ghi, chất lượng ảnh và dữ liệu bất thường chỉ kiểm chứng khi NT-06 xuất dữ liệu.

## 1. Nguồn và cách xuất

- Hai dự án có `Fb.gs` và `Quiz.gs` giống hệt nhau theo SHA-256. Không chép toàn bộ Code.gs học sinh sang giáo viên vì có nhiều tên hàm trùng.
- `quizRaw`, `keyOf`, `formsApi`, `saveReview` và toàn bộ bộ tạo lời giải AI nằm ở **student/Code.gs**. Dự án teacher không có `quizRaw` hoặc `keyOf`; có `quizBuild` dùng chung và `apiGet` đọc Forms API.
- Bộ xuất NT-06 vẫn đặt ở dự án giáo viên nhưng phải tự cung cấp các hàm `export*` để lấy nội dung/đáp án/điểm/required từ Form và Forms API; có thể gọi `quizBuild` để lấy chữ/ảnh. Không dựa vào hai hàm không tồn tại ở giáo viên.
- Tệp manifest chủ dự án gửi tên **appscript.json** ở cả hai thư mục. Nội dung JSON đọc được, timezone là `Asia/Ho_Chi_Minh`; tên chuẩn khi triển khai Apps Script là `appsscript.json`. Giữ nguyên bản nguồn nhận được; chuẩn hóa tên trong bộ triển khai sau nếu cần.
- Index của cả hai dự án tự tải jQuery/Bootstrap từ CDN. Những template cục bộ được Code.gs gọi là Index và AiPrep (student); đều đã nhận. Không có tham chiếu bắt buộc tới tệp Probe trong đường khởi động đã đọc.

Bằng chứng: [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 5, 102, 306, 348; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 478; [Quiz.gs](../../legacy/apps-script/teacher/Quiz.gs) dòng 14.

## 2. Lớp, học sinh, ghi chú

| Nguồn | Dạng ghi thực tế | Cách giữ khi xuất/nhập |
|---|---|---|
| `meta/classes` | `{list: string[]}` | Giữ thứ tự và tên nguồn; không chỉ suy lớp từ các bài nộp |
| `cls/{lop}` | `lop,khoi,students:string[],days:string[],ghichu?,khoa?,per?` | Xuất đầy đủ; `ghichu` là ghi chú lớp, không phải trường note sẵn có |
| `cls.per[]` | `{n,s,p:[{f,o}],g?}` | `n` là họ tên, `s` là a/i/w, `g` là ghi chú học sinh; p là các giai đoạn học |

Tên lớp hợp lệ trong mã hiện tại là `/^[345]\.[A-Za-z0-9-]{1,12}$/`, có cả lớp ghép như `4.G1`. Không dùng biểu thức chỉ chấp nhận lớp số của bản tháng 10. `khoa` thiếu tương đương true. `f/o` rỗng nghĩa mở đầu/kết thúc chưa xác định; ngày nghỉ `o` không thuộc giai đoạn học.

Hệ thống cũ nhận diện học sinh theo lớp + tên chuẩn hóa, không có ID học sinh ổn định. `normName` cũ viết hoa đầu từ; `fbHash` lấy 12 ký tự đầu MD5 **đúng chuỗi tên nguồn**, không tính lại sau chuẩn hóa mới để tìm tài liệu. Thêm học sinh trùng tên bị bỏ qua; đổi tên không đổi lịch sử bài làm. Phải giữ `students` theo thứ tự xuất ban đầu, `per` và ID tài liệu; tiếp tục quy tắc A/B/C và giữ riêng bài không khớp/khớp nhiều em đã chốt. Ghi chú chỉ dùng ở giao diện giáo viên.

Bằng chứng: [Fb.gs](../../legacy/apps-script/student/Fb.gs) dòng 6, 16, 93; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 633–748; [Att.gs](../../legacy/apps-script/teacher/Att.gs) dòng 17–25.

## 3. Đề, câu, đáp án và điểm

- `meta/topics.list[] = {id,khoi,cd,t,fid,type}`. `type` 0/1 phân biệt đề gốc/giáo viên tạo trong hệ thống cũ; giữ trường này làm nguồn, áp chính sách đề nhập dùng chung đã chốt khi nhập.
- `quizRaw` trả `{title,items}`. Câu có `id` dạng chuỗi thập phân của Form item ID, `q`, `t`, `o`/`oi` hoặc `r`/`c`, `img?`. LIST thành mc; CHECKBOX thành cb; GRID thành grid. Câu thông tin họ tên/lớp/nhiệm vụ/số máy/email bị loại khỏi đề.
- Cache câu hỏi **không có** required, điểm hoặc đáp án. Xuất phải lấy cờ bắt buộc và điểm từ Form/Forms API, không đặt true cho mọi câu khi nguồn còn đọc được. Mặc định true chỉ dành cho tệp xuất cũ thật sự thiếu trường và phải cảnh báo.
- `keyOf` trả map theo ID câu: mc là nội dung đáp án đúng (string), cb là string[], grid là `{rows:[{q,t,p,c}]}`. `q` là Forms API questionId của dòng, `t` là tiêu đề dòng, `p` là điểm dòng, `c` là nội dung cột đúng hoặc chuỗi rỗng khi thiếu. Không coi c rỗng là đáp án đúng hợp lệ.
- Forms API itemId là chuỗi hex; mã cũ đổi bằng `String(parseInt(itemId,16))` để ghép item ID thập phân. Không nhầm itemId của nhóm grid với questionId từng dòng. Ghép theo ID và kiểm tra số/thứ tự dòng; tiêu đề không phải khóa duy nhất.
- Điểm câu thường lấy getPoints/grading.pointValue; điểm grid bằng tổng điểm các dòng. `topics.raw_total` là tổng trọng số của đề **tại lần xuất**, gồm hot; không phải bằng chứng về thang điểm của mọi bài lịch sử. Câu thiếu đáp án/ảnh/vùng vẫn xuất và liệt kê lỗi, không lọc bỏ để làm đề trông hợp lệ.

Bằng chứng: [Quiz.gs](../../legacy/apps-script/student/Quiz.gs) dòng 21–41, 66–82; [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 348–371; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 481–558.

## 4. Ảnh và vùng bấm

Ảnh câu/đáp án là data URI. `qz/{topicId}` chứa `{fid,ver,title,items,n}`; `fid` chỉ là sáu ký tự cuối Form ID. `img` và `oi` trong cache có thể là `@n`; dữ liệu ở `qimg/{topicId}_{n}.d`. `quizSave` thay ảnh có chuỗi dài hơn 900000 bằng null. Không coi cache là bản sao đầy đủ của Form: xuất ưu tiên đọc Form/ảnh gốc, báo thiếu khi không đọc được; nhập ảnh theo hash vào Storage theo Plan 0.

`hot/{topicId} = {regions:[{q,id,opt,x,y,w,h}]}`. Tọa độ là **phần trăm** theo ảnh, không phải pixel. `hotFor` ưu tiên id, chỉ dùng tiêu đề q khi vùng thiếu id. Mã cũ dùng **vùng đầu tiên** nếu nhiều vùng khớp; cần báo vùng trùng/ghép tiêu đề không duy nhất thay vì âm thầm hợp nhất. `opt` là nội dung đáp án Form dùng để ghi bài đúng, cần giữ để đối chiếu điểm và nguồn.

Chấm cũ: có ít nhất một chấm, mọi tâm trong hình chữ nhật, tính cả biên. Giao diện lưu tọa độ làm tròn hai chữ số. Bộ mới vẫn giữ quy tắc này, bổ sung kiểm tra số hữu hạn/giới hạn số chấm như Plan 5. Không gửi vùng đúng trong cache đề học sinh.

NT-06 xuất `hotspots.json` dạng `[{topicId,regions:[...]}]`, bảo toàn id/q/opt và các số gốc. Bộ nhập phải báo trường hợp không ghép được câu, nhiều vùng hoặc tọa độ sai; đề đó chưa sẵn sàng giao/start.

Bằng chứng: [Quiz.gs](../../legacy/apps-script/student/Quiz.gs) dòng 88–101; [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 81–95, 273–280; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 263–318; [student/Index.html](../../legacy/apps-script/student/Index.html) dòng 1613–1619.

## 5. Bài nộp, xem lại, nhiệm vụ và thời gian

| Nguồn | Trường thực tế |
|---|---|
| `sub/{topicId}_{epochMs}` | `ts,name,lop,day,khoi,cd,t,id,got,thr,kq,may,no` |
| `sd/{day}_{lop}_{nameHash}` | `day,lop,name,rows:[{k,ms,cd,t,id,got,kq,no}]` |
| `rv/{day}_{lop}_{nameHash}` | `day,lop,name,rows:[{ms,id,q:[{n,p?,s?,a?}]}]` |
| `asg/{day}_{lop}` | `day,lop,ids,tasks:[{no,at,items:[{id,times,thr}]}]` |
| `rep/{day}_{lop}` | `day,lop` và các trường `n{no}_{nameHash}:{name,no,may,ms,h}` |
| `agg/{day}_{lop}` | Bộ đếm phụ `e:{submissionKey:{n,k,t}}`; dùng đối chiếu, không tạo thêm bài nộp từ số đếm |

`ts` được ghi Firestore timestamp, `fbQuery` giải mã ra epoch **milliseconds**. ms/at/t/lockUntil cũng là milliseconds; không nhân thêm 1000. Xuất `ts` thành ISO UTC có Z, giữ day nguồn và kiểm tra ngày Việt Nam từ timestamp; có lệch thì báo để đối chiếu, không sửa âm thầm. Giờ hiển thị HH:mm không đủ làm thời điểm nộp. `got`/`thr` có thể null; 0 là điểm có thật, không dùng kiểm tra truthy.

Ngày 15/12/2026, chủ dự án trả lời **không nhớ chắc** đã đổi thang điểm hay chưa. Mã giáo viên có scaleApply cho phép đổi điểm nhưng không lưu lịch sử tổng điểm. `sub`/`sd` không chứa total; rv chỉ có p/s ở một số dạng, grid có thể thiếu. Vì vậy giữ điểm got/thr/kq gốc và nguồn để đối chiếu; không gán total hiện tại cho bài cũ hoặc tính lại đạt/chưa đạt. Không tạo snapshot đề lịch sử từ đề hiện tại. Quyết định đã có: bài cũ dùng để đối chiếu sau, không cộng vào nhiệm vụ mới.

NT-06 phải xuất thêm rv, sd và khóa tài liệu gốc để đối chiếu; không gộp bài bằng cửa sổ ±5/8 giây như UI cũ. Khóa sub chỉ gồm đề + millisecond, có khả năng trùng giữa học sinh; phải kiểm tra lệch sub/sd/Sheet thay vì khẳng định dữ liệu nguồn không mất. Thiếu sub mà có Sheet phải báo; không phục hồi khi không đủ danh tính/thời điểm/điểm đáng tin cậy. Phần lưu trữ điểm gốc và nguồn của bài cũ cần CB-04 cụ thể hóa trước NT-08.

Bằng chứng: [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 163–222, 289–299, 314–341, 589–629, 757–798; [Fb.gs](../../legacy/apps-script/student/Fb.gs) dòng 69–94; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 163–195, 530–558.

## 6. AI

`meta/ai = {on}`. `ai/{topicId}_{itemId} = {ver,s,d,a,at}`; s là gợi ý, d là chi tiết, a là đáp án, at là milliseconds. Khóa không có trường qid riêng: xuất bằng cách ghép **topic ID + item ID đã biết**, không split tùy tiện theo dấu gạch dưới.

Phiên bản mong đợi: `String(meta/ver.quiz || 0) + '.' + String(meta/ver['q_'+topicId] || 0) + 'b'`. aiAsk chỉ đọc khi ver khớp và d không rỗng; aiEligible bỏ các câu có vùng hot. Tệp `ai.json` cần giữ `{sourceKey,topicId,qid,ver,expectedVer,s,d,a,at}` và bản meta/ver tương ứng. Đối chiếu version ổn định trong suốt lần xuất; nếu đổi giữa chừng phải xuất lại phần bị ảnh hưởng. Không đưa AI_SECRET/GEMINI_KEY/FB_KEY vào tệp xuất.

Nhập chỉ kích hoạt lời giải ghép đúng câu đang có, đúng phiên bản nguồn, đúng dạng được nguồn hỗ trợ và có d. Lời giải stale/không ghép được giữ trong báo cáo nguồn với lý do; không tự gắn contentHash mới để hợp thức hóa lời giải cũ. summary/answer rỗng có thể có do parser cũ, không tự bịa nội dung. Chưa biết số lượng lời giải hợp lệ vì chưa đọc bản ghi thật.

Mã cũ bật/tắt AI và thi độc lập: aiAsk chỉ kiểm tra aiOn, examSet chỉ ghi meta/exam. Bản mới phải thực hiện quy tắc đã chốt: thi bật → API từ chối AI ngay; thi tắt → khôi phục lựa chọn AI trước đó. Không sao chép hành vi cũ sang bản mới.

Bằng chứng: [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 410–429, 474, 519–568; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 652–653, 1046–1050.

## 7. Điểm danh, thời khóa biểu và phần nguồn bổ sung

- `att/{lop}_{day}_{n}` có day/lop/n/tiet/so/bu/vang/bo/t/src. so là 1 hoặc 2, tiet theo S1..S5/C1..C3 hoặc rỗng; bu là ngày được bù, bo là **chưa có dữ liệu**, không phải có mặt. Ánh xạ Plan 3 đúng về ý nghĩa.
- `meta/tkb.list[] = {from,name,cells:{'1'..'5':string[8]}}`; `meta/tgr.t` là 8 chuỗi giờ. Thứ tự S1..S5,C1..C3. Nếu chưa có tài liệu thì mã cũ dùng TKB_DEF/TGR_DEF trong code; bộ xuất phải ghi rõ nguồn fallback, không xuất rỗng rồi tuyên bố tương đương màn hình cũ.
- Có thêm `meta/lhb.list[] = {id,name,ok,days:{date:{c:string[8],b:number[8]}}}`: đợt học bù đã duyệt thay toàn bộ lịch ngày tương ứng, đợt đứng sau thắng. Đây khác `att.bu` là ngày học được bù của một buổi đã điểm danh.
- Có thêm `stat/slhs_note_{lop}_{month} = {lop,month,v}`: ghi chú báo cáo sĩ số tháng.
- Quyết định chủ dự án ngày 15/12/2026: **lịch học bù meta/lhb Pending** cho đến khi hệ thống ổn định và chủ dự án cập nhật rule (PEND-01). Xuất nguyên trạng để giữ nguồn đối chiếu; chưa nhập thành lịch có hiệu lực hoặc xây dựng UI/tính toán ghi đè thời khóa biểu. Rule mới cần được duyệt trước khi chia task triển khai; mục này không chặn CB-01. Dữ liệu buổi điểm danh đã có `att.bu` vẫn được bảo toàn theo hợp đồng Plan 3.
- Ghi chú tháng stat/slhs_note được bổ sung vào hợp đồng nhập headcount_notes ở Plan 4.

Bằng chứng: [Att.gs](../../legacy/apps-script/teacher/Att.gs) dòng 1–25, 119–177; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 798–861, 896–933, 1006–1013.

## 8. Thi, bài hủy và giới hạn lịch sử

`meta/exam = {on,max,act,lockMin,fs}`. `vio/{day}_{lop}_{nameHash}_{sanitizedTopicId}` có day/lop/name/id/n/st/lockUntil/log; log là `[{k,ms}]`. Loại UI đang gửi: chuot_phai, roi_trang, toan_man_hinh, phim_tat; mã máy chủ còn chấp nhận khac hoặc chuỗi khác, phải giữ lại bản gốc và báo loại không ánh xạ được.

Log bị giới hạn **50 sự kiện cuối**, số n reset về 0 khi làm lại/mở khóa nhưng log giữ nguyên. Không suy n = log.length; không tạo ID lượt hoặc eventId lịch sử giả; dedupe lần nhập lại bằng khóa tài liệu + vị trí sự kiện và nội dung nguồn. Loại không hợp lệ với enum mới giữ trong báo cáo nguồn.

`kq = 'Bị hủy'` trong sub/sd phải thành cancelled, điểm/passed null. Bản cũ ghi vio rồi ghi bài hủy ở lần commit riêng, không có attemptId hoặc snapshot. Không có bằng chứng liên kết duy nhất log với mỗi lần làm; không tự ghép theo “gần thời gian nhất”. Trang health chỉ áp kiểm tra chặt bài mới có log đầy đủ, không báo dữ liệu nguồn thiếu log như lỗi giao dịch mới.

Bằng chứng: [student/Code.gs](../../legacy/apps-script/student/Code.gs) dòng 419–469, 790–798; [teacher/Code.gs](../../legacy/apps-script/teacher/Code.gs) dòng 1046–1056; [student/Index.html](../../legacy/apps-script/student/Index.html) dòng 1443, 1497–1510.

## Kiểm tra khi NT-06 xuất thật

1. Ghi manifest exportRunId/schemaVersion/exportedAt/timezone, fingerprint mã nguồn, meta/ver, số tài liệu/câu/ảnh mỗi nhóm; lưu cả sourceKey, warnings và lỗi đọc. Chạy tiếp không trộn hai phiên bản đề.
2. Mẫu ẩn danh gồm lớp ghép + ghi chú, mc/cb/grid/hot, ảnh câu/đáp án, bài 0 điểm và null, bài hủy, giai đoạn nghỉ/học lại, AI khớp/lệch phiên bản. Fixture phát triển thuộc CB-03.
3. Đối chiếu số lượng sub/sd/rv/Sheet, đề thiếu đáp án/required/ảnh/vùng; không đánh hoàn tất NT-06/NT-08 chỉ vì chương trình xuất/nhập không lỗi.
4. Tổng điểm lịch sử không xác định và log đã bị cắt là giới hạn nguồn, cần lưu rõ; không thể khắc phục bằng đọc mã. Lịch học bù được tách Pending theo PEND-01, chờ rule mới sau khi hệ thống ổn định.
