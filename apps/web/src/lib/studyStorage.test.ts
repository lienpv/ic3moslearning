import {describe,expect,it} from 'vitest';
import {createStudyStorage} from './studyStorage';
import type {StudyState} from './studyClient';

function sampleState(owner='school/A'):StudyState{
 return {owner,entries:{},jobs:{},starts:{},archives:[]};
}

function makeFakeFactory(behaviors:('closing'|'ok'|'closing-always')[]){
 let openCount=0;
 const records=new Map<string,StudyState>();
 const handles:any[]=[];

 const factory={
  open(){
   const behavior=behaviors[openCount]??behaviors.at(-1)??'ok';
   openCount++;
   const request:any={
    onsuccess:null,
    onerror:null,
    onblocked:null,
    onupgradeneeded:null,
    result:null
   };
   const db:any={
    onversionchange:null,
    onclose:null,
    close(){},
    transaction(_store:string,mode:string){
     if(behavior==='closing'||behavior==='closing-always'){
      const err=new Error("Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.");
      err.name='InvalidStateError';
      throw err;
     }
     const tx:any={
      oncomplete:null,
      onerror:null,
      onabort:null,
      error:null,
      objectStore(){
       return {
        get(key:string){
         const req:any={onsuccess:null,onerror:null,result:records.get(key)};
         queueMicrotask(()=>req.onsuccess?.());
         return req;
        },
        put(val:StudyState,key:string){
         if(mode==='readwrite')records.set(key,val);
         queueMicrotask(()=>tx.oncomplete?.());
        }
       };
      }
     };
     return tx;
    }
   };
   handles.push(db);
   request.result=db;
   queueMicrotask(()=>request.onsuccess?.());
   return request;
  }
 } as unknown as IDBFactory;

 return {factory,records,handles,getOpenCount:()=>openCount};
}

describe('studyStorage recovery',()=>{
 it('reopens IndexedDB and retries write/read transparently when the connection is closing',async()=>{
  const fake=makeFakeFactory(['closing','ok']);
  const store=createStudyStorage(()=>fake.factory);

  await store.write('school/A',sampleState('school/A'));
  expect(fake.getOpenCount()).toBe(2);
  expect(fake.records.get('school/A')?.owner).toBe('school/A');

  const loaded=await store.read('school/A');
  expect(loaded?.owner).toBe('school/A');
  expect(fake.getOpenCount()).toBe(2);
 });

 it('reopens IndexedDB after an unexpected onclose event',async()=>{
  const fake=makeFakeFactory(['ok','ok']);
  const store=createStudyStorage(()=>fake.factory);

  await store.write('school/A',sampleState('school/A'));
  expect(fake.getOpenCount()).toBe(1);

  fake.handles[0].onclose?.();
  await store.read('school/A');
  expect(fake.getOpenCount()).toBe(2);
 });

 it('returns a friendly Vietnamese error instead of raw DOMException when retry also fails',async()=>{
  const fake=makeFakeFactory(['closing-always','closing-always']);
  const store=createStudyStorage(()=>fake.factory);

  await expect(store.write('school/A',sampleState('school/A'))).rejects.toThrow('Chưa lưu được bài trên máy.');
  expect(fake.getOpenCount()).toBe(2);
 });
});
