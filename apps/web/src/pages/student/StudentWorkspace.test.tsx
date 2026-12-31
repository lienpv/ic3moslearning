// @vitest-environment jsdom
import React from'react';import{it,expect,afterEach}from'vitest';import{render,screen,act,waitFor,cleanup,fireEvent,within}from'@testing-library/react';import{MemoryRouter,useNavigate}from'react-router-dom';import{StudyArea}from'./StudentWorkspace';import{StudyClient}from'../../lib/studyClient';import{ApiError}from'../../lib/api';
afterEach(cleanup);
it('refreshes task progress after an offline submission is acknowledged',async()=>{
 let sent=false,online=false;const attempt:any={attemptId:'a',topic:{id:'t',chude:'Thử',test:'Bài thử'},day:'2026-12-18',expiresAt:'2026-12-19T00:00:00+07:00',seq:0,answers:{},questions:[{id:'q',qtype:'mc',required:true,body:'Thử',options:[{i:0,text:'A'}]}]};
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async path=>{if(path.endsWith('/today'))return{day:'2026-12-18',topics:[],history:[],tasks:[{no:1,reported:false,items:[{topicId:'t',chude:'Thử',test:'Bài thử',times:1,thr:900,done:sent?1:0}]}]};if(path.endsWith('/start'))return attempt;if(path.endsWith('/attempts')){if(!online)throw new ApiError(0,'offline');sent=true;return{attemptId:'a',score:1000};}});
 await c.init();try{render(<MemoryRouter><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);await screen.findByRole('button',{name:'Báo giáo viên đã hoàn thành'});await act(async()=>{await c.open('t');c.answer('t','q',[0]);await c.submit('t','');});expect((screen.getByRole('button',{name:'Báo giáo viên đã hoàn thành'})as HTMLButtonElement).disabled).toBe(true);online=true;await act(async()=>{await c.flush();});await waitFor(()=>expect((screen.getByRole('button',{name:'Báo giáo viên đã hoàn thành'})as HTMLButtonElement).disabled).toBe(false));expect(screen.getByText((_,node)=>node?.className==='tks'&&node.textContent==='Đã đạt 1/1 lần · Hoàn thành ✓')).toBeTruthy();}finally{c.stop();}
});
it('clears an earlier today-load error after the automatic refresh following an acknowledged submission',async()=>{
 let reads=0;const attempt:any={attemptId:'a',topic:{id:'t',chude:'Thử',test:'Bài thử'},day:'2026-12-18',expiresAt:'2026-12-19T00:00:00+07:00',seq:0,answers:{},questions:[{id:'q',qtype:'mc',required:true,body:'Thử',options:[{i:0,text:'A'}]}]};
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path:string)=>{if(path.endsWith('/today')){reads++;if(reads===1)throw new ApiError(503,'Không kết nối được lúc đầu.');return{day:'2026-12-18',topics:[],history:[],tasks:[]};}if(path.endsWith('/start'))return attempt;if(path.endsWith('/attempts'))return{attemptId:'a',score:1000};throw new Error('Unexpected request: '+path);});
 await c.init();try{render(<MemoryRouter><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);expect(await screen.findByRole('alert')).toHaveProperty('textContent','Không kết nối được lúc đầu.');await act(async()=>{await c.open('t');c.answer('t','q',[0]);await c.submit('t','');});await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());expect(reads).toBe(2);}finally{c.stop();}
});
it('keeps a newer reload error and cached tasks when an older request later succeeds',async()=>{
 let resolveOld!:(value:any)=>void;const older=new Promise<any>(resolve=>{resolveOld=resolve;});let reads=0;
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path:string)=>{if(path.endsWith('/today')){reads++;if(reads===1)return older;throw new ApiError(503,'Lỗi tải mới.');}throw new Error('Unexpected request: '+path);});
 await c.init();(c as any).state.today={day:'2026-12-17',topics:[],history:[],tasks:[]};try{render(<MemoryRouter><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);await waitFor(()=>expect(reads).toBe(1));fireEvent.click(screen.getByRole('button',{name:'↻ Tải lại'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','Lỗi tải mới.');await act(async()=>{resolveOld({day:'2026-12-18',topics:[],history:[],tasks:[]});});await waitFor(()=>expect(c.view().today?.day).toBe('2026-12-17'));expect(screen.getByRole('alert').textContent).toBe('Lỗi tải mới.');}finally{c.stop();}
});
it('shows a rejected task report inside the open history dialog',async()=>{
 const message='Phiên học sinh cần đăng nhập lại.';let reports=0,reported=false;
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path:string)=>{if(path.endsWith('/today'))return{day:'2026-12-18',topics:[],history:[],tasks:[{no:1,reported,items:[{topicId:'t',chude:'Thử',test:'Bài thử',times:1,thr:700,done:1}]}]};if(path.endsWith('/report')){reports++;if(reports===1)throw new ApiError(401,message);reported=true;return null;}throw new Error('Unexpected request: '+path);});
 await c.init();try{render(<MemoryRouter><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);await screen.findByRole('button',{name:'Báo giáo viên đã hoàn thành'});fireEvent.click(screen.getByRole('button',{name:'Lịch sử làm bài hôm nay'}));const dialog=screen.getByRole('dialog');const report=()=>within(dialog).getByRole('button',{name:'Báo giáo viên đã hoàn thành'});fireEvent.click(await within(dialog).findByRole('button',{name:'Báo giáo viên đã hoàn thành'}));const alert=await within(dialog).findByRole('alert');expect(alert.textContent).toBe(message);expect(dialog.contains(alert)).toBe(true);expect(c.view().today?.tasks[0].reported).toBe(false);fireEvent.click(report());await waitFor(()=>expect(c.view().today?.tasks[0].reported).toBe(true));expect(within(dialog).queryByRole('alert')).toBeNull();expect(within(dialog).getByText(/Đã báo giáo viên/)).toBeTruthy();}finally{c.stop();}
});

