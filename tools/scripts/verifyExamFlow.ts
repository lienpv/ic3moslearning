import fs from 'node:fs/promises';
import{chromium,expect}from'@playwright/test';
import type{Pool}from'pg';
import{randomToken,tokenHash}from'../../supabase/functions/_shared/session';

export async function verifyExamFlow(pool:Pool,origin:string,out:string){
 const url=new URL(origin);if(url.hostname!=='localhost'||url.port!=='5175')throw Error('Exam probe requires the isolated preview');
 await fs.mkdir(out,{recursive:true});
 let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
 let school='',teacher='',cls='',otherClass='',student='',topic='';const errors:string[]=[];
 try{
  school=(await pool.query("insert into public.schools(name,ai_enabled)values('Synthetic exam Chrome',true)returning id")).rows[0].id;
  teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Exam teacher','teacher',false)returning id",[school,'exam-chrome-'+crypto.randomUUID()])).rows[0].id;
  cls=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.EXAM-CHROME',false)returning id",[school,teacher])).rows[0].id;
  otherClass=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.EXAM-OTHER',false)returning id",[school,teacher])).rows[0].id;
  student=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Học sinh thi thử','exam-chrome')returning id",[cls])).rows[0].id;
  topic='exam-chrome-'+crypto.randomUUID();
  await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Chủ đề thử','Bài thi thử','teacher',$2,true)",[topic,teacher]);
  await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Chọn đáp án thử','[{\"text\":\"A thử\"},{\"text\":\"B thử\"}]','[0]',100,true)",[topic]);
  const day=(await pool.query("select(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date::text as today")).rows[0].today;
  await pool.query('insert into public.assignments(class_id,day,task_no,items)values($1,$2,1,$3)',[cls,day,JSON.stringify([{topicId:topic,times:1,thr:700}])]);
  const teacherToken=randomToken(),studentToken=randomToken();
  await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,clock_timestamp()+interval '1 hour')",[await tokenHash(teacherToken),teacher]);
  await pool.query("insert into public.app_sessions(token_hash,kind,student_id,expires_at)values($1,'student',$2,clock_timestamp()+interval '1 hour')",[await tokenHash(studentToken),student]);
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},screen:{width:1920,height:1080}});
  await context.addCookies([{name:'ic3_teacher_session',value:teacherToken,url:origin,httpOnly:true,sameSite:'Lax'},{name:'ic3_session',value:studentToken,url:origin,httpOnly:true,sameSite:'Lax'}]);
  context.on('page',page=>{page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{errors.push('Native '+dialog.type());void dialog.dismiss();});});
  const teacherPage=await context.newPage();await teacherPage.goto(origin+'/giao-vien/che-do-thi');
  await teacherPage.getByLabel('Phạm vi').selectOption(cls);
  await teacherPage.getByRole('switch',{name:'Chế độ thi',exact:true}).click();
  await expect(teacherPage.getByRole('switch',{name:'Chế độ thi',exact:true})).toBeChecked();
  await expect(teacherPage.getByRole('switch',{name:'Chế độ thi',exact:true})).toBeEnabled();
  await teacherPage.getByLabel('Số vi phạm tối đa').fill('2');
  await teacherPage.getByRole('button',{name:'Lưu cấu hình',exact:true}).click();await teacherPage.getByText('Đã lưu',{exact:true}).waitFor();
  const policies=(await pool.query('select public.class_learning_policy($1) a,public.class_learning_policy($2) b',[cls,otherClass])).rows[0];
  expect(policies.a).toMatchObject({exam:true,ai:false});expect(policies.b).toMatchObject({exam:false,ai:true});
  const page=await context.newPage();await page.goto(origin+'/hoc-sinh');
  await page.getByLabel('Môn học',{exact:true}).selectOption({index:1});await page.getByLabel('Bài test',{exact:true}).selectOption(topic);
  await page.getByRole('button',{name:'Mở bài làm',exact:true}).click();await page.getByRole('heading',{name:'Chọn đáp án thử',exact:true}).waitFor();
  await expect(page.getByRole('alertdialog',{name:'Chế độ thi',exact:true})).toHaveCount(0);
  await page.getByRole('radio',{name:'A thử',exact:true}).check();
  const first=(await pool.query("select id from public.attempts where student_id=$1 and status='active'",[student])).rows[0].id;
  await page.locator('.study-question-content').click({button:'right'});
  const overlay=page.getByRole('alertdialog',{name:'Chế độ thi',exact:true});
  await overlay.getByRole('heading',{name:'Đã ghi nhận vi phạm'}).waitFor();
  await expect(overlay.getByRole('button',{name:/Em đã hiểu/})).toBeDisabled();await page.screenshot({path:out+'/warning.png'});
  await expect(overlay.getByRole('button',{name:'Em đã hiểu',exact:true})).toBeEnabled({timeout:10000});
  await overlay.getByRole('button',{name:'Em đã hiểu',exact:true}).click();await expect(overlay).toHaveCount(0);
  await page.locator('.study-question-content').click({button:'right'});await overlay.getByRole('heading',{name:'Bài làm đã bị hủy'}).waitFor();await page.screenshot({path:out+'/cancelled.png'});
  expect((await pool.query('select status,score,passed from public.submissions where attempt_id=$1',[first])).rows[0]).toEqual({status:'cancelled',score:null,passed:null});
  await overlay.getByRole('button',{name:'Làm lại bài thi',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'BẮT ĐẦU LƯỢT MỚI',exact:true}).click();await expect(overlay).toHaveCount(0);await expect(page.getByRole('radio',{name:'A thử',exact:true})).not.toBeChecked();
  const second=(await pool.query("select id from public.attempts where student_id=$1 and status='active'",[student])).rows[0].id;expect(second).not.toBe(first);
  await page.getByRole('radio',{name:'A thử',exact:true}).check();await page.getByRole('button',{name:'Nộp bài',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'NỘP BÀI',exact:true}).click();await page.getByRole('status',{name:'Đã nộp bài thành công'}).waitFor();
  expect((await pool.query('select score::int score,status from public.submissions where attempt_id=$1',[second])).rows[0]).toEqual({score:1000,status:'done'});
  await teacherPage.bringToFront();await teacherPage.getByLabel('Số vi phạm tối đa').fill('1');await teacherPage.getByLabel('Khi đạt giới hạn').selectOption('close');await teacherPage.getByRole('button',{name:'Lưu cấu hình',exact:true}).click();await teacherPage.getByText('Đã lưu',{exact:true}).waitFor();
  await page.bringToFront();await page.getByRole('button',{name:'Làm lại bài này',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'BẮT ĐẦU LƯỢT MỚI',exact:true}).click();await page.getByRole('heading',{name:'Chọn đáp án thử'}).waitFor();
  await page.locator('.study-question-content').click({button:'right'});await overlay.getByText('Bài thi đã đóng đến khi thầy/cô mở khóa.',{exact:true}).waitFor();
  await teacherPage.goto(origin+'/giao-vien/ket-qua');await teacherPage.getByRole('button',{name:'Mở khóa',exact:true}).click();await teacherPage.getByRole('dialog').getByRole('button',{name:'Mở khóa',exact:true}).click();
  await page.bringToFront();await overlay.getByRole('button',{name:'Kiểm tra mở khóa',exact:true}).click();await overlay.getByRole('button',{name:'Làm lại bài thi',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'BẮT ĐẦU LƯỢT MỚI',exact:true}).click();await expect(overlay).toHaveCount(0);await expect(page.getByRole('radio',{name:'A thử',exact:true})).not.toBeChecked();
  await pool.query('update public.classes set exam_enabled=false where id=$1',[cls]);
  await teacherPage.goto(origin+'/giao-vien/che-do-thi');await teacherPage.setViewportSize({width:390,height:844});await teacherPage.getByLabel('Số vi phạm tối đa').waitFor();
  expect(await teacherPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await teacherPage.screenshot({path:out+'/settings-mobile.png',fullPage:true});expect(errors).toEqual([]);
  await fs.writeFile(out+'/result.json',JSON.stringify({classPolicy:true,quietInitialLoad:true,warningTimer:true,cancelledNullScore:true,freshBlank:true,submitAfterRedo:true,teacherUnlock:true,mobile:true,errors,cloudWrites:false},null,2));console.log('Exam Chrome fixture PASS');
 }catch(error){
  for(const context of browser?.contexts()||[])for(const [index,page]of context.pages().entries()){
   await page.screenshot({path:out+`/failure-${index}.png`,fullPage:true}).catch(()=>{});
   await fs.writeFile(out+`/failure-${index}.txt`,await page.locator('body').innerText().catch(()=>''));
  }
  console.error('Exam browser errors:',JSON.stringify(errors));throw error;
 }finally{
  await browser?.close();
  if(student){await pool.query('delete from public.exam_log where student_id=$1',[student]);await pool.query('delete from public.exam_state where student_id=$1',[student]);await pool.query('delete from public.task_reports where student_id=$1',[student]);await pool.query('delete from public.submissions where student_id=$1',[student]);await pool.query('delete from public.attempts where student_id=$1',[student]);}
  if(cls)await pool.query('delete from public.assignments where class_id=$1',[cls]);
  if(topic){await pool.query('delete from public.topic_versions where topic_id=$1',[topic]);await pool.query('delete from public.topics where id=$1',[topic]);}
  if(teacher)await pool.query('delete from public.app_sessions where user_id=$1 or student_id=$2',[teacher,student]);
  if(cls)await pool.query('delete from public.classes where id=any($1)',[[cls,otherClass].filter(Boolean)]);
  if(teacher)await pool.query('delete from public.users where id=$1',[teacher]);
  if(school){await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);}
 }
}
