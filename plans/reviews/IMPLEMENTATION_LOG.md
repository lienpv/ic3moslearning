# SDD ledger — plan: plans/TASK_TRACKER.md

## Cách thực hiện đã được chủ dự án cho phép

Ngày 15/12/2026: làm cuốn chiếu, tự chuyển task khi đã đạt tiêu chí và kiểm tra; ưu tiên bản chạy thử cục bộ. Chỉ hỏi từng câu khi cần quyết định nghiệp vụ hoặc thông tin chưa có. Tài khoản Cloudflare/Supabase chưa có; chủ dự án sẽ tạo sau. Không coi thiếu tài khoản cloud là lý do dừng các việc local độc lập.

## Pre-flight

| Giao diện giữa task | Đối chiếu và xử lý |
|---|---|
| CB-01 → CB-03/CB-04/NT-06 | Dùng hợp đồng nguồn đã đối chiếu, giữ điểm lịch sử gốc và lời giải theo revision; mẫu giả phải ghi rõ không phải export thật. |
| CB-02/CB-04 → NT-01/NT-02 | Khởi tạo workspace local trước; cloud/staging/production còn chờ tài khoản, CB-02 không được đánh hoàn tất toàn bộ. |
| NT-01 → NT-03/NT-04 | API Hono dùng RPC; Pages proxy cùng origin, opaque HttpOnly cookie. Không dùng API Node thường trực hoặc phiên giả ở browser. |
| NT-08 → HS-02 | Ưu tiên seed fixture cho thử nghiệm local; không coi fixture là hoàn tất nhập dữ liệu thật. |
| DD → lịch học bù | PEND-01 giữ nguồn, chưa áp dụng lịch học bù vào tính toán/giao diện. |

## Rulings

- Ruling: CB-01 được hoàn tất sau kiểm tra hồ sơ theo quyền tự chuyển task mới; các giới hạn dữ liệu thật đã ghi ở NT-06, không tuyên bố đã xuất/nhập thật — tránh chặn các task chuẩn bị độc lập; nếu mẫu thật khác mã, phải cập nhật hợp đồng và báo cáo nhập.
- Ruling: thư mục chủ dự án chưa có Git; khởi tạo nhánh phát triển riêng ngay trong thư mục được yêu cầu, không có nhánh main hiện hữu cần bảo vệ — tránh di chuyển mã nguồn/bảng theo dõi sang đường dẫn khác; chi phí là chưa có lịch sử trước lần khởi tạo này.
- Ruling: CB-02 chờ cloud; cho phép bắt đầu phần local của NT-01 khi hợp đồng CB-04 đã xong, ghi rõ phụ thuộc cloud chưa đạt — giúp chạy thử sớm; không đánh hoàn tất NT-01/CB-02 vượt bằng chứng thực tế.

## Nhật ký thực hiện