it('returns from graded review to the same active question and answers without starting or submitting another attempt',async()=>{
 const questions:any=[{id:'q1',qtype:'mc',required:true,body:'Câu đang làm một',options:[{i:0,text:'A',image:null},{i:1,text:'B',image:null}],rows:null},{id:'q2',qtype:'mc',required:true,body:'Câu đang làm hai',options:[{i:0,text:'C',image:null},{i:1,text:'D',image:null}],rows:null}],attempt:any={attemptId:'active',versionId:'v',status:'active',seed:42,topic:{id:'t',chude:'Thử',test:'Bài thử'},day:'2026-12-18',expiresAt:'2026-12-19T00:00:00+07:00',seq:0,answers:{},questions};const calls:string[]=[];
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path,method)=>{calls.push(method+' '+path);if(path.endsWith('/today'))return{day:attempt.day,topics:[],tasks:[],history:[{attemptId:'accepted',topicId:'t',score:1000,passed:true,chude:'Thử',test:'Bài thử',submittedAt:'2026-12-18T03:00:00Z',taskNo:1}]};if(path.endsWith('/start'))return structuredClone(attempt);if(path.endsWith('/accepted/review'))return{attemptId:'accepted',day:attempt.day,seed:42,topic:attempt.topic,questions,answers:{q1:[0],q2:[1]},grading:questions.map((q:any)=>({questionId:q.id,correct:[0],earned1000:0,max1000:500,rows:null})),result:{score:1000,max:1000}};throw Error('Unexpected '+path);});
 await c.init();try{render(<MemoryRouter initialEntries={['/hoc-sinh/lam-bai/t']}><StudyArea client={c}user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}}onLogout={()=>{}}/></MemoryRouter>);fireEvent.click(await screen.findByRole('button',{name:/Câu .*Câu đang làm hai/}));fireEvent.click(screen.getByRole('radio',{name:'D'}));const before=JSON.stringify(c.view().entries.t);fireEvent.click(screen.getByRole('button',{name:'Xem lại bài'}));await screen.findByText('Tổng điểm đạt: 1000/1000');fireEvent.click(screen.getByRole('button',{name:'Đóng chế độ Xem lại'}));expect(screen.getByRole('heading',{name:'Câu đang làm hai'})).toBeTruthy();expect((screen.getByRole('radio',{name:'D'})as HTMLInputElement).checked).toBe(true);expect(JSON.stringify(c.view().entries.t)).toBe(before);expect(calls.filter(path=>path.startsWith('POST'))).toEqual(['POST /api/student/topics/t/start']);expect(calls.filter(path=>path.endsWith('/accepted/review'))).toHaveLength(1);}finally{c.stop();}
});

