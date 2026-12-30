import {registerQuestionBank} from './routes/questionBank.ts';
import {registerSettings} from './routes/settings.ts';
import { Hono } from 'hono';
import type { ApiDb, ApiConfig } from '../_shared/db.ts';
import {registerAuth,ApiError} from './routes/auth.ts';
import {registerExcelImport} from './routes/excelImport.ts';
import {registerRoster} from './routes/roster.ts';
import {registerStudentQuiz} from './routes/studentQuiz.ts';
import {registerFormsImport} from './routes/formsImport.ts';
import {registerQuizAvailability} from './routes/quizAvailability.ts';
import {registerStats} from './routes/stats.ts';
import {registerResults} from './routes/results.ts';
import {registerAssignments} from './routes/assignments.ts';
import {registerImages} from './routes/images.ts';
import {registerTopics} from './routes/topics.ts';
import {registerQuestions} from './routes/questions.ts';
import {registerAttendance} from './routes/attendance.ts';
import {registerTimetable} from './routes/timetable.ts';
import { registerStudentExam } from './routes/studentExam.ts';
import { registerTeacherExam } from './routes/teacherExam.ts';
import { registerTeacherHealth } from './routes/teacherHealth.ts';
import { registerTeacherAi } from './routes/teacherAi.ts';
import { registerStudentAi } from './routes/studentAi.ts';
import { registerSchools } from './routes/schools.ts';
import { registerUsers } from './routes/users.ts';
import { registerAdminDatabase } from './routes/adminDatabase.ts';


