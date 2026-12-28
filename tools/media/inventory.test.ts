import {describe,it,expect} from 'vitest';
import {inventoryMedia} from './inventory';

describe('private media orphan inventory',()=>{
 it('keeps question, option, snapshot, copy and live-preview references',()=>{
  const result=inventoryMedia({
   objects:['copy','option','preview','question','snapshot','orphan'],
   questionImages:['question'],
   optionImages:['option'],
   snapshotImages:['snapshot'],
   copyImages:['copy'],
   livePreviewImages:['preview'],
  });
  expect(result.referenced).toEqual(['copy','option','preview','question','snapshot']);
  expect(result.orphan).toEqual(['orphan']);
  expect(result.referenceCounts).toEqual({copy:1,option:1,preview:1,question:1,snapshot:1});
 });
 it('deduplicates object paths and ignores unknown references',()=>{
  const result=inventoryMedia({
   objects:['used','used','orphan'],
   questionImages:['used'],
   optionImages:['missing'],
   snapshotImages:[],
   copyImages:[],
   livePreviewImages:[],
  });
  expect(result.referenced).toEqual(['missing','used']);
  expect(result.orphan).toEqual(['orphan']);
 });
});
