# Modal, báo hoàn thành và xem lại bài

Yêu cầu người dùng: thay confirm/alertnative bằng modal giao diện; hiện nút báo hoàn thành ngay màn kết quả khi đủ toàn bộ nhiệm vụ; bổ sung Xem lại bài theo nguồn cũ. Baseac58d11 / codeproduction7ef2929,APIv9,schema00350. Worktreecodex/student-ui-20261218 riêng; không ghi đè mainD:dirty.

1. TestAPI/DB trước: chỉ chủ bài đã nộp trong ngày được xem, không lộ đáp án của lượt active/bịxóa/người khác; snapshot/version bất biến, đúng MC/CB/Grid vàđiểm đãnhận; RPCservice-only.
2. Migration00360student_review +GETendpoint quaowner guard, trả publicquestions/answers/grading giới hạn. Giữchấm/lưu/khóa/ngày hiện tại; không tạo lượt mới khi xem.
3. Modal xácnhận dùngnativeHTMLdialog quaReact, mọiconfirmhọcsinh(nộp/fresh/đọcnháp)khôngdùngwindow.confirm; cancel/unmount khônggửi. Giữcâu chữ hiện tại/nguồncũ, khôngthêmhướngdẫnngoàiphạmvi.
4. Resultreportbox nhưslotHtmlnguồncũ; chỉcùngngày vàlatesttaskđủmọitestmới báo. ACKmớiđãbáo, lỗi hiển thị tại kếtquả. Result/header/historymởReviewreadonlyđúngattempt, vềvịtrícũkhôngđổinháp; queuependinggiữSavedSubmissionriêng.
5. Gom regression của3phần, fullsuite/typecheck/build/Chromedesktopmobile+offline+wrongowner. Mộtreviewcuối/mộtfixpassImportant, cậpnhậttracker/changelog; khôngtestnộp trênhọcsinhthật.
6. Guardversioncloud, dryrunchỉ00360, migration+API+Pagescùngcommitđãtest, HTTPS/hash/owner/ACL/counts sau, pushbàn giao. Userđãủyquyềnsync, khônghỏi lạiapproval.

Cập nhật 21/12: người dùng chuẩn bị bật chế độ thi. Hoàn tất code/kiểm thử/review cục bộ và lưu Git trước; bước6 triển khai server chờ hết ca thi. Xem plans/reviews/STUDENT_RESULT_ACTIONS_CHECKPOINT.md. Không tự đổi chế độ thi hoặc tái mở mẫu cũ.