it.each(['Bắt đầu lượt mới','Mở lại từ máy chủ'])('cancels %s confirmation when navigating Back instead of reviving the captured topic',async(action)=>{
 let navigate!:(to:number)=>void;function NavigationProbe(){const go=useNavigate();navigate=go;return null;}let starts=0;
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path)=>{if(path.endsWith('/today'))return{day:'2026-12-18',tasks:[],history:[],topics:[]};if(path.endsWith('/start')){starts++;throw Error('Chưa kết nối.');}throw Error('Unexpected '+path);});
 await c.init();try{render(<MemoryRouter initialEntries={['/','/hoc-sinh/lam-bai/t']}initialIndex={1}><NavigationProbe/><StudyArea client={c}user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}}onLogout={()=>{}}/></MemoryRouter>);fireEvent.click(await screen.findByRole('button',{name:action}));expect(screen.getByRole('alertdialog')).toBeTruthy();await act(async()=>navigate(-1));expect(await screen.findByRole('heading',{name:'Chọn bài test để bắt đầu'})).toBeTruthy();expect(screen.queryByRole('alertdialog')).toBeNull();await act(async()=>{});expect(starts).toBe(1);}finally{c.stop();}
});
it('uses actual assigned programs and filters tests without adding another student step',async()=>{let topics:any[]=[{id:'word',chude:'Basics',test:'Test Word',programId:'p-word',programTitle:'MOS Word'},{id:'excel',chude:'Basics',test:'Test Excel',programId:'p-excel',programTitle:'MOS Excel'}];const c=new StudyClient('s/program-pupil',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async()=>({day:'2026-12-24',grade:4,topics,tasks:[],history:[]}));await c.init();try{render(<MemoryRouter><StudyArea client={c}user={{id:'program-pupil',schoolId:'s',kind:'student',displayName:'Thử'}}onLogout={()=>{}}/></MemoryRouter>);await screen.findByRole('option',{name:/MOS Word/});fireEvent.change(screen.getByLabelText('Môn học'),{target:{value:'p-word'}});expect(screen.getByRole('option',{name:/Test Word/})).toBeTruthy();expect(screen.queryByRole('option',{name:/Test Excel/})).toBeNull();fireEvent.change(screen.getByLabelText('Bài test'),{target:{value:'word'}});topics=topics.filter(t=>t.id==='excel');await act(async()=>c.loadToday());expect(screen.getByLabelText('Môn học')).toHaveProperty('value','');expect(screen.getByRole('button',{name:'Mở bài làm'})).toHaveProperty('disabled',true);}finally{c.stop();}});
it('shows a one-click resume card for an in-progress draft and restores saved answers',async()=>{
 const attempt:any={attemptId:'a-resume',versionId:'v1',status:'active',seed:42,topic:{id:'t-resume',chude:'Chủ đề 1',test:'Đề 1'},day:'2026-12-30',expiresAt:'2026-12-31T00:00:00+07:00',seq:0,answers:{},questions:[{id:'q1',qtype:'mc',required:true,body:'Câu 1',image:null,rows:null,options:[{i:0,text:'Đáp án A',image:null},{i:1,text:'Đáp án B',image:null}]}]};
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path)=>{
  if(path.endsWith('/today'))return{day:'2026-12-30',topics:[{id:'t-resume',chude:'Chủ đề 1',test:'Đề 1'}],tasks:[],history:[]};
  if(path.endsWith('/start'))return structuredClone(attempt);
  return {ok:true};
 });
 await c.init();
 await c.open('t-resume');
 c.answer('t-resume','q1',[1]);
 try{
  render(<MemoryRouter initialEntries={['/']}><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);
  expect(await screen.findByText(/Bài đang làm dở:/)).toBeTruthy();
  expect(screen.getByText(/Đã trả lời 1\/1 câu/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Làm tiếp bài này'}));
  expect(await screen.findByRole('heading',{name:'Câu 1'})).toBeTruthy();
  expect((screen.getByRole('radio',{name:'Đáp án B'}) as HTMLInputElement).checked).toBe(true);
 }finally{
  c.stop();
 }
});

