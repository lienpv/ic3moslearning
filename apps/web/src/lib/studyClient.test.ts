import {afterEach,it,expect,vi} from 'vitest';
import {StudyClient,pruneStudyState,type StudyState,type StudyStore} from './studyClient';
import {ApiError} from './api';
import type {StudentAttempt} from '../../../../packages/shared/src/quiz';
import type {StudentToday} from '../../../../packages/shared/src/tasks';
const attempt:StudentAttempt={attemptId:'attempt1',versionId:'v1',status:'active',seed:42,day:'2026-12-17',expiresAt:'2026-12-18T00:00:00+07:00',now:'2026-12-17T10:00:00+07:00',seq:0,topic:{id:'t1',chude:'Thử',test:'Bài 1'},answers:{},questions:[{id:'q1',qtype:'mc',body:'Câu 1',required:true,image:null,options:[{i:0,text:'A',image:null},{i:1,text:'B',image:null}],rows:null}]};
function memory(){const records=new Map<string,StudyState>();const store:StudyStore={async lock(){return()=>{};},async read(k){return structuredClone(records.get(k)||null);},async write(k,v){records.set(k,structuredClone(v));}};return {store,records};}
function deferred<T>(){let resolve!:(value:T)=>void,reject!:(reason?:unknown)=>void;const promise=new Promise<T>((res,rej)=>{resolve=res;reject=rej;});return {promise,resolve,reject};}
function today(day:string,done:number,reported:boolean):StudentToday{return {day,className:'4.2',grade:4,topics:[{id:'t1',chude:'Thử',test:'Bài thử'}],tasks:[{no:1,reported,items:[{topicId:'t1',chude:'Thử',test:'Bài thử',times:1,thr:700,done}]}],history:[]};}
const result={attemptId:'attempt1',score:1000,max:1000 as const,passed:null,threshold:null,submittedAt:'2026-12-17T10:01:00+07:00'};
afterEach(()=>vi.useRealTimers());
it('stores selections immediately, coalesces draft writes and never acknowledges a newer in-flight change',async()=>{
 vi.useFakeTimers();const m=memory(),drafts:{seq:number;answers:Record<string,unknown>}[]=[];let release:()=>void=()=>{};
 const client=new StudyClient('school/student',m.store,async(path,_method,data)=>{if(path.endsWith('/start'))return structuredClone(attempt);drafts.push(data);if(drafts.length===1)await new Promise<void>(r=>release=r);});await client.init();await client.open('t1');
 client.answer('t1','q1',[1]);await client.persisted();expect(m.records.get('school/student')!.entries.t1.answers).toEqual({q1:[1]});expect(drafts).toHaveLength(0);
 await vi.advanceTimersByTimeAsync(44000);expect(drafts).toHaveLength(0);await vi.advanceTimersByTimeAsync(1000);expect(drafts).toHaveLength(1);client.answer('t1','q1',[0]);release();await Promise.resolve();await Promise.resolve();await vi.advanceTimersByTimeAsync(45000);expect(drafts.at(-1)!.answers).toEqual({q1:[0]});expect(drafts[0].seq).toBeLessThan(drafts.at(-1)!.seq);await client.persisted();client.stop();
});
it('persists one frozen submission before send, restores it on reload and retries the same payload after midnight',async()=>{
 const m=memory(),sent:unknown[]=[];const first=new StudyClient('school/A',m.store,async(path,_method,data)=>{if(path.endsWith('/start'))return structuredClone(attempt);if(path.endsWith('/attempts')){sent.push(data);throw new ApiError(0,'offline');}});await first.init();await first.open('t1');first.answer('t1','q1',[1]);await first.submit('t1','PC01');await first.submit('t1','PC01');expect(Object.keys(first.view().jobs)).toHaveLength(1);expect(first.view().jobs.attempt1.state).toBe('pending');first.stop();
 const restored=new StudyClient('school/A',m.store,async(_path,_method,data)=>{sent.push(data);return result;});await restored.init();await restored.flush();expect(restored.view().jobs.attempt1.result?.score).toBe(1000);expect(sent.every(v=>JSON.stringify(v)===JSON.stringify(sent[0]))).toBe(true);restored.stop();
});
it('retains 401 and 410 payloads, stops expired retries and never sends another student’s queue',async()=>{
 const m=memory();let status=401,calls=0;const transport=async(path:string)=>{if(path.endsWith('/start'))return structuredClone(attempt);if(path.endsWith('/attempts')){calls++;throw new ApiError(status,'rejected');}};
 const a=new StudyClient('school/A',m.store,transport);await a.init();await a.open('t1');a.answer('t1','q1',[1]);await a.submit('t1','');expect(a.view().jobs.attempt1.state).toBe('auth');await a.flush();expect(calls).toBe(1);a.stop();
 const b=new StudyClient('school/B',m.store,transport);await b.init();await b.flush();expect(calls).toBe(1);expect(Object.keys(b.view().jobs)).toHaveLength(0);b.stop();
 status=410;const again=new StudyClient('school/A',m.store,transport);await again.init();await again.flush();expect(again.view().jobs.attempt1.state).toBe('expired');expect(again.view().jobs.attempt1.payload.answers).toEqual({q1:[1]});await again.flush();expect(calls).toBe(2);again.stop();
});
it('requires complete mandatory answers and keeps a rejected payload while allowing correction',async()=>{
 const m=memory();const client=new StudyClient('school/A',m.store,async path=>{if(path.endsWith('/start'))return structuredClone(attempt);if(path.endsWith('/attempts'))throw new ApiError(400,'missing');});await client.init();await client.open('t1');await expect(client.submit('t1','')).rejects.toThrow();client.answer('t1','q1',[0]);await client.submit('t1','');expect(client.view().jobs.attempt1.state).toBe('rejected');expect(client.view().jobs.attempt1.payload.answers).toEqual({q1:[0]});client.answer('t1','q1',[1]);expect(client.view().entries.t1.answers).toEqual({q1:[1]});client.stop();
});
it('reuses the start request after a lost response and detects a conflicting newer server draft',async()=>{
 const m=memory(),ids:string[]=[];let fail=true,server=structuredClone(attempt);const client=new StudyClient('school/A',m.store,async(_p,_m,data)=>{ids.push(data.requestId);if(fail){fail=false;throw new ApiError(0,'lost');}return server;});await client.init();await expect(client.open('t1',true)).rejects.toThrow();await client.open('t1',true);expect(ids[0]).toBe(ids[1]);client.answer('t1','q1',[1]);server={...server,seq:9,answers:{q1:[0]}};await expect(client.open('t1')).rejects.toThrow(/khác|mới hơn/);expect(client.view().entries.t1.answers).toEqual({q1:[1]});client.stop();
});
it('does not release the tab lock until local writes finish and tracks dirty drafts independently of sent work',async()=>{
 const m=memory();let released=false,releaseWrite:()=>void=()=>{},entered:()=>void=()=>{};const writing=new Promise<void>(r=>entered=r),original=m.store.write;m.store.lock=async()=>()=>{released=true;};const client=new StudyClient('school/A',m.store,async()=>structuredClone(attempt));await client.init();await client.open('t1');
 m.store.write=async(k,v)=>{entered();await new Promise<void>(r=>releaseWrite=r);await original(k,v);};client.answer('t1','q1',[1]);await writing;client.stop();expect(released).toBe(false);releaseWrite();await client.persisted();await Promise.resolve();expect(released).toBe(true);
});
it('locks an expired draft after a server 410 while retaining its selected answers',async()=>{const m=memory();const client=new StudyClient('school/A',m.store,async(path)=>{if(path.endsWith('/start'))return structuredClone(attempt);throw new ApiError(410,'expired');});await client.init();await client.open('t1');client.answer('t1','q1',[1]);await client.syncDraft('t1');expect(client.locked('t1')).toBe(true);expect(client.view().entries.t1.answers).toEqual({q1:[1]});client.stop();});
it('retries durable queue storage after a temporary write failure before sending the recovered payload',async()=>{const m=memory();let fail=false,sends=0;const original=m.store.write;m.store.write=async(k,v)=>{if(fail)throw Error('quota');await original(k,v);};const client=new StudyClient('school/A',m.store,async path=>{if(path.endsWith('/start'))return structuredClone(attempt);sends++;return result;});await client.init();await client.open('t1');client.answer('t1','q1',[1]);await client.persisted();fail=true;await expect(client.submit('t1','1')).rejects.toThrow('quota');expect(sends).toBe(0);fail=false;await client.flush();expect(sends).toBe(1);expect(client.view().jobs.attempt1.result?.score).toBe(1000);client.stop();});
it('does not silently turn a new-attempt choice into a pending resume after an unknown start response',async()=>{const m=memory(),requests:any[]=[];let fail=true;const client=new StudyClient('school/A',m.store,async(_p,_m,data)=>{requests.push(data);if(fail){fail=false;throw new ApiError(503,'busy');}return structuredClone({...attempt,answers:{q1:[1]}});});await client.init();await expect(client.open('t1')).rejects.toThrow();await expect(client.open('t1',true)).rejects.toThrow(/yêu cầu|lượt cũ/);expect(requests).toHaveLength(1);await client.open('t1');expect(requests[1].requestId).toBe(requests[0].requestId);client.stop();});

