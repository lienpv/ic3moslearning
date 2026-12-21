# UI học sinh — checkpoint tích hợp ba gói

Nguồn base b22e68e, draft8dcd3c6, nhánh codex/student-ui-20261218. Người dùng xác nhận các gói A/B/C hoàn tất và yêu cầu review, sửa lỗi còn lại, đồng bộ server. Mã vẫn chưa commit chung khi nhận bàn giao; không có log full run mới trong worktree. Review theo diff thực và chạy kiểm tra mới, không dựa vào nhãn hoàn tất.

Quyết định của người dùng: bám mẫu https://lienpv.github.io/ic3learning/index.html và mã cũ, không thêm text/tính năng tùy ý; PIN giữ theo hệ thống mới; số máy KHÔNG BẮT BUỘC tại màn chọn bài. Đã xem mẫu lớp4.2 và đóng sau khi người dùng tắt thi tạm thời; không chọn đáp án/nộp bài thật, không mở lại khi thời hạn đã qua.

Các phần tích hợp: shell/login/search/tải lại danh sách; selector hai cột và tiến độ; menu lịch sử theo nguồn today và bản lưu đúng lượt; Grid dạng chọn, kết quả theo nhãn cũ; nút fullscreen thật. Backend00350 chỉ thêmclassName/grade của lớp được xác thực, giữ body/các quyền vàserverday/count của00340. Cache cũ thiếu trường mới vẫn được hỗ trợ. X-Study-Owner và serviceworker lifecycle không thay đổi.

B-R1 staleGET: StudyClient generation guard + regression đảo thứ tự. B-R2 reportday: ACK chỉ đánh dấu task cùng ngày đã gửi và vô hiệu read cũ; regression qua ngày. B-R3 request generation/error/initialloading ở StudyArea; B-R4 báo lỗi report ngay trong dialog, tách lỗi tải. Các regression mới được đọc; fullsuite mới trên DB thử65425:204/204 trong57tệp. Typecheck/build/Chrome đang chạy tại checkpoint này, review cuối và rollout chưa thực hiện.

Giới hạn giữ mở: ảnhNT07/34Forms/AI/thi/lịch bù không triển khai trong gói này; không tuyên bố tải130em. Xem lại ở lịch sử chỉ có bản snapshot đã lưu đúng lượt trên máy, chưa là review đúng/sai đáp án từng câu/cross-device hoàn chỉnh. HS07/08/GV09/10 chưa được đóng toàn bộ acceptance. Số bài cũ giữ ngưỡng của lượt đã chốt; không tự diễn giải lại lịch sử.

Production dự kiến: chỉmigration00350+Pages từ commit sạch nếu API không đổi; guard versioncloud trước, kiểm tra HTTPS/hash/worker/health/quyền sau. Không seed hoặc sửa lớp/bộ đề/PIN/dữ liệu thật. MainD:dirty của công việc khác giữ nguyên.

## Review cuối và lượt sửa chốt

Review độc lập rangeb22e68e..c7b5857:0Critical,2Important,1Minor. Chấp nhận2Important; nâng lỗi tiến độ khác ngày từMinor thànhImportant vì quyết định của người dùng không mang nhiệm vụ sang ngày khác. Một lượt sửa chung, không review vòng lặp:

- Mobile OUTLINE: cascade positionstatic đã lấn fixed. Chrome bổ sung kiểm tra bounding box thất bại trước sửa; đã trả panel về fixed theo mobile breakpoint, chiều cao theo top/bottom và giới hạn viewport.
- Thanh runner dùng threshold của attempt đã chốt, không lấy ngưỡng nhiệm vụ vừa bị giáo viên sửa; TaskSummary vẫn dùng rule nhiệm vụ hiện tại.
- Tiến độ chỉ gắn vào lượt khi cùng ngày+taskNo+topic. Kết quả/lượt cũ không hiển thị số lần của ngày mới chỉ vì số nhiệm vụ được dùng lại.

