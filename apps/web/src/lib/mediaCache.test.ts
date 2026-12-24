import {describe,it,expect} from 'vitest';
import {evictMediaCache,mediaCacheKey,normalizeMediaCache} from './mediaCache';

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
});
