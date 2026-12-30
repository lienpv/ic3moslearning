import type {StudyState,StudyStore} from './studyClient';
import {planInactiveOwnerMediaCleanup} from './mediaCache';
let opening:Promise<IDBDatabase>|null=null;
function database(){if(!opening)opening=new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('ic3-study-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('actors');request.onerror=()=>{opening=null;reject(Error('Chưa mở được bộ nhớ bài làm trên máy.'));};request.onblocked=()=>{opening=null;reject(Error('Em hãy đóng các tab học khác rồi thử lại.'));};request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};});return opening;}
export const studyStorage:StudyStore={
 async lock(owner){if(!navigator.locks)throw Error('Trình duyệt chưa bảo vệ được bài làm giữa các tab. Em hãy dùng Chrome và mở một tab học.');let release:()=>void=()=>{};const held=new Promise<void>(resolve=>release=resolve);return new Promise<()=>void>((resolve,reject)=>{void navigator.locks.request('ic3-study:'+owner,{signal:AbortSignal.timeout(500)},async()=>{resolve(release);await held;}).catch(()=>reject(Error('Tài khoản này đang làm bài ở tab khác. Em quay lại tab đó hoặc đóng nó rồi thử lại.')));});},
 async read(owner){const db=await database();return new Promise<StudyState|null>((resolve,reject)=>{const request=db.transaction('actors','readonly').objectStore('actors').get(owner);request.onsuccess=()=>resolve(request.result??null);request.onerror=()=>reject(Error('Chưa đọc được bài lưu trên máy.'));});},
 async write(owner,state){const db=await database();return new Promise<void>((resolve,reject)=>{const tx=db.transaction('actors','readwrite');tx.objectStore('actors').put(structuredClone(state),owner);tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('Chưa lưu được bài trên máy.'));});},
 async cleanup(currentOwner,now=Date.now()){
  const db=await database();
  const entries=await new Promise<{key:IDBValidKey;value:StudyState}[]>((resolve,reject)=>{
   const rows:{key:IDBValidKey;value:StudyState}[]=[];
   const request=db.transaction('actors','readonly').objectStore('actors').openCursor();
   request.onsuccess=()=>{const cursor=request.result;if(!cursor){resolve(rows);return;}if(cursor.value&&typeof cursor.value==='object')rows.push({key:cursor.key,value:cursor.value as StudyState});cursor.continue();};
   request.onerror=()=>reject(Error('Chưa dọn được bộ nhớ đệm trên máy.'));
  });
  const clearOwners=new Set(planInactiveOwnerMediaCleanup(entries.map(row=>row.value),currentOwner,now));
  if(!clearOwners.size)return;
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction('actors','readwrite'),store=tx.objectStore('actors');
   for(const row of entries){if(clearOwners.has(row.value.owner))store.put({...row.value,media:{}},row.key);}
   tx.oncomplete=()=>resolve();
   tx.onerror=tx.onabort=()=>reject(Error('Chưa cập nhật bộ nhớ đệm trên máy.'));
  });
 }
};
