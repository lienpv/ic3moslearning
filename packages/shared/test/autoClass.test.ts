import {expect,it} from 'vitest';import {autoClassFor} from '../src/timetable';
it('selects using Vietnam school time regardless of the computer timezone',()=>{
 const v={name:'School',from:'2026-10-01',cells:{'1':['4.2','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}};
 expect(autoClassFor([v],['07h30-08h05'],new Date('2026-10-12T00:45:00Z'))).toBe('4.2');
 expect(autoClassFor([v],['07h30-08h05'],new Date('2026-10-12T01:05:00Z'))).toBeNull();
});