it('keeps the exact public snapshot of an expired queued attempt after starting a fresh attempt',async()=>{
 const m=memory();let number=1;const c=new StudyClient('school/A',m.store,async path=>{if(path.endsWith('/start'))return structuredClone({...attempt,attemptId:'attempt'+number});throw new ApiError(410,'expired');});await c.init();await c.open('t1');c.answer('t1','q1',[1]);await c.submit('t1','');number=2;await c.open('t1',true);
 expect(c.view().entries.t1.attempt.attemptId).toBe('attempt2');expect(c.view().entries.t1.answers).toEqual({});expect(c.view().jobs.attempt1.attempt?.attemptId).toBe('attempt1');expect(c.view().jobs.attempt1.payload.answers).toEqual({q1:[1]});c.stop();
});
it('caches current-day progress by owner and only confirms reporting after a server acknowledgement',async()=>{
 const m=memory();let fail=false,reported=false;const c=new StudyClient('school/A',m.store,async(path)=>{if(path.endsWith('/report')){if(fail)throw new ApiError(0,'offline');reported=true;return null;}if(fail)throw new ApiError(0,'offline');return {day:'2026-12-18',topics:[],tasks:[{no:1,reported,items:[{topicId:'t1',chude:'Thử',test:'Bài thử',times:1,thr:900,done:1}]}],history:[]};});await c.init();await c.loadToday();expect(c.view().today?.tasks[0].reported).toBe(false);fail=true;await expect(c.reportTask(1,'12')).rejects.toThrow();expect(c.view().today?.tasks[0].reported).toBe(false);expect((await c.loadToday()).day).toBe('2026-12-18');fail=false;await c.reportTask(1,'12');expect(c.view().today?.tasks[0].reported).toBe(true);c.stop();
});
it('does not let an older today response overwrite progress after a report acknowledgement',async()=>{
 const m=memory(),stale=deferred<StudentToday>();let reads=0;
 const c=new StudyClient('school/A',m.store,async(path)=>{
  if(path.endsWith('/report'))return null;
  reads++;
  if(reads===1)return today('2026-12-18',0,false);
  if(reads===2)return stale.promise;
  return today('2026-12-18',1,true);
 });
 await c.init();await c.loadToday();const oldLoad=c.loadToday();await c.reportTask(1,'12');stale.resolve(today('2026-12-18',0,false));await oldLoad;
 expect(c.view().today?.tasks[0]).toMatchObject({no:1,reported:true,items:[{done:1}]});
 await c.persisted();expect(m.records.get('school/A')?.today?.tasks[0]).toMatchObject({reported:true,items:[{done:1}]});c.stop();
});
it('does not apply a prior-day report acknowledgement to the same task number on a new day',async()=>{
 const m=memory(),ack=deferred<null>();let reads=0;let payload:unknown;
 const c=new StudyClient('school/A',m.store,async(path,_method,data)=>{
  if(path.endsWith('/report')){payload=data;return ack.promise;}
  reads++;if(reads===1)return today('2026-12-18',0,false);if(reads===2)return today('2026-12-19',1,false);throw new ApiError(0,'offline');
 });
 await c.init();await c.loadToday();const reporting=c.reportTask(1,'12');await c.loadToday();ack.resolve(null);await reporting;
 expect(payload).toEqual({machine:'12',expectedDay:'2026-12-18'});
 expect(c.view().today?.day).toBe('2026-12-19');expect(c.view().today?.tasks[0].reported).toBe(false);
 await c.persisted();expect(m.records.get('school/A')?.today?.tasks[0].reported).toBe(false);c.stop();
});
it('loads one accepted review without persisting its keys or mutating local work, and refuses after stop',async()=>{
 const m=memory(),review={attemptId:'attempt1',answers:{q1:[1]},grading:[{questionId:'q1',correct:[0]}]},calls:any[]=[];const client=new StudyClient('school/A',m.store,async(path,method,data)=>{calls.push({path,method,data});return review;});await client.init();const before=JSON.stringify(client.view());expect(await client.loadReview('attempt1')).toEqual(review);expect(calls).toEqual([{path:'/api/student/attempts/attempt1/review',method:'GET',data:{}}]);expect(JSON.stringify(client.view())).toBe(before);expect(m.records.size).toBe(0);client.stop();await expect(client.loadReview('attempt1')).rejects.toThrow(/đóng/);expect(calls).toHaveLength(1);
});
it('caches private image blobs per owner and version and reloads them offline',async()=>{
 const m=memory(),path='teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64),transport=vi.fn(async()=>({url:'https://storage.example/signed'}));
 const fetchMock=vi.fn(async()=>new Response(new Blob(['image'],{type:'image/png'}),{status:200}));
 vi.stubGlobal('fetch',fetchMock);
 const first=new StudyClient('school/A',m.store,transport);await first.init();
 const firstUrl=await first.loadImage(path,'version-1');await first.persisted();
 expect(firstUrl).toMatch(/^blob:/);expect(transport).toHaveBeenCalledTimes(1);expect(fetchMock).toHaveBeenCalledWith('https://storage.example/signed',expect.objectContaining({credentials:'omit',cache:'no-store',redirect:'error'}));first.stop();
 const offline=new StudyClient('school/A',m.store,async()=>{throw new Error('offline');});await offline.init();
 expect(await offline.loadImage(path,'version-1')).toMatch(/^blob:/);expect(offline.view().media?.['school/A|version-1|'+path]?.owner).toBe('school/A');offline.stop();
 const otherVersion=new StudyClient('school/A',m.store,transport);await otherVersion.init();await otherVersion.loadImage(path,'version-2');
 expect(transport).toHaveBeenCalledTimes(2);otherVersion.stop();
 const otherOwner=new StudyClient('school/B',m.store,transport);await otherOwner.init();expect(otherOwner.view().media).toEqual({});otherOwner.stop();
 vi.unstubAllGlobals();
});
it('rejects invalid private image paths before making a request',async()=>{
 const m=memory(),transport=vi.fn();const client=new StudyClient('school/A',m.store,transport);await client.init();
 await expect(client.loadImage('https://example.test/image.png','version-1')).rejects.toThrow(/đường dẫn/i);
 expect(transport).not.toHaveBeenCalled();client.stop();
});
it('retains program metadata from today through offline restoration',async()=>{const m=memory(),payload={...today('2026-12-24',0,false),topics:[{id:'t1',chude:'Thử',test:'Bài thử',programId:'program-word',programTitle:'MOS Word'}]};const client=new StudyClient('school/program-pupil',m.store,async()=>payload);await client.init();await client.loadToday();expect(client.view().topics?.[0]).toMatchObject({programId:'program-word',programTitle:'MOS Word'});client.stop();const offline=new StudyClient('school/program-pupil',m.store,async()=>{throw new ApiError(0,'offline');});await offline.init();await offline.loadToday();expect(offline.view().topics?.[0]).toMatchObject({programId:'program-word',programTitle:'MOS Word'});offline.stop();});
it('treats a purged queued attempt as terminal and allows a fresh attempt without losing its local answers',async()=>{const m=memory();let number=1,calls=0;const transport=async(path:string)=>{if(path.endsWith('/start'))return structuredClone({...attempt,attemptId:'attempt'+number});if(path.endsWith('/attempts')){calls++;throw new ApiError(404,'Not found');}};const c=new StudyClient('school/A',m.store,transport);await c.init();await c.open('t1');c.answer('t1','q1',[1]);await c.submit('t1','1');expect(c.view().jobs.attempt1.state).toBe('removed');expect(c.locked('t1')).toBe(true);await c.flush();expect(calls).toBe(1);c.stop();const restored=new StudyClient('school/A',m.store,transport);await restored.init();expect((await restored.open('t1')).attemptId).toBe('attempt1');number=2;await restored.open('t1',true);expect(restored.view().entries.t1.attempt.attemptId).toBe('attempt2');expect(restored.view().entries.t1.answers).toEqual({});expect(restored.view().jobs.attempt1.payload.answers).toEqual({q1:[1]});expect(restored.view().jobs.attempt1.attempt?.questions).toEqual(attempt.questions);restored.stop();});
it('locks a draft whose server attempt was removed and keeps the old answers when starting fresh',async()=>{const m=memory();let number=1;const c=new StudyClient('school/A',m.store,async path=>{if(path.endsWith('/start'))return structuredClone({...attempt,attemptId:'attempt'+number});throw new ApiError(404,'Not found');});await c.init();await c.open('t1');c.answer('t1','q1',[1]);await c.syncDraft('t1');expect(c.view().entries.t1.terminal).toBe('removed');expect(c.locked('t1')).toBe(true);number=2;await c.open('t1',true);expect(c.view().entries.t1.answers).toEqual({});expect(c.view().archives).toContainEqual(expect.objectContaining({answers:{q1:[1]}}));c.stop();});

