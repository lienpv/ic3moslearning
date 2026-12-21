// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup,act} from '@testing-library/react';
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
 fireEvent.click(screen.getByRole('button',{name:/Câu .*Ghép thiết bị/}));fireEvent.change(screen.getByRole('combobox',{name:'Dòng 1'}),{target:{value:'1'}});expect(screen.queryByRole('button',{name:'Nộp bài'})).toBeNull();fireEvent.change(screen.getByRole('combobox',{name:'Dòng 2'}),{target:{value:'0'}});expect(screen.getByRole('button',{name:'Nộp bài'})).toBeTruthy();expect((screen.getByRole('combobox',{name:'Dòng 1'})as HTMLSelectElement).value).toBe('1');expect(c.view().entries.t1.answers.grid).toEqual([1,0]);
});
it('restores drafts, keeps pending status after a lost response and shows a zero score only after server confirmation',async()=>{
 let fail=true;vi.spyOn(window,'confirm').mockReturnValue(true);const c=await client(async path=>{if(path.endsWith('/attempts')){if(fail)throw new ApiError(0,'offline');return {attemptId:'a1',score:0,max:1000,passed:null,threshold:null,submittedAt:'2026-12-17T10:01:00+07:00'};}},{mc:[1],grid:[1,0]});render(<QuizPage client={c} topicId="t1" machine="1" onClose={()=>{}} onFresh={()=>{}} onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:/Câu .*Chọn thiết bị/}));expect((screen.getByRole('radio',{name:'Bàn phím'}) as HTMLInputElement).checked).toBe(true);fireEvent.click(screen.getByRole('button',{name:'Nộp bài'}));await screen.findByText(/Bài đang chờ gửi, chưa nộp thành công/);expect(screen.queryByRole('status',{name:'Đã nộp bài thành công'})).toBeNull();await waitFor(()=>expect((screen.getByRole('button',{name:'Gửi lại'}) as HTMLButtonElement).disabled).toBe(false));fail=false;fireEvent.click(screen.getByRole('button',{name:'Gửi lại'}));await screen.findByRole('status',{name:'Đã nộp bài thành công'});expect(screen.getByText('0',{selector:'.study-score'})).toBeTruthy();await waitFor(()=>expect(c.view().jobs.a1.state).toBe('sent'));
});

it('offers direct recovery for terminal drafts without discarding the local answers',async()=>{
 const c=await client(async()=>{throw new ApiError(409,'conflict');},{mc:[1],grid:[1,0]});c.answer('t1','mc',[0]);await c.syncDraft('t1');const read=vi.fn();render(<QuizPage client={c} topicId="t1" machine="1" onClose={()=>{}} onFresh={()=>{}} onReadServer={read} onReauthenticate={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Đọc nháp máy chủ'}));expect(read).toHaveBeenCalledOnce();expect(c.view().entries.t1.answers.mc).toEqual([0]);
});