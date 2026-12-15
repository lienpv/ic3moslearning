import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=path.resolve('supabase/tests/api/fixtures/export');
const read=async name=>JSON.parse(await fs.readFile(path.join(dir,name),'utf8'));
const classes=await read('classes.json'), topics=await read('topics.json');
const submissions=await read('submissions.json'), ai=await read('ai.json');
const all=[];
for(const topic of topics){const q=await read(`questions/${topic.id}.json`);assert.equal(q.id,topic.id);all.push(...q.items);}
assert(classes.some(c=>new Set(c.students).size<c.students.length),'Missing duplicate names');
assert(classes.some(c=>c.per?.some(p=>p.p.length>1)),'Missing re-enrollment');
assert(classes.some(c=>c.khoa===false)&&classes.some(c=>!Object.hasOwn(c,'khoa')),'Missing lock cases');
for(const type of ['mc','cb','grid','hot'])assert(all.some(q=>q.t===type),`Missing ${type}`);
assert(all.some(q=>q.required===true)&&all.some(q=>q.required===false),'Required/optional cases');
assert(all.some(q=>q.key===null),'Missing invalid topic');
assert(all.some(q=>!Object.hasOwn(q,'required')),'Missing legacy required fallback case');
assert(submissions.some(s=>s.got===0)&&submissions.some(s=>s.kq==='Bị hủy'&&s.got===null),'Score/null cases');
assert(submissions.some(s=>!classes.find(c=>c.lop===s.lop)?.students.includes(s.name)),'Missing unmatched name');
for(const s of submissions){assert(Number.isFinite(Date.parse(s.ts)));assert.equal(Number(s.key.split('_').at(-1)),Date.parse(s.ts),'Timestamp/key mismatch');}
assert(ai.some(a=>a.ver===a.expectedVer)&&ai.some(a=>a.ver!==a.expectedVer),'AI revision cases');
const grid=all.find(q=>q.t==='grid');assert.equal(grid.points,grid.key.rows.reduce((sum,r)=>sum+r.p,0));
const regions=(await read('hotspots.json')).flatMap(t=>t.regions);assert(regions.every(r=>r.x+r.w<=100&&r.y+r.h<=100));
console.log(JSON.stringify({classes:classes.length,topics:topics.length,questions:all.length,submissions:submissions.length,checks:'all required cases present',synthetic:true}));