it('prunes old sent jobs, finished entries, excess archives, and stale unused media while keeping pending/dirty work',()=>{
 const now=Date.UTC(2026,11,30,5,0,0);
 const eightDaysAgo=now-8*24*60*60*1000;
 const fifteenDaysAgo=now-15*24*60*60*1000;
 const state:StudyState={
  owner:'school/A',
  today:{day:'2026-12-30',className:'4.1',grade:4,topics:[],tasks:[],history:[]},
  starts:{},
  archives:Array.from({length:25},(_,i)=>({i})),
  entries:{
   oldClean:{attempt:{...attempt,attemptId:'old-sent',versionId:'v-old'},answers:{q1:[1]},seq:1,ack:1,flags:[],updatedAt:eightDaysAgo},
   dirty:{attempt:{...attempt,attemptId:'dirty-1',versionId:'v-dirty'},answers:{q1:[0]},seq:2,ack:1,flags:[],updatedAt:eightDaysAgo}
  },
  jobs:{
   'old-sent':{payload:{attemptId:'old-sent',topicId:'t1',answers:{q1:[1]},machine:'1'},day:'2026-12-22',expiresAt:'2026-12-23T00:00:00+07:00',title:'Old',state:'sent',updatedAt:eightDaysAgo},
   'pending-old':{payload:{attemptId:'pending-old',topicId:'t2',answers:{q1:[1]},machine:'1'},day:'2026-12-20',expiresAt:'2026-12-21T00:00:00+07:00',title:'Pending',state:'pending',updatedAt:eightDaysAgo},
   'today-sent':{payload:{attemptId:'today-sent',topicId:'t3',answers:{q1:[1]},machine:'1'},day:'2026-12-30',expiresAt:'2026-12-31T00:00:00+07:00',title:'Today',state:'sent',updatedAt:eightDaysAgo}
  },
  media:{
   'school/A|v-old|p1':{owner:'school/A',path:'p1',versionId:'v-old',blob:new Blob(['a'],{type:'image/png'}),createdAt:fifteenDaysAgo},
   'school/A|v-dirty|p2':{owner:'school/A',path:'p2',versionId:'v-dirty',blob:new Blob(['b'],{type:'image/png'}),createdAt:fifteenDaysAgo}
  }
 };
 const result=pruneStudyState(state,now);
 expect(result.changed).toBe(true);
 expect(state.jobs['old-sent']).toBeUndefined();
 expect(state.jobs['pending-old']).toBeDefined();
 expect(state.jobs['today-sent']).toBeDefined();
 expect(state.entries.oldClean).toBeUndefined();
 expect(state.entries.dirty).toBeDefined();
 expect(state.archives).toHaveLength(20);
 expect(state.media?.['school/A|v-old|p1']).toBeUndefined();
 expect(state.media?.['school/A|v-dirty|p2']).toBeDefined();
});

