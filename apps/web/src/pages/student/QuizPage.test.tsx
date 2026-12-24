// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup,act,within} from '@testing-library/react';
import QuizPage from './QuizPage';
import {StudyClient,type StudyStore} from '../../lib/studyClient';
import {ApiError} from '../../lib/api';
import type {StudentAttempt} from '../../../../../packages/shared/src/quiz';
const clients:StudyClient[]=[];
const attempt:StudentAttempt={attemptId:'a1',versionId:'v1',status:'active',seed:42,day:'2026-12-17',now:'2026-12-17T10:00:00+07:00',expiresAt:'2026-12-18T00:00:00+07:00',answers:{},seq:0,topic:{id:'t1',chude:'Thử',test:'Bài thử'},questions:[{id:'mc',qtype:'mc',body:'Chọn thiết bị',required:true,image:null,rows:null,options:[{i:0,text:'Màn hình',image:null},{i:1,text:'Bàn phím',image:null}]},{id:'optional',qtype:'cb',body:'Câu tùy chọn',required:false,image:null,rows:null,options:[{i:0,text:'A',image:null},{i:1,text:'B',image:null}]},{id:'grid',qtype:'grid',body:'Ghép thiết bị',required:true,image:null,rows:[{i:0,text:'Dòng 1'},{i:1,text:'Dòng 2'}],options:[{i:0,text:'Cột A',image:null},{i:1,text:'Cột B',image:null}]}]};
afterEach(()=>{cleanup();for(const c of clients)c.stop();clients.length=0;vi.restoreAllMocks();});
async function client(send:(path:string,data:any)=>Promise<any>,answers:Record<string,unknown>={}){const store:StudyStore={async lock(){return()=>{};},async read(){return null;},async write(){}};const c=new StudyClient('school/A',store,async(path,_m,data)=>path.endsWith('/start')?structuredClone({...attempt,answers}):send(path,data));clients.push(c);await c.init();await c.open('t1');return c;}
it('sends original indices after shuffle, requires every mandatory grid row but allows a blank optional question',async()=>{
 const drafts:any[]=[];const c=await client(async(path,data)=>{if(path.includes('/drafts/'))drafts.push(data);});render(<QuizPage client={c} topicId="t1" machine="1" onClose={()=>{}} onFresh={()=>{}} onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:/Câu .*Chọn thiết bị/}));fireEvent.click(screen.getByRole('radio',{name:'Bàn phím'}));await act(async()=>c.syncDraft('t1'));expect(drafts.at(-1).answers.mc).toEqual([1]);expect(screen.queryByRole('button',{name:'Nộp bài'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Câu .*Ghép thiết bị/}));fireEvent.click(screen.getByRole('combobox',{name:'Dòng 1'}));fireEvent.click(screen.getByRole('option',{name:'Cột B'}));expect(screen.queryByRole('button',{name:'Nộp bài'})).toBeNull();fireEvent.click(screen.getByRole('combobox',{name:'Dòng 2'}));fireEvent.click(screen.getByRole('option',{name:'Cột A'}));expect(screen.getByRole('button',{name:'Nộp bài'})).toBeTruthy();expect(screen.getByRole('combobox',{name:'Dòng 1'}).textContent).toBe('Cột B');expect(c.view().entries.t1.answers.grid).toEqual([1,0]);
});
it('restores drafts, keeps pending status after a lost response and shows a zero score only after server confirmation',async()=>{
 let fail=true;const c=await client(async path=>{if(path.endsWith('/attempts')){if(fail)throw new ApiError(0,'offline');return {attemptId:'a1',score:0,max:1000,passed:null,threshold:null,submittedAt:'2026-12-17T10:01:00+07:00'};}},{mc:[1],grid:[1,0]});render(<QuizPage client={c} topicId="t1" machine="1" onClose={()=>{}} onFresh={()=>{}} onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:/Câu .*Chọn thiết bị/}));expect((screen.getByRole('radio',{name:'Bàn phím'}) as HTMLInputElement).checked).toBe(true);fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'NỘP BÀI'}));await screen.findByText(/Bài đang chờ gửi, chưa nộp thành công/);expect(screen.queryByRole('status',{name:'Đã nộp bài thành công'})).toBeNull();await waitFor(()=>expect((screen.getByRole('button',{name:'Gửi lại'}) as HTMLButtonElement).disabled).toBe(false));fail=false;fireEvent.click(screen.getByRole('button',{name:'Gửi lại'}));await screen.findByRole('status',{name:'Đã nộp bài thành công'});expect(screen.getByText('0',{selector:'.study-score'})).toBeTruthy();await waitFor(()=>expect(c.view().jobs.a1.state).toBe('sent'));
});