- CB-01: hồ sơ đối chiếu 12 tệp có SHA-256, giới hạn điểm/log và PEND-01; chuyển sang kiểm tra cuối để hoàn tất.
- CB-02: đã kiểm tra Node 24.22.0, npm 11.19.1; Docker có sẵn và đã khởi động. Chưa có tài khoản cloud.
- CB-01: complete — kiểm kê lại 12 tệp, hồ sơ nguồn đủ tiêu chí; không xuất/nhập thật.
- CB-03: complete — verify:fixtures qua, 2 lớp/3 đề/5 câu/4 bài cũ giả lập, có đủ ca biên; README ghi rõ dữ liệu giả.
- CB-04: complete — RPC_AND_ACCESS.md có thứ tự 7 migration, quyền, phiên, giao dịch và lưu nguồn lịch sử; chưa coi RPC là đã triển khai.
- NT-01: health/proxy 6/6 test qua RED→GREEN; React shell test kết nối/retry 1/1 qua; build qua. Typecheck phát hiện resetLocal nhận URL thay string, đang sửa trước khi nghiệm thu. Giao diện hiện chỉ shell/kết nối, chưa có đăng nhập.
- NT-02: migration core đã chạy local; 3/3 test PostgreSQL qua sau RED (thiếu bảng) → GREEN; RLS, unique, grade check và chặn URL ngoài local được kiểm tra.
- CB-02 update: chủ dự án đã tạo tài khoản, tự xóa project Ireland/tạo project mới; dashboard xác nhận rugtzfigswpodskbqflr, Singapore ap-southeast-1, Healthy. Chưa có quyền CLI/cloud secrets hoặc Pages/remote. Cấu hình local vẫn riêng.
- Ruling: Windows chặn port 54322, chọn dải local 65420–65423 sau bind test thành công — không đổi setting mạng hoặc đụng DB khác; công cụ/test/reset phải cùng dải mới.
- NT-03: teacher login/change-password/logout/me + seed idempotent đã kiểm thử DB; chưa đóng task vì phụ thuộc cloud/NT-02 còn mở.
- NT-04: student login/roster/owner-only selected PIN reset đã kiểm thử DB. Lỗi test adapter pg truyền array như SQL array thay JSON được xác định bằng probe 22P02 và sửa serialization test; API REST dùng JSON đúng. Rate cap 5 requests/min còn chặt hơn 5 failures/min nên chưa nghiệm thu toàn task.
- NT-05: UI form login/PIN/đổi mật khẩu và API client có 4 test qua; seed demo local, Vite→Edge→PostgreSQL login/me/logout đã kiểm tra thực. Chưa có luồng làm/nộp bài; không đánh các task HS hoàn tất.
- Final review (preview slice): fresh reviewer, không Critical, ba Important. Thực hiện một fix pass; regressions teacher/student credential-reset race, UUID case/duplicate reset và local DSN query override đều thấy RED trước sửa.
- Final: fixed in-flight credential reset — auth_create_session so hash đã xác minh dưới actor row lock, cùng transaction tạo phiên; regression teacher/student 200→401.
- Final: fixed UUID alias — canonical UUID trước limiter/reset, từ chối canonical duplicates; regression 200→429/400.
- Final: fixed remote DSN overrides — guard chặn query/fragment; regression guard accept→throw.
- Final: minor (deferred): limiter đếm cả login thành công, chặt hơn hợp đồng 5 failures; tiếp tục NT-04 trước nghiệm thu toàn task.
- Final: minor (deferred): hoàn thiện đổi URL và thông báo lỗi khi reload phiên sau đổi mật khẩu trong NT-05; hiện refresh lấy lại phiên đã đổi được.
- Verification sau fix pass: 22/22 tests trong 9 tệp qua; typecheck và build qua. Seed lại demo local sau reset; cần kiểm tra lại đường REST thực trước bàn giao URL. Không reset/cloud migrate project Singapore.
- Verification REST sau fix pass: local login 200, me 200, kind student, HttpOnly; đã logout, không in token. CLI cloud còn AccessTokenRequiredError, cần chủ dự án chạy npx supabase login. Không có thay đổi trên cloud.
- Checkpoint bàn giao 15/12/2026: hai minor đã hoàn thiện, regression RED→GREEN cho 7 login đúng/phút và lỗi refresh sau đổi mật khẩu (không POST lần hai). Migration local qua; 24/24 tests trong 9 tệp và typecheck qua. Build và verify:fixtures qua.
- CB-02 update thay trạng thái CLI cũ: chủ dự án đã login Supabase CLI 3.6.0, link project Singapore; metadata ACTIVE_HEALTHY/ap-southeast-1; đọc từ xa public tables/functions rỗng, dry-run chỉ core, không áp migration/seed/Edge/secrets lên cloud. Wrangler chưa login.
- Bàn giao: chủ dự án chỉ định https://github.com/lienpv/ic3moslearning, nhánh feat/first-playable; remote ban đầu chỉ có README ở main, không có workflow trong kho. Kế thừa lịch sử đó, lưu bảng Excel hiện hành cùng Git, thêm setup local với secret riêng mỗi máy và hướng dẫn plans/HANDOFF.md. Tạm dừng sau lưu checkpoint, không tự chuyển task mới.

## Tiếp tục ngày 16/12/2026

