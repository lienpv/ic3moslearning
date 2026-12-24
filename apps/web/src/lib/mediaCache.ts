export interface CachedMediaEntry<T=Blob>{owner:string;path:string;versionId:string;blob:T;createdAt:number}

export function mediaCacheKey(owner:string,versionId:string,path:string):string{
 return owner+'|'+versionId+'|'+path;
}

export function normalizeMediaCache(owner:string,media:Record<string,CachedMediaEntry<Blob>>|undefined):Record<string,CachedMediaEntry<Blob>>{
 const result:Record<string,CachedMediaEntry<Blob>>={};
 if(!media)return result;
 for(const [oldKey,entry]of Object.entries(media)){
  if(!entry||entry.owner&&entry.owner!==owner||typeof entry.path!=='string'||typeof entry.versionId!=='string'||!(entry.blob instanceof Blob)||!/^image\/(png|jpeg|webp|gif)$/.test(entry.blob.type))continue;
  const key=mediaCacheKey(owner,entry.versionId,entry.path);
  result[key]={owner,path:entry.path,versionId:entry.versionId,blob:entry.blob,createdAt:Number.isFinite(entry.createdAt)?entry.createdAt:0};
 }
 return result;
}

export function evictMediaCache<T extends {blob:Blob;createdAt:number}>(media:Record<string,T>,maxBytes:number,protectedKey?:string):Record<string,T>{
 let size=Object.values(media).reduce((total,entry)=>total+entry.blob.size,0);
 if(size<=maxBytes)return media;
 for(const [key,entry]of Object.entries(media).sort((a,b)=>a[1].createdAt-b[1].createdAt)){
  if(size<=maxBytes)break;
  if(key===protectedKey)continue;
  size-=entry.blob.size;
  delete media[key];
 }
 return media;
}
