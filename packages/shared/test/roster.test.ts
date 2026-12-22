import {describe,expect,it} from 'vitest';
import {rosterFor,validateSession,type SessionLite} from '../src/roster';

const student={id:'student-a',fullName:'Học sinh thử',periods:[]};
const session=(n:number,slot:SessionLite['slot'],savedAt:number,absent:string[]=[]):SessionLite=>({n,slot,savedAt,periods:1,makeUpFor:null,absent});

describe('rosterFor',()=>{
 it('chooses the latest occupied slot when every session has a slot',()=>{
  const result=rosterFor({locked:true,today:'2026-10-12',students:[student],sessionsToday:[session(1,'S1',2000),session(2,'S4',1000,['student-a'])]});
  expect(result).toEqual({status:'open',students:[]});
 });
 it('uses the newest saved time when any session has no slot',()=>{
  const result=rosterFor({locked:true,today:'2026-10-12',students:[student],sessionsToday:[session(1,'S4',2000,['student-a']),session(2,'',3000)]});
  expect(result).toEqual({status:'open',students:[{id:'student-a',fullName:'Học sinh thử'}]});
 });
});

describe('validateSession',()=>{
 it('validates period count even when the period slot is not configured',()=>{
  expect(validateSession({day:'2026-10-12',slot:'',periods:3,makeUpFor:null,others:[],self:0})).toContain('1 hoặc 2');
  expect(validateSession({day:'2026-10-12',slot:'',periods:2,makeUpFor:null,others:[],self:0})).toBeNull();
 });
 it('rejects overlapping consecutive periods and invalid make-up dates',()=>{
  expect(validateSession({day:'2026-10-12',slot:'S5',periods:2,makeUpFor:null,others:[],self:0})).not.toBeNull();
  expect(validateSession({day:'2026-10-12',slot:'S2',periods:1,makeUpFor:null,others:[{n:1,slot:'S2',periods:1}],self:0})).toContain('trùng tiết');
  expect(validateSession({day:'2026-10-12',slot:'S1',periods:1,makeUpFor:'2026-10-12',others:[],self:0})).toContain('trước');
 });
});

it('uses the exact historical enrollment on the makeup-for day, including pupils who later left',()=>{
 const old={...student,id:'old',periods:[{from:'2026-09-01',off:'2026-10-10'}]};
 const gap={...student,id:'gap',periods:[{from:'2026-09-01',off:'2026-10-01'},{from:'2026-10-11',off:null}]};
 const newer={...student,id:'new',periods:[{from:'2026-10-11',off:null}]};
 const result=rosterFor({locked:true,today:'2026-10-12',students:[old,gap,newer],sessionsToday:[{...session(1,'',1),makeUpFor:'2026-10-05'}]});
 expect(result.students.map(value=>value.id)).toEqual(['old']);
});
