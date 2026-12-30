import {describe,it,expect} from 'vitest';
import {evictMediaCache,mediaCacheKey,normalizeMediaCache,planInactiveOwnerMediaCleanup} from './mediaCache';

describe('private media cache',()=>{
 it('partitions cache entries by owner, version and path',()=>{
  const key=mediaCacheKey('school/A','version-1','teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64));
  expect(key).toBe('school/A|version-1|teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64));
  expect(mediaCacheKey('school/B','version-1','teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64))).not.toBe(key);
 });
 it('normalizes legacy cache entries only into their matching owner',()=>{
  const path='teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64);
  const blob=new Blob(['image'],{type:'image/png'});
  const legacy={['version-1|'+path]:{path,versionId:'version-1',blob,createdAt:1}};
  const normalized=normalizeMediaCache('school/A',legacy as any);
  expect(normalized['school/A|version-1|'+path]).toMatchObject({owner:'school/A',path,versionId:'version-1'});
 });
 it('evicts oldest entries but preserves a protected in-flight key',()=>{
  const media={
   old:{blob:new Blob([new Uint8Array(70)],{type:'image/png'}),createdAt:1},
   current:{blob:new Blob([new Uint8Array(40)],{type:'image/png'}),createdAt:2},
  };
  evictMediaCache(media,80,'current');
  expect(media).toEqual({current:media.current});
 });
 it('drops cache entries from another owner during normalization',()=>{
  const path='teacher/a6ea3f53-5fc0-4224-a88a-09d586bf7a20/'+'a'.repeat(64);
  const normalized=normalizeMediaCache('school/A',{other:{owner:'school/B',path,versionId:'version-1',blob:new Blob(['image'],{type:'image/png'}),createdAt:1}});
  expect(normalized).toEqual({});
 });
 it('plans inactive owner media cleanup by age and shared budget without touching currentOwner',()=>{
  const now=Date.UTC(2026,11,30,5,0,0);
  const eightDaysAgo=now-8*24*60*60*1000;
  const oneDayAgo=now-24*60*60*1000;
  const twoDaysAgo=now-2*24*60*60*1000;
  const entry=(owner:string,size:number,createdAt:number)=>({owner,path:'p',versionId:'v',blob:new Blob([new Uint8Array(size)],{type:'image/png'}),createdAt});
  const victims=planInactiveOwnerMediaCleanup([
   {owner:'school/current',lastActiveAt:eightDaysAgo,media:{k:entry('school/current',100,eightDaysAgo)}},
   {owner:'school/stale',lastActiveAt:eightDaysAgo,media:{k:entry('school/stale',100,eightDaysAgo)}},
   {owner:'school/older-active',lastActiveAt:twoDaysAgo,media:{k:entry('school/older-active',60,twoDaysAgo)}},
   {owner:'school/newer-active',lastActiveAt:oneDayAgo,media:{k:entry('school/newer-active',60,oneDayAgo)}}
  ],'school/current',now,{maxAgeMs:7*24*60*60*1000,maxSharedBytes:80});
  expect(victims).toEqual(['school/stale','school/older-active']);
 });
});
