import {compareClassNames} from './students.ts';
export interface DashboardAttempt{day:string;score:number|null;passed:boolean|null;taskNo:number;topicId:string;classId:string}
export interface DashboardClass{id:string;name:string}
export interface DashboardTopic{id:string;chude:string;test:string}
export interface DashboardSource{attempts:DashboardAttempt[];classes:DashboardClass[];topics:DashboardTopic[]}
export interface DashboardData{cards:{submissions:number;passed:number;failed:number;average:number};series:{label:string;value:number}[];topTopics:{topicId:string;title:string;count:number;passed:number}[];byClass:{classId:string;name:string;submissions:number;passed:number}[]}

function dateRange(end:string,days:number){const endDate=new Date(end+'T00:00:00Z');return Array.from({length:days},(_,index)=>{const date=new Date(endDate);date.setUTCDate(endDate.getUTCDate()-days+1+index);return date.toISOString().slice(0,10);});}
export function buildDashboard(source:DashboardSource,endDay:string,days:7|14):DashboardData{
 const range=dateRange(endDay,days);
 const rangeSet=new Set(range);
 const attempts=source.attempts.filter(attempt=>rangeSet.has(attempt.day)&&attempt.score!==null);
 const passed=attempts.filter(attempt=>attempt.passed===true).length;
 const failed=attempts.filter(attempt=>attempt.passed===false).length;
 const average=attempts.length?Math.round(attempts.reduce((sum,attempt)=>sum+(attempt.score||0),0)/attempts.length):0;
 const series=range.map(day=>({label:day.slice(5),value:attempts.filter(attempt=>attempt.day===day).length}));
 const topicMap=new Map<string,{topicId:string;title:string;count:number;passed:number}>();
 for(const attempt of attempts){
  const topic=source.topics.find(item=>item.id===attempt.topicId);
  const title=topic?.test||attempt.topicId;
  const current=topicMap.get(attempt.topicId)||{topicId:attempt.topicId,title,count:0,passed:0};
  current.count++;if(attempt.passed===true)current.passed++;topicMap.set(attempt.topicId,current);
 }
 const topTopics=[...topicMap.values()].sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title,'vi')).slice(0,10);
 const byClass=source.classes.map(cls=>{
  const rows=attempts.filter(attempt=>attempt.classId===cls.id);
  return {classId:cls.id,name:cls.name,submissions:rows.length,passed:rows.filter(attempt=>attempt.passed===true).length};
 }).sort((a,b)=>compareClassNames(a.name,b.name));
 return {cards:{submissions:attempts.length,passed,failed,average},series,topTopics,byClass};
}