it('clears the transient local-save error banner once a subsequent persist succeeds',async()=>{
 const m=memory();let fail=true;const original=m.store.write;
 m.store.write=async(k,v)=>{if(fail)throw Error('temporary');await original(k,v);};
 const c=new StudyClient('school/A',m.store,async()=>structuredClone(attempt));
 await c.init();await c.open('t1').catch(()=>{});
 expect(c.error).toContain('Chưa lưu được bài trên máy');
 fail=false;await c.open('t1');await c.persisted();
 expect(c.error).toBe('');
 c.stop();
});

it('syncs drafts to the server even when local storage fails and restores them after re-login',async()=>{
 const m=memory();
 const serverDrafts=new Map<string,{seq:number;answers:Record<string,unknown>}>();
 const originalWrite=m.store.write;
 let failLocal=false;
 m.store.write=async(k,v)=>{if(failLocal)throw Error('IDBDatabase closing');await originalWrite(k,v);};
 const transport=async(path:string,method:string,data:any)=>{
  if(path.endsWith('/start')){
   const saved=serverDrafts.get('t1');
   return structuredClone({...attempt,seq:saved?.seq??0,answers:saved?.answers??{}});
  }
  if(method==='PUT'&&path.includes('/drafts/')){
   serverDrafts.set('t1',{seq:data.seq,answers:structuredClone(data.answers)});
   return {ok:true};
  }
  return {ok:true};
 };
 const first=new StudyClient('school/A',m.store,transport);
 await first.init();await first.open('t1');
 failLocal=true;
 first.answer('t1','q1',[1]);
 await first.syncDraft('t1');
 expect(serverDrafts.get('t1')).toEqual({seq:1,answers:{q1:[1]}});
 expect(first.view().entries.t1.ack).toBe(1);
 expect(first.localSaveFailed).toBe(true);
 first.stop();

 const empty=memory();
 const restored=new StudyClient('school/A',empty.store,transport);
 await restored.init();
 const reopened=await restored.open('t1');
 expect(reopened.answers).toEqual({q1:[1]});
 expect(restored.view().entries.t1.answers).toEqual({q1:[1]});
 restored.stop();
});

