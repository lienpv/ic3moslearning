import {it,expect} from 'vitest';
import {buildDashboard} from '../src/dashboard';
it('builds empty 7-day series and totals without counting passed=null',()=>{
 const source={
  classes:[{id:'c1',name:'4.1'}],
  topics:[{id:'t1',chude:'Word',test:'Soạn thảo'}],
  attempts:[
   {day:'2026-12-17',score:900,passed:true,taskNo:1,topicId:'t1',classId:'c1'},
   {day:'2026-12-17',score:700,passed:false,taskNo:1,topicId:'t1',classId:'c1'},
   {day:'2026-12-17',score:500,passed:null,taskNo:0,topicId:'t1',classId:'c1'},
  ],
 };
 const result=buildDashboard(source,'2026-12-17',7);
 expect(result.series).toHaveLength(7);
 expect(result.series.at(-1)?.value).toBe(3);
 expect(result.cards).toEqual({submissions:3,passed:1,failed:1,average:700});
 expect(result.byClass[0].submissions).toBe(3);
 expect(result.byClass[0].passed).toBe(1);
 expect(result.cards.passed+result.cards.failed).toBeLessThanOrEqual(result.cards.submissions);
});