export function createApi({ db, config,formsFetch }: { db: ApiDb; config: ApiConfig;formsFetch?:typeof fetch }) {
  const app = new Hono();
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && c.req.header('Origin') !== config.appOrigin) {
      return c.json({ error: 'Yêu cầu không hợp lệ.' }, 403);
    }
    await next();
  });
  app.get('/api/health', async c => {
    try {
      const result = await db.rpc<{ok: boolean}>('health', {});
      if (!result.ok) throw Error('Database unavailable');
      return c.json({ ok: true, db: true });
    } catch { return c.json({ ok: false, db: false, error: 'Chưa kết nối được cơ sở dữ liệu.' }, 503); }
  });
  registerSettings(app,db);
  registerAuth(app,{db,config});
  registerExcelImport(app,{db,config});
  registerRoster(app,{db,config});
  registerStudentQuiz(app,{db,config});
  registerFormsImport(app,{db,config,fetchFn:formsFetch});
  registerQuizAvailability(app,{db,config});
  registerStats(app,{db,config});
  registerResults(app,{db,config});
  registerAssignments(app,{db,config});
  registerImages(app,{db,config,fetchFn:formsFetch});
  registerTopics(app,{db,config});
  registerQuestionBank(app,{db,config});
  registerQuestions(app,{db,config});
  registerAttendance(app,{db,config});
  registerTimetable(app,{db,config});
  registerStudentExam(app,{db});
  registerTeacherExam(app,{db});
  registerTeacherHealth(app,{db});
  registerTeacherAi(app,{db,config,fetchFn:formsFetch});
  registerStudentAi(app,{db});
  registerSchools(app,{db});
  registerUsers(app,{db,config});
  registerAdminDatabase(app,{db});


  app.notFound(c => c.json({ error: 'Không tìm thấy chức năng này.' }, 404));
  app.onError((error, c) => {
    if(error instanceof ApiError)return c.json({error:error.message,...(error.code?{code:error.code}:{})},error.status);
    const quizErrors:Record<string,{status:404|409|410;message:string}>={NOT_FOUND:{status:404,message:'Không tìm thấy bài làm hoặc bộ đề này.'},QUIZ_NOT_READY:{status:409,message:'Bộ đề chưa sẵn sàng. Em hãy báo thầy cô.'},QUIZ_MEDIA_NOT_READY:{status:409,message:'Ảnh của bộ đề chưa được chuẩn bị đầy đủ. Em hãy báo thầy cô.'},ATTEMPT_EXPIRED:{status:410,message:'Lượt làm đã hết hạn trong ngày. Em cần bắt đầu lượt mới.'},ATTEMPT_CANCELLED:{status:409,message:'Lượt làm này đã dừng. Em hãy mở lượt hiện tại.'},ATTEMPT_FINISHED:{status:409,message:'Lượt này đã nộp. Em có thể bắt đầu lượt mới.'}};
    if(error.message in quizErrors){const q=quizErrors[error.message];return c.json({error:q.message,code:error.message},q.status);}
    const rosterErrors:Record<string,string>={CLASS_EXISTS:'Tên lớp đã có',NAME_CONFLICT:'Tên hiển thị bị trùng. Hãy đối chiếu hoặc sửa tên trước khi tiếp tục.',CLASS_HAS_HISTORY:'Lớp đã có bài nộp hoặc điểm danh, không xóa được',STUDENT_HAS_HISTORY:'Học sinh đã có bài nộp hoặc điểm danh, không xóa được. Hãy dùng Nghỉ học ở phần điểm danh.'};
    if(error.message in rosterErrors)return c.json({error:rosterErrors[error.message]},409);
    if(error.message==='SESSION_OVERLAP')return c.json({error:'Buổi học trùng tiết với buổi khác trong cùng ngày.'},400);
    if(error.message==='BANK_HISTORY_SCOPE')return c.json({error:'Bộ đề có dữ liệu hoặc nhiệm vụ của lớp ngoài quyền quản lý. Hãy nhờ admin xử lý.'},403);
    const bankErrors:Record<string,string>={SCHOOL_IN_USE:'Trường/Trung tâm đang có tài khoản, chi nhánh, lớp học hoặc học liệu nên không thể xóa.',SCHOOL_NAME_EXISTS:'Tên hoặc mã trường/trung tâm đã tồn tại.',SCHOOL_MAX_DEPTH:'Chỉ hỗ trợ 1 cấp chi nhánh/phân hiệu trực thuộc trường chính.',SCHOOL_HAS_BRANCHES:'Trường này đang có chi nhánh con nên không thể chuyển thành chi nhánh của trường khác.',USER_EXISTS:'Tên đăng nhập đã tồn tại.',USER_IN_USE:'Tài khoản đang phụ trách lớp học hoặc sở hữu bộ đề nên không thể xóa. Hãy dùng chức năng Khóa tài khoản.',CANNOT_MODIFY_SELF:'Không thể tự khóa, tự hạ quyền hoặc tự xóa tài khoản đang đăng nhập.',TEACHER_HAS_CLASSES_IN_SCHOOL:'Giáo viên đang có lớp học ở trường bị bỏ chọn. Hãy chuyển lớp trước khi gỡ phân công trường.',BANK_HISTORY_CHANGED:'Lịch sử vừa thay đổi. Hãy tải lại thống kê và xác nhận lại.',BANK_TEST_HAS_HISTORY:'Bộ đề đã có lượt làm hoặc bài nộp nên không thể xóa, để giữ lịch sử học sinh.',BANK_NOT_EMPTY:'Mục này còn nội dung. Hãy chuyển hoặc xóa nội dung bên trong trước.',BANK_SCOPE_INHERITED:'Phạm vi đang kế thừa từ mục cha. Hãy thay đổi ở mục cha.',BANK_NAME_EXISTS:'Tên đã có trong mục này.'};
    if(error.message in bankErrors)return c.json({error:bankErrors[error.message]},409);
    const examErrors:Record<string,{status:400|403|409|410;message:string}>={
     EXAM_LOCKED:{status:409,message:'Bài đang bị khóa. Hãy chờ đến thời gian cho phép hoặc nhờ thầy cô mở khóa.'},
     EXAM_CLOSED:{status:409,message:'Bài thi đã đóng. Hãy nhờ thầy cô mở khóa trước khi làm lại.'},
     EXAM_ATTEMPT_CANCELLED:{status:409,message:'Bài làm này đã bị hủy do vi phạm quy chế thi'},
     EXAM_ATTEMPT_EXPIRED:{status:410,message:'Lượt làm đã hết hạn trong ngày. Em cần bắt đầu lượt mới.'},
     EXAM_ATTEMPT_FINISHED:{status:409,message:'Lượt này đã nộp. Em có thể bắt đầu lượt mới.'},
     EXAM_FORBIDDEN:{status:403,message:'Em không có quyền làm thao tác này.'},
     EXAM_INVALID_INPUT:{status:400,message:'Thông tin chế độ thi chưa hợp lệ.'},
     EXAM_CONFLICT:{status:409,message:'Cấu hình chế độ thi vừa thay đổi. Hãy tải lại và thử lại.'}
    };
    if(error.message in examErrors){const value=examErrors[error.message];return c.json({error:value.message,code:error.message},value.status);}
    const aiErrors:Record<string,{status:400|403|409;message:string}>={
     AI_LOCKED:{status:403,message:'Thầy cô đang khóa chức năng AI.'},
     AI_RUN_ACTIVE:{status:409,message:'Đang tạo lời giải cho bài khác.'},
     AI_NO_KEY:{status:400,message:'Chưa cấu hình GEMINI_API_KEY trên máy chủ.'}
    };
    if(error.message in aiErrors){const value=aiErrors[error.message];return c.json({error:value.message,code:error.message},value.status);}
    const codes:Record<string,400|401|403|404|409|429>={UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,RATE_LIMITED:429,INVALID_INPUT:400};
    if(error.message in codes)return c.json({error:'Yêu cầu chưa hợp lệ. Hãy tải lại và thử lại.'},codes[error.message]);
    return c.json({error:'Chưa xử lý được yêu cầu. Vui lòng thử lại.'},500);
  });
  return app;
}