Hai regression QuizPage RED2→GREEN5; Chrome RED đúng lỗi panelngoàiviewport→GREEN. Fullsuite cuối206/206 trong57tệp; typecheck/build:pages qua. Chrome qua Pagesproxy/Hono/PostgreSQL65425: Gridselect, required/optional, score700ởngưỡng700, ACK/lostresponsechỉ1submission, report, teacher dashboard/stats/PDF60097bytes/delete409; fullOffline/workerwaiting/cookieOwner/410/freshblank/frozenviewer qua,0pageerror/overflow. Không testnộp/dùngPIN người học thật. Metadata00350 đãtestđúng lớp của hai học sinh và RPCACL.

Rulings: machineoptionalởselector theo user; nguồnclass metadata từauth đủ để hiển thị, không thêm APIrequest chogõtìm. Giữ ngưỡng lượt cũ; nếu user muốn chấm lại lịch sử cần quyết định riêng, chưa tự thay đổi. Các phạm vi34Forms/ảnh/AI/thi/lịchbù/nhập lịch sử/reviewđúngsaiđa thiết bị tiếp tục hoãn;130emđồngthời chưa kiểmchứng. Không có minor kỹ thuật mới bị bỏ lại trong review này; selectorNV21+ của teacher là minor cũ đã ghi ở teachercheckpoint, không nằm trong đợt UI.

Guard production trước rollout: Pages74d7f504/code7305fbd,APIv9,schema00340,count17lớp/539họcsinh/36topic/18câu/0submission; quyềnstudent_today service-only. Dryrun chỉ00350. Rollout/HTTPS sẽ ghi tiếp sau khi thực hiện, không nhận đã deploy tại mốc này.

## Rollout đã xác minh

Code `7ef2929` đã push nhánh `codex/student-ui-20261218`. Production: Pages `9212c7ca` (nhánh label `feat/first-playable`), schema00350, API vẫnv9 vì không đổi mã Edge. Chỉ áp1migration metadata đã dryrun, khôngreset/seed hoặc đổi lớp/PIN/bộđề.

HTTPS https://ic3moslearning.pages.dev:3shells200,26JS/CSS hashkhớpbuild; workerhashkhớp vàCacheControlno-cache; healthok/dbtrue. Unauthstudenttoday/topics vàteachercatalog/assignments/dashboard401; cookiegiả64hex+X-Study-Owner nhận401 đúngownerguard; Originngoài403. Không dùng tài khoản thật để kiểm thử hoặc tạo fixturecloud.

Cloudread-only sau rollout: đủ13versions qua00350; student_today cóclassName/grade và vẫn service-only (anon/authenticatedfalse,service_roletrue). Counts trước/sau17lớp/539họcsinh/36topic/18câu/0submission, assignments/reports0. APIv9unchanged. Không có bằng chứng thử130ngườiđồngthời.

Trackerđãcậpnhật HS08 cùng bằng chứng; vẫn20/63Hoàntất,11Đanglàm vì fullreviewđúngsai/crossdevice vàphụthuộcHS07 chưa nghiệmthu. UIgóiA/B/C đãđược review/tíchhợp/triểnkhai; không đồng nghĩa đã xong hết63task. Mởbảnmới: đóngtấtcảtabcũ củaweb rồi mởlại để workerwaiting kíchhoạt; khôngtựreload giữa bài.

Cácquyếtđịnhgiữ: PINtheohệthốngmới; sốmáyoptional tại selector; hiểnthịngưỡngattemptbấtbiến; tiếnđộgắnđúngngày/task/topic. Metadatahiểnthịthêm khôngmởquyềnRPC. Lịch sửviewer hiện tại làbảnlưuđúnglượt trênmáy; khôngnhậnđãxongphầnđápánđúng/saiđa thiếtbị.34Forms/ảnh/AI/thi/lịchbù/nhậplịchsửvà tải130người tiếp tụcngoàiphạmviđợtnày.