it('returns only dirty unlocked drafts for keepalive flush',async()=>{
 const m=memory();
 const client=new StudyClient('school/A',m.store,async(path)=>{
  if(path.endsWith('/start'))return structuredClone(attempt);
  return {ok:true};
 });
 await client.init();await client.open('t1');
 expect(client.pendingDraftsForKeepalive()).toEqual([]);
 client.answer('t1','q1',[1]);
 expect(client.pendingDraftsForKeepalive()).toEqual([{topic:'t1',attemptId:'attempt1',seq:1,answers:{q1:[1]}}]);
 await client.syncDraft('t1');
 expect(client.pendingDraftsForKeepalive()).toEqual([]);
 client.stop();
});

it('accelerates draft sync to 5 seconds when local storage fails',async()=>{
 vi.useFakeTimers();
 const m=memory(),drafts:{seq:number;answers:Record<string,unknown>}[]=[];
 const originalWrite=m.store.write;
 let failLocal=false;
 m.store.write=async(k,v)=>{if(failLocal)throw Error('IDBDatabase closing');await originalWrite(k,v);};
 const client=new StudyClient('school/A',m.store,async(path,_method,data)=>{
  if(path.endsWith('/start'))return structuredClone(attempt);
  drafts.push(data);
  return {ok:true};
 });
 await client.init();await client.open('t1');
 failLocal=true;
 client.answer('t1','q1',[1]);
 await client.persisted().catch(()=>{});
 expect(client.localSaveFailed).toBe(true);
 expect(drafts).toHaveLength(0);
 await vi.advanceTimersByTimeAsync(4999);
 expect(drafts).toHaveLength(0);
 await vi.advanceTimersByTimeAsync(1);
 expect(drafts).toHaveLength(1);
 expect(drafts[0].answers).toEqual({q1:[1]});
 client.stop();
});