it('starts a new attempt instead of jumping back to the result screen after Chọn bài khác -> Mở bài làm',async()=>{
 let attemptNo=0,done=0;
 const questions:any=[{id:'q1',qtype:'mc',required:true,body:'Câu 1',image:null,rows:null,options:[{i:0,text:'Đáp án A',image:null},{i:1,text:'Đáp án B',image:null}]}];
 const c=new StudyClient('s/p',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async(path)=>{
  if(path.endsWith('/today'))return{day:'2026-12-31',grade:4,topics:[{id:'t-repeat',chude:'Chủ đề 1',test:'Đề lặp 2 lần'}],tasks:[{no:1,reported:false,items:[{topicId:'t-repeat',chude:'Chủ đề 1',test:'Đề lặp 2 lần',times:2,thr:700,done}]}],history:[]};
  if(path.endsWith('/start')){
   attemptNo++;
   return{attemptId:'att-'+attemptNo,versionId:'v1',status:'active',seed:42,taskNo:1,threshold:700,day:'2026-12-31',expiresAt:'2027-01-01T00:00:00+07:00',now:'2026-12-31T10:00:00+07:00',seq:0,answers:{},topic:{id:'t-repeat',chude:'Chủ đề 1',test:'Đề lặp 2 lần'},questions};
  }
  if(path.endsWith('/attempts')){
   done++;
   return{attemptId:'att-'+attemptNo,score:1000,max:1000,passed:true,threshold:700,submittedAt:'2026-12-31T10:01:00+07:00'};
  }
  return{ok:true};
 });
 await c.init();
 try{
  render(<MemoryRouter initialEntries={['/']}><StudyArea client={c} user={{id:'p',schoolId:'s',kind:'student',displayName:'Thử'}} onLogout={()=>{}}/></MemoryRouter>);
  await screen.findByRole('option',{name:/IC3 GS6 Spark/});
  fireEvent.change(screen.getByLabelText('Môn học'),{target:{value:'ic3'}});
  fireEvent.change(screen.getByLabelText('Bài test'),{target:{value:'t-repeat'}});
  fireEvent.click(screen.getByRole('button',{name:'Mở bài làm'}));

  expect(await screen.findByRole('heading',{name:'Câu 1'})).toBeTruthy();
  fireEvent.click(screen.getByRole('radio',{name:'Đáp án A'}));
  fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'NỘP BÀI'}));
  await screen.findByRole('status',{name:'Đã nộp bài thành công'});

  fireEvent.click(screen.getByRole('button',{name:'Chọn bài khác'}));
  expect(await screen.findByRole('heading',{name:'Chọn bài test để bắt đầu'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Mở bài làm'}));

  expect(await screen.findByRole('heading',{name:'Câu 1'})).toBeTruthy();
  expect(screen.queryByRole('status',{name:'Đã nộp bài thành công'})).toBeNull();
  expect((screen.getByRole('radio',{name:'Đáp án A'}) as HTMLInputElement).checked).toBe(false);
  expect(attemptNo).toBe(2);
 }finally{
  c.stop();
 }
});
