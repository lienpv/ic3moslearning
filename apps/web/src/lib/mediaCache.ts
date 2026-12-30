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

const DEFAULT_INACTIVE_MEDIA_MAX_AGE_MS=7*24*60*60*1000;
const DEFAULT_INACTIVE_SHARED_MAX_BYTES=60*1024*1024;

export function planInactiveOwnerMediaCleanup(
 records:readonly {owner:string;lastActiveAt?:number;media?:Record<string,CachedMediaEntry<Blob>>}[],
 currentOwner:string,
 now=Date.now(),
 options?:{maxAgeMs?:number;maxSharedBytes?:number}
):string[]{
 const maxAgeMs=options?.maxAgeMs??DEFAULT_INACTIVE_MEDIA_MAX_AGE_MS;
 const maxSharedBytes=options?.maxSharedBytes??DEFAULT_INACTIVE_SHARED_MAX_BYTES;
 const toClear=new Set<string>();
 const remaining:{owner:string;bytes:number;lastSeen:number}[]=[];

 for(const record of records){
  if(!record||record.owner===currentOwner||!record.media)continue;
  const entries=Object.values(record.media);
  if(!entries.length)continue;
  const bytes=entries.reduce((total,entry)=>total+(entry?.blob instanceof Blob?entry.blob.size:0),0);
  const newestMedia=entries.reduce((max,entry)=>Math.max(max,Number.isFinite(entry?.createdAt)?entry.createdAt:0),0);
  const lastSeen=Math.max(Number.isFinite(record.lastActiveAt)?record.lastActiveAt!:0,newestMedia);
  if(lastSeen>0&&now-lastSeen>maxAgeMs){
   toClear.add(record.owner);
  }else{
   remaining.push({owner:record.owner,bytes,lastSeen});
  }
 }

 let totalBytes=remaining.reduce((sum,item)=>sum+item.bytes,0);
 if(totalBytes>maxSharedBytes){
  for(const item of remaining.sort((a,b)=>a.lastSeen-b.lastSeen)){
   if(totalBytes<=maxSharedBytes)break;
   toClear.add(item.owner);
   totalBytes-=item.bytes;
  }
 }

 return Array.from(toClear);
}
