import {createContext,useContext,useRef,type ReactNode} from 'react';

export interface TeacherCacheEntry<T=unknown>{
 data:T;
 updatedAt:number;
}

export class TeacherCache{
 private entries=new Map<string,TeacherCacheEntry>();
 private inflight=new Map<string,Promise<unknown>>();

 get<T>(key:string):TeacherCacheEntry<T>|undefined{
  return this.entries.get(key) as TeacherCacheEntry<T>|undefined;
 }

 set<T>(key:string,data:T):void{
  this.entries.set(key,{data,updatedAt:Date.now()});
 }

 fetch<T>(key:string,loader:()=>Promise<T>,options?:{ttlMs?:number;force?:boolean}):Promise<T>{
  const force=!!options?.force;
  if(!force){
   const cached=this.entries.get(key);
   if(cached&&typeof options?.ttlMs==='number'&&options.ttlMs>0&&Date.now()-cached.updatedAt<options.ttlMs){
    return Promise.resolve(cached.data as T);
   }
   const existing=this.inflight.get(key);
   if(existing)return existing as Promise<T>;
  }
  const promise=loader().then(data=>{
   this.entries.set(key,{data,updatedAt:Date.now()});
   return data;
  }).finally(()=>{
   if(this.inflight.get(key)===promise)this.inflight.delete(key);
  });
  this.inflight.set(key,promise);
  return promise;
 }

 invalidate(prefix?:string):void{
  if(!prefix){
   this.entries.clear();
   this.inflight.clear();
   return;
  }
  for(const key of Array.from(this.entries.keys())){
   if(key.startsWith(prefix))this.entries.delete(key);
  }
  for(const key of Array.from(this.inflight.keys())){
   if(key.startsWith(prefix))this.inflight.delete(key);
  }
 }
}

const TeacherCacheContext=createContext<TeacherCache|null>(null);

export function TeacherCacheProvider({children}:{children:ReactNode}){
 const ref=useRef<TeacherCache|null>(null);
 if(!ref.current)ref.current=new TeacherCache();
 return <TeacherCacheContext.Provider value={ref.current}>{children}</TeacherCacheContext.Provider>;
}

export function useTeacherCache():TeacherCache|null{
 return useContext(TeacherCacheContext);
}
