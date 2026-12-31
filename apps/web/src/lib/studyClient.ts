import type {StudentToday} from '../../../../packages/shared/src/tasks';
import type {StudentAttempt,SubmissionResult,StudentReview} from '../../../../packages/shared/src/quiz';
import {validateStudentAnswers} from '../../../../packages/shared/src';
import {ApiError} from './api';
import {evictMediaCache,mediaCacheKey,normalizeMediaCache} from './mediaCache';
export interface LocalAttempt{attempt:StudentAttempt;answers:Record<string,unknown>;seq:number;ack:number;flags:string[];terminal?:'expired'|'conflict'|'removed'|'cancelled';updatedAt?:number;startedAt?:number}
export interface SubmissionPayload{attemptId:string;topicId:string;answers:Record<string,unknown>;machine:string}
export interface SubmissionJob{attempt?:StudentAttempt;payload:SubmissionPayload;day:string;expiresAt:string;title:string;state:'pending'|'auth'|'expired'|'removed'|'cancelled'|'rejected'|'sent';error?:string;result?:SubmissionResult;updatedAt?:number}
export interface StudentTopic{id:string;chude:string;test:string;programId?:string;programTitle?:string}
export interface CachedStudyImage{owner:string;path:string;versionId:string;blob:Blob;createdAt:number}
export interface StudyState{owner:string;entries:Record<string,LocalAttempt>;jobs:Record<string,SubmissionJob>;starts:Record<string,{requestId:string;fresh:boolean}>;archives:unknown[];today?:StudentToday;topics?:StudentTopic[];machine?:string;media?:Record<string,CachedStudyImage>;lastActiveAt?:number}
export interface StudyStore{lock(owner:string):Promise<()=>void>;read(owner:string):Promise<StudyState|null>;write(owner:string,state:StudyState):Promise<void>;cleanup?(currentOwner:string,now?:number):Promise<void>}
const SENT_JOB_MAX_AGE_MS=7*24*60*60*1000;
const LEGACY_SENT_JOB_MAX_AGE_MS=14*24*60*60*1000;
const FINISHED_ENTRY_MAX_AGE_MS=7*24*60*60*1000;
const MAX_ARCHIVES=20;
const STALE_MEDIA_MAX_AGE_MS=14*24*60*60*1000;
export function pruneStudyState(state:StudyState,now=Date.now()):{state:StudyState;changed:boolean}{
 let changed=false;
 const todayDay=state.today?.day;
 const protectedJobAttemptIds=new Set<string>();
 for(const [id,job] of Object.entries(state.jobs)){
  if(job.state==='pending'||job.state==='auth'||job.state==='rejected'){
   protectedJobAttemptIds.add(job.payload.attemptId);
   continue;
  }
  if(todayDay&&job.day===todayDay)continue;
  if(job.state==='sent'){
   if(typeof job.updatedAt==='number'){
    if(now-job.updatedAt>SENT_JOB_MAX_AGE_MS){delete state.jobs[id];changed=true;}
   }else{
    const parsed=Date.parse(job.result?.submittedAt||job.expiresAt);
    if(Number.isFinite(parsed)&&now-parsed>LEGACY_SENT_JOB_MAX_AGE_MS){delete state.jobs[id];changed=true;}
   }
  }else if(job.state==='expired'||job.state==='removed'||job.state==='cancelled'){
   if(typeof job.updatedAt==='number'&&now-job.updatedAt>SENT_JOB_MAX_AGE_MS){delete state.jobs[id];changed=true;}
  }
 }
 const activeVersionIds=new Set<string>();
 for(const [topic,entry] of Object.entries(state.entries)){
  const attemptId=entry.attempt.attemptId;
  const dirty=entry.seq>entry.ack;
  const hasProtectedJob=protectedJobAttemptIds.has(attemptId);
  const job=state.jobs[attemptId];
  const finishedOrNoJob=!job||job.state==='sent'||job.state==='expired'||job.state==='removed'||job.state==='cancelled';
  if(!dirty&&!hasProtectedJob&&(entry.terminal||finishedOrNoJob)&&typeof entry.updatedAt==='number'&&now-entry.updatedAt>FINISHED_ENTRY_MAX_AGE_MS){
   delete state.entries[topic];
   changed=true;
  }else{
   activeVersionIds.add(entry.attempt.versionId);
  }
 }
 if(state.archives.length>MAX_ARCHIVES){
  state.archives=state.archives.slice(-MAX_ARCHIVES);
  changed=true;
 }
 if(state.media){
  for(const [key,entry] of Object.entries(state.media)){
   if(entry.createdAt>0&&now-entry.createdAt>STALE_MEDIA_MAX_AGE_MS&&!activeVersionIds.has(entry.versionId)){
    delete state.media[key];
    changed=true;
   }
  }
 }
 return {state,changed};
}
const same=(a:Record<string,unknown>,b:Record<string,unknown>)=>JSON.stringify(Object.entries(a).sort(([a],[b])=>a.localeCompare(b)))===JSON.stringify(Object.entries(b).sort(([a],[b])=>a.localeCompare(b)));
const PERSIST_ERROR='Chưa lưu được bài trên máy. Em giữ cửa sổ này và thử lại.';
export class StudyClient{
 private state:StudyState;private stopped=false;private release:(()=>void)|null=null;private writes:Promise<void>=Promise.resolve();private listeners=new Set<()=>void>();private mediaRequests=new Map<string,Promise<string>>();private mediaUrls=new Map<string,string>();
 private debounce=new Map<string,ReturnType<typeof setTimeout>>();private maximum=new Map<string,ReturnType<typeof setTimeout>>();private syncing=new Map<string,Promise<void>>();private flushing:Promise<void>|null=null;private starting=new Map<string,Promise<StudentAttempt>>();
 private todayLoadGeneration=0;
 readonly abort=new AbortController();error='';syncingNow=false;localSaveFailed=false;
 constructor(readonly owner:string,private store:StudyStore,private transport:(path:string,method:string,data:any)=>Promise<any>){this.state={owner,entries:{},jobs:{},starts:{},archives:[],media:{}};}
 view(){return structuredClone(this.state);}
 subscribe(fn:()=>void){this.listeners.add(fn);return()=>{this.listeners.delete(fn);};}
 private emit(){if(!this.stopped)for(const fn of this.listeners)fn();}
 private check(){if(this.stopped)throw Error('Phiên làm bài đã đóng.');}
 private persist(){this.state.lastActiveAt=Date.now();const snapshot=this.view();this.writes=this.writes.catch(()=>{}).then(()=>this.store.write(this.owner,snapshot));this.writes.then(()=>{this.localSaveFailed=false;if(!this.stopped&&this.error===PERSIST_ERROR){this.error='';this.emit();}},()=>{const switched=!this.localSaveFailed;this.localSaveFailed=true;this.error=PERSIST_ERROR;if(switched&&!this.stopped){for(const [topic,entry] of Object.entries(this.state.entries)){if(entry.seq>entry.ack&&!this.locked(topic)){clearTimeout(this.maximum.get(topic));this.maximum.delete(topic);this.schedule(topic);}}}this.emit();});return this.writes;}
 async persisted(){await this.writes;}
 setMachine(machine:string){this.check();if(!/^\d{0,3}$/.test(machine))throw Error('Số máy chưa hợp lệ.');this.state.machine=machine;void this.persist();this.emit();}
 async loadReview(attemptId:string):Promise<StudentReview>{this.check();const value=await this.transport('/api/student/attempts/'+encodeURIComponent(attemptId)+'/review','GET',{});this.check();return value;}
 async loadImage(path:string,versionId:string):Promise<string>{
  this.check();
  if(!/^teacher\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/[a-f0-9]{64}$/i.test(path)||!versionId)throw Error('Đường dẫn ảnh chưa hợp lệ.');
  const key=mediaCacheKey(this.owner,versionId,path),existingUrl=this.mediaUrls.get(key);
  if(existingUrl)return existingUrl;
  const cached=this.state.media?.[key];
  if(cached?.owner===this.owner&&cached.path===path&&cached.versionId===versionId&&cached.blob instanceof Blob&&/^image\/(png|jpeg|webp|gif)$/.test(cached.blob.type))return this.imageObjectUrl(key,cached.blob);
  const current=this.mediaRequests.get(key);
  if(current)return current;
  const work=(async()=>{
   const result=await this.transport('/api/student/images?path='+encodeURIComponent(path)+'&versionId='+encodeURIComponent(versionId),'GET',{});
   this.check();
   if(typeof result?.url!=='string')throw Error('Chưa nhận được địa chỉ ảnh an toàn.');
   const signed=new URL(result.url);
   if(!['https:','http:'].includes(signed.protocol)||signed.username||signed.password||
    (signed.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(signed.hostname)))throw Error('Địa chỉ ảnh chưa hợp lệ.');
   const response=await fetch(signed.href,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:this.abort.signal});
   if(!response.ok)throw Error('Chưa tải được ảnh. Hãy thử lại khi có kết nối.');
   const max=5*1024*1024,mime=response.headers.get('Content-Type')?.split(';')[0]||'';
   if(!/^image\/(png|jpeg|webp|gif)$/.test(mime)||Number(response.headers.get('Content-Length'))>max){await response.body?.cancel();throw Error('Ảnh tải về chưa hợp lệ.');}
   const reader=response.body?.getReader(),chunks:Uint8Array[]=[];let received=0;
   if(reader)while(true){const {value,done}=await reader.read();if(done)break;received+=value.length;if(received>max){await reader.cancel();throw Error('Ảnh tải về chưa hợp lệ.');}chunks.push(value);}
   const blob=new Blob(chunks as BlobPart[],{type:mime});
   if(blob.size<1||blob.size>5*1024*1024||!/^image\/(png|jpeg|webp|gif)$/.test(blob.type))throw Error('Ảnh tải về chưa hợp lệ.');
   this.check();
   this.state.media??={};
   this.state.media[key]={owner:this.owner,path,versionId,blob,createdAt:Date.now()};
   evictMediaCache(this.state.media,20*1024*1024,key);
   for(const oldKey of Object.keys(this.mediaUrls)){
    if(!this.state.media[oldKey]){
     URL.revokeObjectURL(this.mediaUrls.get(oldKey)!);
     this.mediaUrls.delete(oldKey);
    }
   }
   void this.persist().catch(()=>{});
   return this.imageObjectUrl(key,blob);
  })().finally(()=>this.mediaRequests.delete(key));
  this.mediaRequests.set(key,work);
  return work;
 }
 async prefetchImages(attempt:Pick<StudentAttempt,'versionId'|'questions'>){
  const paths=[...new Set(attempt.questions.flatMap(q=>[q.image,...q.options.map(o=>o.image)]).filter((p):p is string=>!!p))];let cursor=0;
  const worker=async()=>{while(!this.stopped&&cursor<paths.length){if(Object.values(this.state.media||{}).reduce((n,m)=>n+m.blob.size,0)>=15*1024*1024)return;const path=paths[cursor++];try{await this.loadImage(path,attempt.versionId);}catch{if(this.stopped)return;}}};
  await Promise.all([worker(),worker()]);
 }
 private imageObjectUrl(key:string,blob:Blob){const existing=this.mediaUrls.get(key);if(existing)return existing;const url=URL.createObjectURL(blob);this.mediaUrls.set(key,url);return url;}
 async loadTopics(){this.check();try{const topics=await this.transport('/api/student/topics','GET',{});this.check();if(!Array.isArray(topics)||!topics.every(t=>t&&typeof t.id==='string'&&typeof t.chude==='string'&&typeof t.test==='string'))throw Error('Danh sách bài chưa hợp lệ.');this.state.topics=topics;await this.persist();this.emit();return topics as StudentTopic[];}catch(e){if(e instanceof ApiError&&e.status===0&&this.state.topics){this.error='Đang dùng danh sách đã lưu trên máy. Kết nối lại để kiểm tra bài mới.';this.emit();return this.state.topics;}throw e;}}
 async loadToday():Promise<StudentToday>{
  this.check();const generation=++this.todayLoadGeneration;try{const value=await this.transport('/api/student/today','GET',{});this.check();if(!value||typeof value.day!=='string'||!Array.isArray(value.tasks)||!Array.isArray(value.history)||!Array.isArray(value.topics))throw Error('Không tải được nhiệm vụ bài học.');
   if(!value.tasks.every((task:any)=>Number.isInteger(task.no)&&task.no>0&&typeof task.reported==='boolean'&&Array.isArray(task.items)&&task.items.every((item:any)=>typeof item.topicId==='string'&&typeof item.chude==='string'&&typeof item.test==='string'&&Number.isInteger(item.times)&&item.times>0&&Number.isInteger(item.thr)&&item.thr>=0&&item.thr<=1000&&Number.isInteger(item.done)&&item.done>=0&&item.done<=item.times)))throw Error('Không tải được nhiệm vụ bài học.');
   if(generation!==this.todayLoadGeneration&&this.state.today)return this.state.today;
   this.state.today=structuredClone(value);this.state.topics=value.topics.map((topic:StudentTopic)=>({id:topic.id,chude:topic.chude,test:topic.test,...(typeof topic.programId==='string'&&typeof topic.programTitle==='string'?{programId:topic.programId,programTitle:topic.programTitle}:{})}));await this.persist();this.emit();return this.state.today!;
  }catch(error){this.check();if(generation!==this.todayLoadGeneration){if(this.state.today)return this.state.today;throw error;}if(error instanceof ApiError&&error.status===0&&this.state.today)return this.state.today;throw error;}
 }
 async reportTask(no:number,machine:string){
  this.check();const day=this.state.today?.day;if(!day)throw Error('Không tải được nhiệm vụ bài học.');
  try{await this.transport(`/api/student/tasks/${no}/report`,'POST',{machine,expectedDay:day});this.check();this.todayLoadGeneration++;const today=this.state.today;const task=today?.day===day?today.tasks.find(task=>task.no===no):undefined;if(task)task.reported=true;await this.persist();this.emit();await this.loadToday().catch(()=>{});}
  catch(error){this.check();if(error instanceof ApiError&&[0,409].includes(error.status)){await this.loadToday().catch(()=>{});if(this.state.today?.day===day&&this.state.today.tasks.find(task=>task.no===no)?.reported)return;}throw error;}
 }
 async init(){const release=await this.store.lock(this.owner);if(this.stopped){release();return;}this.release=release;const saved=await this.store.read(this.owner);this.check();if(saved){if(saved.owner!==this.owner)throw Error('Dữ liệu không thuộc tài khoản này.');this.state=saved;this.state.media=normalizeMediaCache(this.owner,this.state.media);for(const job of Object.values(this.state.jobs))if(job.state==='auth')job.state='pending';const pruned=pruneStudyState(this.state);if(pruned.changed)void this.persist();}this.emit();void this.store.cleanup?.(this.owner).catch(()=>{});}
 async open(topic:string,fresh=false,preferServer=false):Promise<StudentAttempt>{
  this.check();if(this.starting.has(topic))return this.starting.get(topic)!;
  const work=this.openOnce(topic,fresh,preferServer).finally(()=>this.starting.delete(topic));this.starting.set(topic,work);return work;
 }
 private async openOnce(topic:string,fresh:boolean,preferServer:boolean):Promise<StudentAttempt>{
  const local=this.state.entries[topic],job=local&&this.state.jobs[local.attempt.attemptId];
  if(!fresh&&!preferServer&&local&&job&&job.state!=='sent')return local.attempt;
  if(fresh&&job&&['pending','auth'].includes(job.state))throw Error('Em còn bài đang chờ gửi. Hãy gửi xong trước khi làm lượt mới.');
  if(fresh&&this.state.starts[topic]&&!this.state.starts[topic].fresh)throw Error('Em còn yêu cầu mở lượt cũ chưa xác nhận. Hãy mở lại lượt cũ trước rồi bắt đầu lượt mới.');
  const start=this.state.starts[topic]??{requestId:crypto.randomUUID(),fresh};this.state.starts[topic]=start;await this.persist();this.check();
  let server:StudentAttempt;try{server=await this.transport(`/api/student/topics/${encodeURIComponent(topic)}/start`,'POST',start);}catch(e){
   if(e instanceof ApiError&&e.status!==0&&e.status<500&&e.status!==429){delete this.state.starts[topic];await this.persist();}
   if(!fresh&&local&&job?.state!=='sent'&&e instanceof ApiError&&e.status===0){this.error='Chưa kết nối máy chủ. Em có thể làm tiếp bản đã lưu trên máy.';this.emit();return local.attempt;}throw e;
  }this.check();delete this.state.starts[topic];
  const latest=this.state.entries[topic],latestSent=!!(latest&&this.state.jobs[latest.attempt.attemptId]?.state==='sent'),dirty=!!(latest&&!latestSent&&latest.seq>latest.ack);
  const conflict=latest&&(latest.attempt.attemptId!==server.attemptId?dirty:server.seq>=latest.seq&&!same(server.answers,latest.answers)&&dirty);
  if(conflict&&!start.fresh&&!preferServer){await this.persist();throw Error('Nháp máy chủ khác hoặc mới hơn nháp trên máy này. Em hãy mở lại từ máy chủ để đối chiếu.');}
  if(start.fresh||preferServer||!latest||latest.attempt.attemptId!==server.attemptId||server.seq>latest.seq){if(latest&&dirty)this.state.archives.push(structuredClone(latest));const startedAt=!start.fresh&&latest&&latest.attempt.attemptId===server.attemptId&&typeof latest.startedAt==='number'?latest.startedAt:Date.now();this.state.entries[topic]={attempt:server,answers:structuredClone(server.answers),seq:server.seq,ack:server.seq,flags:[],updatedAt:Date.now(),startedAt};}
  else{latest.attempt=server;latest.ack=Math.max(latest.ack,server.seq);latest.updatedAt=Date.now();if(typeof latest.startedAt!=='number')latest.startedAt=Date.now();if(!same(server.answers,latest.answers)&&server.seq===latest.seq){if(!dirty)latest.answers=structuredClone(server.answers);else latest.ack=Math.min(latest.ack,latest.seq-1);}}
  await this.persist();this.error='';this.emit();void this.prefetchImages(this.state.entries[topic].attempt);return this.state.entries[topic].attempt;
 }
 cancelExamAttempt(topic:string,attemptId:string){
  const entry=this.state.entries[topic];if(!entry||entry.attempt.attemptId!==attemptId||entry.terminal==='cancelled')return;
  entry.terminal='cancelled';entry.updatedAt=Date.now();const job=this.state.jobs[attemptId];if(job&&job.state!=='sent'){job.state='cancelled';job.updatedAt=Date.now();}
  clearTimeout(this.debounce.get(topic));clearTimeout(this.maximum.get(topic));void this.persist();this.emit();
 }
 answer(topic:string,question:string,value:number[]){this.check();const entry=this.state.entries[topic];if(!entry||this.locked(topic))return;const next={...entry.answers,[question]:[...value]};if(same(next,entry.answers))return;entry.answers=next;entry.seq++;entry.updatedAt=Date.now();void this.persist();this.schedule(topic);this.emit();}
 flag(topic:string,question:string){const e=this.state.entries[topic];if(!e)return;e.flags=e.flags.includes(question)?e.flags.filter(id=>id!==question):[...e.flags,question];e.updatedAt=Date.now();void this.persist();this.emit();}
 locked(topic:string){const entry=this.state.entries[topic],job=entry&&this.state.jobs[entry.attempt.attemptId];return !!entry?.terminal||!!job&&job.state!=='rejected';}
 private schedule(topic:string){
  const debounceMs=this.localSaveFailed?5000:45000;
  const maxMs=this.localSaveFailed?15000:45000;
  clearTimeout(this.debounce.get(topic));
  this.debounce.set(topic,setTimeout(()=>void this.syncDraft(topic),debounceMs));
  if(!this.maximum.has(topic))this.maximum.set(topic,setTimeout(()=>void this.syncDraft(topic),maxMs));
 }
 pendingDraftsForKeepalive(){
  const drafts:{topic:string;attemptId:string;seq:number;answers:Record<string,unknown>}[]=[];
  for(const [topic,entry] of Object.entries(this.state.entries)){
   if(entry.seq>entry.ack&&!this.locked(topic)){
    drafts.push({topic,attemptId:entry.attempt.attemptId,seq:entry.seq,answers:structuredClone(entry.answers)});
   }
  }
  return drafts;
 }
 async syncDraft(topic:string):Promise<void>{
  this.check();clearTimeout(this.debounce.get(topic));clearTimeout(this.maximum.get(topic));this.debounce.delete(topic);this.maximum.delete(topic);
  if(this.syncing.has(topic))return this.syncing.get(topic)!;const entry=this.state.entries[topic];if(!entry||entry.seq<=entry.ack||this.locked(topic))return;
  const seq=entry.seq,answers=structuredClone(entry.answers),attemptId=entry.attempt.attemptId;
  const work=(async()=>{try{await this.persisted().catch(()=>{});this.check();this.syncingNow=true;this.emit();await this.transport(`/api/student/drafts/${encodeURIComponent(topic)}`,'PUT',{attemptId,seq,answers});this.check();const current=this.state.entries[topic];if(current?.attempt.attemptId===attemptId){current.ack=Math.max(current.ack,seq);current.updatedAt=Date.now();let persistedOk=true;await this.persist().catch(()=>{persistedOk=false;});if(persistedOk||this.error!==PERSIST_ERROR)this.error='';}}
   catch(e){if(!this.stopped){const current=this.state.entries[topic];if(current?.attempt.attemptId===attemptId&&e instanceof ApiError&&[404,409,410].includes(e.status)){current.terminal=e.code==='ATTEMPT_CANCELLED'||e.code==='EXAM_ATTEMPT_CANCELLED'?'cancelled':e.status===404?'removed':e.status===410?'expired':'conflict';current.updatedAt=Date.now();await this.persist().catch(()=>{});}this.error=e instanceof ApiError&&e.status===404?'Lượt làm không còn trên hệ thống. Em cần bắt đầu lượt mới.':e instanceof ApiError&&e.status===410?'Lượt này đã hết hạn. Em cần bắt đầu lượt mới.':e instanceof ApiError&&[401,403].includes(e.status)?'Em cần đăng nhập lại để lưu nháp.':this.localSaveFailed?'Chưa lưu được trên máy và chưa đồng bộ được lên máy chủ. Em giữ cửa sổ này và thử lại.':'Nháp đang giữ trên máy, chưa đồng bộ được.';}}
   finally{this.syncing.delete(topic);this.syncingNow=this.syncing.size>0;if(!this.stopped){const current=this.state.entries[topic];if(current&&current.seq>seq&&!this.locked(topic))this.schedule(topic);this.emit();}}})();this.syncing.set(topic,work);return work;
 }
 async submit(topic:string,machine:string){this.check();const entry=this.state.entries[topic];if(!entry||!validateStudentAnswers(entry.attempt.questions,entry.answers).complete)throw Error('Em hãy trả lời đầy đủ các câu bắt buộc.');const id=entry.attempt.attemptId,old=this.state.jobs[id];
  if(!old||old.state==='rejected'){if(old)this.state.archives.push(structuredClone(old));this.state.jobs[id]={attempt:structuredClone(entry.attempt),payload:{attemptId:id,topicId:topic,answers:structuredClone(entry.answers),machine},day:entry.attempt.day,expiresAt:entry.attempt.expiresAt,title:entry.attempt.topic.test,state:'pending',updatedAt:Date.now()};await this.persist();this.emit();}
  await this.flush();
 }
 async flush():Promise<void>{this.check();if(this.flushing)return this.flushing;this.flushing=this.flushOnce().finally(()=>{this.flushing=null;});return this.flushing;}
 private async flushOnce(){await this.persist();for(const job of Object.values(this.state.jobs)){
  if(this.stopped||job.state!=='pending')continue;
  try{this.check();const result=await this.transport('/api/student/attempts','POST',structuredClone(job.payload));this.check();if(!result||result.attemptId!==job.payload.attemptId||!Number.isInteger(result.score)||result.score<0||result.score>1000)throw Error('Kết quả chưa được xác nhận.');job.result=result;job.state='sent';job.updatedAt=Date.now();delete job.error;}
  catch(e){if(this.stopped)return;const status=e instanceof ApiError?e.status:0;job.state=e instanceof ApiError&&['ATTEMPT_CANCELLED','EXAM_ATTEMPT_CANCELLED'].includes(e.code||'')?'cancelled':[401,403].includes(status)?'auth':status===404?'removed':status===410?'expired':[400,409].includes(status)?'rejected':'pending';job.updatedAt=Date.now();job.error=e instanceof Error?e.message:'Chưa gửi được bài.';}
  await this.persist();this.emit();
 }}
 pending(){return Object.values(this.state.jobs).some(j=>j.state==='pending');}
 dirty(){return Object.values(this.state.entries).some(e=>e.seq>e.ack&&this.state.jobs[e.attempt.attemptId]?.state!=='sent');}
 stop(){this.stopped=true;this.abort.abort();for(const t of [...this.debounce.values(),...this.maximum.values()])clearTimeout(t);for(const url of this.mediaUrls.values())URL.revokeObjectURL(url);this.mediaUrls.clear();this.mediaRequests.clear();this.listeners.clear();const release=this.release;this.release=null;void this.writes.catch(()=>{}).then(()=>release?.());}
}