- Chủ dự án yêu cầu tiếp tục; checkpoint d7a6a48 đã khớp GitHub, fetch không có cập nhật khác. Khởi động Docker/Supabase local, giữ DB hiện có; 24/24 tests, typecheck và verify:fixtures qua.
- CB-02: Supabase CLI vẫn đăng nhập, project Singapore ACTIVE_HEALTHY; Wrangler chưa đăng nhập. Đã xác minh CLI hỗ trợ quyền account:read, user:read và pages:write; đang chờ chủ dự án quyết định kết nối. Không thêm quyền billing hoặc đổi CLI theo banner.
- Ruling: trong lúc CB-02 chờ kết nối, bắt đầu phần thuần tính toán HS-01 trên schema local đã kiểm chứng của NT-02 — tận dụng ngoại lệ làm cuốn chiếu đã được chủ dự án cho phép; chưa đóng phụ thuộc cloud hoặc HS-01 toàn task trước đủ kiểm thử/hồ sơ.
- HS-01: gradeQuestion/gradeAttempt/readiness và shared required/format validator; RED 9 fail/2 pass → GREEN 11/11. Toàn bộ 35/35 tests trong 10 tệp, typecheck và build qua. Reviewer riêng không phát hiện lỗi có tác động trong phạm vi thư viện; chưa có submit/attempt wiring. Xem HS-01-grading-checkpoint.md.
- NT-01/05: Pages Function compile qua; smoke Chrome headless desktop 1280×900/mobile 390×844, không overflow hoặc pageerror, login/logout học sinh thực, cookie HttpOnly/Lax; form giáo viên mở được. Lỗi đầu smoke do Vite chạy trong sandbox không nhận loopback và selector test viết nhãn link thiếu chữ “Góc”; đã chẩn đoán, chạy đúng phiên và sửa selector. Không sửa chức năng sản phẩm vì hai lỗi môi trường/test này.
- CB-02: chủ dự án đã đồng ý quyền Wrangler; OAuth thành công, quyền user read/account read/pages write + background refresh bắt buộc của provider. Credential được mã hóa với khóa trong Windows Credential Manager; thư viện keyring 1.3.0 cài ở môi trường vận hành, không thêm dependency ứng dụng. Bỏ qua cảnh báo CLI gợi ý thêm các scope ngoài nhu cầu.
- Staging: đã đọc Billing dashboard xác nhận tổ chức LYNTSTUDIO ở Free, CLI inventory chỉ một project production Singapore. Chuẩn bị thao tác tạo ic3moslearning-staging tại Singapore, mật khẩu ngẫu nhiên giữ trong keyring. Auto-review từ chối tạo resource mới khi chưa có phê duyệt cụ thể; đang chờ chủ dự án quyết định, chưa tạo project.
- Chủ dự án sau đó cho phép tạo staging, nhưng công cụ dừng ở kiểm tra JSON inventory (CLI --output-format json khác --output json), chưa tạo tài nguyên hoặc lưu mật khẩu staging. Chủ dự án đổi quyết định: làm trực tiếp CSDL hiện tại; dừng toàn bộ thao tác tạo staging. CLI projects list xác nhận chỉ project hiện tại.
- Ruling theo chỉ dẫn trực tiếp: CB-02 dùng local + cloud hiện tại, staging hoãn; các điều kiện ba môi trường trong kế hoạch cũ được thay bằng quyết định 16/12. Test/reset/seed demo vẫn loopback, Pages preview để trống API target. Chi phí nếu cần chạy dữ liệu thử cloud riêng sau này: phải tạo môi trường mới và tách cấu hình trước.
- Cloud DB: đọc public base tables rỗng, Edge functions rỗng và secrets rỗng; dry-run chỉ core. Theo yêu cầu dùng trực tiếp, áp `db push --remote=rugtzfigswpodskbqflr --skip-vault --yes` thành công; đọc lại xác nhận 11 bảng và 11 bật RLS. Cấu hình APP_ORIGIN/SECRET_PEPPER qua CLI; pepper không in hoặc ghi Git, giữ trong Windows Credential Manager.
- Cloud Pages: tạo project ic3moslearning bị auto-review từ chối vì cần phê duyệt tạo resource cụ thể. Đã chuẩn bị wrangler.jsonc, root build:pages, frontend+Function build thành công; đang chờ chủ dự án phê duyệt gộp tạo Pages và deploy frontend/Edge. Không tự đổi nền tảng hoặc cài CLI mới theo banner.
- Chủ dự án phê duyệt tạo Pages/deploy bản khung. Cloudflare Pages project ic3moslearning đã tạo, production branch feat/first-playable; CLI mới tự chuyển sang Workers nên dùng Pages trực tiếp với --force từ apps/web, giữ kiến trúc đã chốt và quyền Pages hiện có. Chưa liên kết tự deploy GitHub.
- Edge deploy lần đầu bị bundler từ xa từ chối bare import hono do thiếu import map trong assets; thêm import_map vào config.toml và tham số --import-map chỉ đúng tệp hiện có. Deploy API lên project hiện tại đã thành công, không tăng quyền hoặc đổi JWT/phiên. Frontend đang chuẩn bị deploy sau commit checkpoint.
- Checkpoint dcee17e: Pages/Edge đã deploy; stable https://ic3moslearning.pages.dev, deployment 043f92aa. Qua Pages, health 200/db true, HTML hai route 200, public classes rỗng, me 401, foreign Origin 403, đúng Origin/body thiếu 400, logout 204 với cookie HttpOnly/Secure/Lax. Chrome thật hiện Đã sẵn sàng và form giáo viên. Quyền anon students/auth_teacher_lookup đều false. Xem CLOUD_PREVIEW_VERIFICATION.md.
- Chủ dự án cung cấp thông tin trường và username để khởi tạo tài khoản giáo viên đầu tiên. Công cụ bootstrap SQL local 3 test đã quan sát RED (stub không tạo/không chặn/không validate) → GREEN; typecheck qua. Tài khoản mới role teacher, must_change_password true; mọi thao tác dữ liệu/credential thật chờ công cụ qua rà soát trước khi chạy. Không đưa thông tin mật khẩu tạm vào tài liệu/log mặc định.
- Review phần bootstrap mới: Important — hai process có thể ghi keyring khác nhau trước DB gate, làm mất mật khẩu khớp DB. Một fix pass: khóa độc quyền theo project trên cùng máy, bao quanh đọc trạng thái/credential và thao tác DB; regression RED 2 fail/1 pass → GREEN 3/3, test SQL 3/3. Suite cuối 41/41 trong 12 tệp, typecheck qua; không yêu cầu re-review sau fix pass.
- Bootstrap cloud đã thực thi đúng thông tin chủ dự án cung cấp: role teacher, mustChangePassword true, password tạm ở keyring. Kiểm tra HTTPS qua Pages: login 200, me 200/teacher, overview bị chặn 403 cho đến đổi mật khẩu; HttpOnly/Secure, đã logout phiên kiểm tra. Chủ dự án cần tự lấy mật khẩu trong terminal riêng và đổi mật khẩu trên web; không in mật khẩu vào tool log/chat/Git.
- Task gate: CB-02 hoàn tất theo ngoại lệ hai môi trường do chủ dự án chốt; NT-01 health/proxy/build cloud qua; NT-02 migration/constraints/RLS/local-only reset qua; NT-04 PIN/limiter/reset/quyền qua test PostgreSQL thực; HS-01 bộ chấm/readiness/required qua test và review. NT-03/05 chuyển chờ nghiệm thu thao tác đổi mật khẩu đầu tiên của chủ dự án. Bộ làm/nộp bài còn ở HS-02 trở đi; chưa có lớp/học sinh/đề thật.
- Báo lỗi xem mật khẩu tạm: đọc cloud xác nhận tài khoản vẫn must_change_password=true. Chưa tái hiện thông báo ban đầu: CLI query trực tiếp/qua file/qua child process và npm ở cả D:/GameApps/ic3moslearning lẫn junction D:/ic3moslearning đều đọc được tài khoản. Lệnh xem thật (hủy toàn bộ stdout/stderr để giữ kín mật khẩu) exit 0 trước và sau sửa. Không kết luận rằng tài khoản đã đổi mật khẩu từ thông báo gộp cũ.
- Bổ sung readBootstrapUsers kiểm tra chặt JSON rows và kiểu flag, bỏ mặc định coi kết quả không hợp lệ là DB rỗng; tách lỗi không tìm thấy tài khoản với đã đổi mật khẩu. Test theo logic cũ RED 2 fail/1 pass → GREEN; suite 44/44 trong 13 tệp và typecheck qua. Credential/flag cloud không thay đổi. Đã gỡ instrumentation chẩn đoán tạm.
- Báo lỗi lần hai đã xác định nguyên nhân thực: CLI 3.6.0 ở --agent yes/auto trả object rows, nhưng --agent no (Terminal thường) trả mảng trực tiếp. Tái hiện bằng CLI cloud chỉ đọc ở cả hai mode; bản sửa lần trước chỉ kiểm tra dưới agent nên chưa bao phủ người dùng. Hai regression mới RED 2 fail/3 pass → GREEN; parser hỗ trợ cả hai và vẫn kiểm tra kiểu dữ liệu. Công cụ operator ấn định mode Terminal thường để việc chạy/kiểm tra nhất quán. CLI thật cả yes/no parse qua, trọn lệnh xem mật khẩu ở mode thường exit 0 với toàn bộ đầu ra bị hủy; không đổi credential. Suite cuối 46/46 trong 13 tệp, typecheck qua.
