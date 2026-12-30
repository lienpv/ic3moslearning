import type {StudyState,StudyStore} from './studyClient';
import {planInactiveOwnerMediaCleanup} from './mediaCache';

function isClosingError(error:unknown):boolean{
 if(!error)return false;
 const name=typeof error==='object'&&'name' in error?String((error as {name?:unknown}).name||''):'';
 const message=typeof error==='object'&&'message' in error?String((error as {message?:unknown}).message||''):String(error);
 return name==='InvalidStateError'||name==='AbortError'||/closing|closed/i.test(message);
}

const KNOWN_STORAGE_ERRORS=new Set([
 'Chưa mở được bộ nhớ bài làm trên máy.',
 'Em hãy đóng các tab học khác rồi thử lại.',
 'Chưa đọc được bài lưu trên máy.',
 'Chưa lưu được bài trên máy.',
 'Chưa dọn được bộ nhớ đệm trên máy.',
 'Chưa cập nhật bộ nhớ đệm trên máy.'
]);

export function createStudyStorage(getFactory:()=>IDBFactory=()=>indexedDB):StudyStore{
 let opening:Promise<IDBDatabase>|null=null;

 function database():Promise<IDBDatabase>{
  if(!opening){
   opening=new Promise<IDBDatabase>((resolve,reject)=>{
    let request:IDBOpenDBRequest;
    try{
     request=getFactory().open('ic3-study-v1',1);
    }catch{
     opening=null;
     reject(Error('Chưa mở được bộ nhớ bài làm trên máy.'));
     return;
    }
    request.onupgradeneeded=()=>request.result.createObjectStore('actors');
    request.onerror=()=>{opening=null;reject(Error('Chưa mở được bộ nhớ bài làm trên máy.'));};
    request.onblocked=()=>{opening=null;reject(Error('Em hãy đóng các tab học khác rồi thử lại.'));};
    request.onsuccess=()=>{
     const db=request.result;
     db.onversionchange=()=>{opening=null;try{db.close();}catch{}};
     db.onclose=()=>{opening=null;};
     resolve(db);
    };
   });
  }
  return opening;
 }

 async function withDatabase<T>(work:(db:IDBDatabase)=>Promise<T>,fallbackMessage:string):Promise<T>{
  let db:IDBDatabase|null=null;
  try{
   db=await database();
   return await work(db);
  }catch(error){
   if(isClosingError(error)){
    opening=null;
    try{db?.close();}catch{}
    try{
     const reopened=await database();
     return await work(reopened);
    }catch(retryError){
     if(retryError instanceof Error&&KNOWN_STORAGE_ERRORS.has(retryError.message))throw retryError;
     throw Error(fallbackMessage);
    }
   }
   if(error instanceof Error&&KNOWN_STORAGE_ERRORS.has(error.message))throw error;
   throw Error(fallbackMessage);
  }
 }

 return {
  async lock(owner){
   if(!navigator.locks)throw Error('Trình duyệt chưa bảo vệ được bài làm giữa các tab. Em hãy dùng Chrome và mở một tab học.');
   let release:()=>void=()=>{};
   const held=new Promise<void>(resolve=>release=resolve);
   return new Promise<()=>void>((resolve,reject)=>{
    void navigator.locks.request('ic3-study:'+owner,{signal:AbortSignal.timeout(500)},async()=>{resolve(release);await held;})
     .catch(()=>reject(Error('Tài khoản này đang làm bài ở tab khác. Em quay lại tab đó hoặc đóng nó rồi thử lại.')));
   });
  },
  async read(owner){
   return withDatabase(db=>new Promise<StudyState|null>((resolve,reject)=>{
    try{
     const request=db.transaction('actors','readonly').objectStore('actors').get(owner);
     request.onsuccess=()=>resolve(request.result??null);
     request.onerror=()=>reject(request.error??Error('Chưa đọc được bài lưu trên máy.'));
    }catch(error){
     reject(error);
    }
   }),'Chưa đọc được bài lưu trên máy.');
  },
  async write(owner,state){
   return withDatabase(db=>new Promise<void>((resolve,reject)=>{
    try{
     const tx=db.transaction('actors','readwrite');
     tx.objectStore('actors').put(structuredClone(state),owner);
     tx.oncomplete=()=>resolve();
     tx.onerror=tx.onabort=()=>reject(tx.error??Error('Chưa lưu được bài trên máy.'));
    }catch(error){
     reject(error);
    }
   }),'Chưa lưu được bài trên máy.');
  },
  async cleanup(currentOwner,now=Date.now()){
   return withDatabase(async db=>{
    const entries=await new Promise<{key:IDBValidKey;value:StudyState}[]>((resolve,reject)=>{
     try{
      const rows:{key:IDBValidKey;value:StudyState}[]=[];
      const request=db.transaction('actors','readonly').objectStore('actors').openCursor();
      request.onsuccess=()=>{const cursor=request.result;if(!cursor){resolve(rows);return;}if(cursor.value&&typeof cursor.value==='object')rows.push({key:cursor.key,value:cursor.value as StudyState});cursor.continue();};
      request.onerror=()=>reject(request.error??Error('Chưa dọn được bộ nhớ đệm trên máy.'));
     }catch(error){
      reject(error);
     }
    });
    const clearOwners=new Set(planInactiveOwnerMediaCleanup(entries.map(row=>row.value),currentOwner,now));
    if(!clearOwners.size)return;
    await new Promise<void>((resolve,reject)=>{
     try{
      const tx=db.transaction('actors','readwrite'),store=tx.objectStore('actors');
      for(const row of entries){if(clearOwners.has(row.value.owner))store.put({...row.value,media:{}},row.key);}
      tx.oncomplete=()=>resolve();
      tx.onerror=tx.onabort=()=>reject(tx.error??Error('Chưa cập nhật bộ nhớ đệm trên máy.'));
     }catch(error){
      reject(error);
     }
    });
   },'Chưa cập nhật bộ nhớ đệm trên máy.');
  }
 };
}

export const studyStorage:StudyStore=createStudyStorage();