it('starts a new attempt when reopening a topic whose previous attempt is already sent (even with unsynced draft seq)',async()=>{
 const m=memory();let n=0;let startCalls=0;
 const client=new StudyClient('school/A',m.store,async(path)=>{
  if(path.endsWith('/start')){
   startCalls++;n++;
   return structuredClone({...attempt,attemptId:'attempt'+n,seq:0,answers:{}});
  }
  if(path.endsWith('/attempts')){
   return {...result,attemptId:'attempt'+n};
  }
  return {ok:true};
 });
 await client.init();
 await client.open('t1');
 // Answer without syncing draft so seq (1) > ack (0)
 client.answer('t1','q1',[1]);
 expect(client.view().entries.t1.seq).toBeGreaterThan(client.view().entries.t1.ack);
 await client.submit('t1','PC01');
 expect(client.view().jobs.attempt1.state).toBe('sent');
 expect(startCalls).toBe(1);

 // Reopen without fresh=true (exact flow when student clicks "Chọn bài khác" -> "Mở bài làm")
 const second=await client.open('t1');
 expect(startCalls).toBe(2);
 expect(second.attemptId).toBe('attempt2');
 expect(client.view().entries.t1.attempt.attemptId).toBe('attempt2');
 expect(client.view().entries.t1.answers).toEqual({});
 expect(client.view().jobs.attempt1.state).toBe('sent');
 client.stop();
});