it('offers direct recovery for terminal drafts without discarding the local answers',async()=>{
 const c=await client(async()=>{throw new ApiError(409,'conflict');},{mc:[1],grid:[1,0]});c.answer('t1','mc',[0]);await c.syncDraft('t1');const read=vi.fn();render(<QuizPage client={c} topicId="t1" machine="1" onClose={()=>{}} onFresh={()=>{}} onReadServer={read} onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Đọc nháp máy chủ'}));expect(read).toHaveBeenCalledOnce();expect(c.view().entries.t1.answers.mc).toEqual([0]);
});
async function frozenContext(todayDay:string){const c=new StudyClient('school/A',{lock:async()=>()=>{},read:async()=>null,write:async()=>{}},async path=>{if(path.endsWith('/today'))return{day:todayDay,topics:[],history:[],tasks:[{no:1,reported:false,items:[{topicId:'t1',chude:'Thử',test:'Bài thử',times:1,thr:900,done:0}]}]};if(path.endsWith('/start'))return structuredClone({...attempt,taskNo:1,threshold:700,answers:{mc:[1],grid:[1,0]}});if(path.endsWith('/attempts'))return{attemptId:'a1',score:1000,max:1000,threshold:700,passed:true,submittedAt:'2026-12-17T10:01:00+07:00'};});clients.push(c);await c.init();await c.loadToday();await c.open('t1');return c;}
it('shows the frozen attempt threshold after the teacher edits the current assignment',async()=>{const c=await frozenContext(attempt.day);render(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}/>);expect(document.querySelector('.study-mode')?.textContent).toContain('(từ 700 điểm)');expect(c.view().today?.tasks[0].items[0].thr).toBe(900);});
it('does not associate another day progress with an old saved result using the same task number',async()=>{const c=await frozenContext('2026-12-18');await c.submit('t1','');render(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}/>);expect(screen.getByRole('status',{name:'Đã nộp bài thành công'})).toBeTruthy();expect(screen.queryByText(/Test này: đã đạt/)).toBeNull();expect(c.view().today?.tasks[0].no).toBe(1);});

it('uses an in-app confirmation; cancel and unmount never submit or change answers',async()=>{
 const post=vi.fn(async()=>({attemptId:'a1',score:1000})),native=vi.spyOn(window,'confirm');const c=await client(async path=>path.endsWith('/attempts')?post():null,{mc:[1],grid:[1,0]});const view=render(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));const dialog=screen.getByRole('alertdialog');expect(post).not.toHaveBeenCalled();expect(native).not.toHaveBeenCalled();fireEvent.click(within(dialog).getByRole('button',{name:'QUAY LẠI BÀI LÀM'}));await waitFor(()=>expect(screen.queryByRole('alertdialog')).toBeNull());expect(post).not.toHaveBeenCalled();expect(c.view().entries.t1.answers.mc).toEqual([1]);
 fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));fireEvent(screen.getByRole('alertdialog'),new Event('cancel',{bubbles:true,cancelable:true}));await waitFor(()=>expect(screen.queryByRole('alertdialog')).toBeNull());expect(post).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));view.unmount();await act(async()=>{});expect(post).not.toHaveBeenCalled();
});
it('offers report directly on the accepted result only after every task item is complete',async()=>{
 const c=await frozenContext(attempt.day);await c.submit('t1','');const report=vi.fn(async()=>{}),review=vi.fn();let today:any=c.view().today!;today.tasks[0].items[0].done=1;
 (c as any).state.today=today;const view=render(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}onReport={report}onReview={review}/>);
 fireEvent.click(screen.getByRole('button',{name:'Xem lại bài làm'}));expect(review).toHaveBeenCalledWith('a1');fireEvent.click(screen.getByRole('button',{name:'Báo giáo viên đã hoàn thành'}));await waitFor(()=>expect(report).toHaveBeenCalledWith(1));expect(screen.queryByText(/Đã báo giáo viên/)).toBeNull();
 today.tasks[0].reported=true;view.rerender(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}onReport={report}onReview={review}/>);expect(screen.getByText(/Đã báo giáo viên/)).toBeTruthy();
 today.tasks[0].reported=false;today.tasks[0].items.push({...today.tasks[0].items[0],topicId:'other',done:0});view.rerender(<QuizPage client={c}topicId="t1"machine=""onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}onReport={report}onReview={review}/>);expect(screen.queryByRole('button',{name:'Báo giáo viên đã hoàn thành'})).toBeNull();
});

it('places the completion tick inside the outline circle and removes it when cleared',async()=>{
 const c=await client(async()=>({}));
 render(<QuizPage client={c}topicId="t1"machine="0"onClose={()=>{}}onFresh={()=>{}}onReauthenticate={()=>{}}/>);
 const question=()=>screen.getByRole('button',{name:/Câu .*Câu tùy chọn/});
 fireEvent.click(question());
 expect(question().querySelector('span')?.textContent).not.toBe('✓');
 fireEvent.click(screen.getByRole('checkbox',{name:'A'}));
 expect(question().querySelector('span')?.textContent).toBe('✓');
 expect(question().querySelector('small')).toBeNull();
 fireEvent.click(screen.getByRole('checkbox',{name:'A'}));
 expect(question().querySelector('span')?.textContent).not.toBe('✓');
 await act(async()=>c.syncDraft('t1'));
 expect(screen.getByText('Tự động lưu')).toBeTruthy();
});
it('offers the existing fresh-attempt action when a queued submission refers to removed history',async()=>{const c=await client(async path=>{if(path.endsWith('/attempts'))throw new ApiError(404,'Not found');},{mc:[0],grid:[0,1]});await c.submit('t1','1');const fresh=vi.fn();render(<QuizPage client={c}topicId="t1"machine="1"onClose={()=>{}}onFresh={fresh}onReauthenticate={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:'Bắt đầu lượt mới'}));expect(fresh).toHaveBeenCalledTimes(1);expect(c.view().jobs.a1.payload.answers).toEqual({mc:[0],grid:[0,1]});});
