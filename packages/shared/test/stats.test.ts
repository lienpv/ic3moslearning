import {it,expect} from 'vitest';
import {teachingGrid,headcountReport} from '../src/stats';
import {normalizePeriods} from '../src/periods';

it('builds teaching grid totals including make-up and empty-slot sessions',()=>{
 const grid=teachingGrid({month:'2026-10',today:'2026-10-05',assume:false,versions:[],sessions:[
  {day:'2026-10-05',className:'4.1',slot:'S1',periods:2,makeUp:false},
  {day:'2026-10-06',className:'4.1',slot:'S4',periods:1,makeUp:true},
  {day:'2026-10-07',className:'4.1',slot:'',periods:1,makeUp:false},
 ]});
 expect(grid.monthTotal).toBe(4);
 const monday=grid.weeks.find(week=>week.days.some(day=>day.date==='2026-10-05'));
 expect(monday?.days.find(day=>day.date==='2026-10-05')?.cells[0]?.className).toBe('4.1');
 expect(monday?.days.find(day=>day.date==='2026-10-05')?.cells[1]?.className).toBe('4.1');
});

it('normalizes periods and reports initial/current headcount with reasons',()=>{
 expect(normalizePeriods([{from:null,off:'2026-10-01'},{from:'2026-10-01',off:null}])).toEqual([{from:null,off:null}]);
 const report=headcountReport({month:'2026-10',notes:{c1:'Ghi chú'},classes:[{id:'c1',name:'4.1',students:[
  {periods:[{from:'2026-10-12',off:null}]},
  {periods:[{from:'2026-09-01',off:'2026-10-01'}, {from:'2026-10-25',off:null}]},
 ]}]});
 expect(report.rows[0].initial).toBe(1);
 expect(report.rows[0].current).toBe(2);
 expect(report.rows[0].reasons.join(' ')).toContain('+1 bổ sung');
 expect(report.rows[0].reasons.join(' ')).toContain('+1 học lại');
 expect(report.total.delta).toBe(1);
 expect(report.rows[0].note).toBe('Ghi chú');
});
