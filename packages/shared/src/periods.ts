export interface Period{from:string|null;off:string|null}

export function isActive(periods:readonly Period[],day:string):boolean{
 if(!periods.length)return true;
 return periods.some(period=>(period.from===null||period.from<=day)&&(period.off===null||day<period.off));
}

export function attState(periods:readonly Period[],day:string):{state:'on'}|{state:'off';since:string}|{state:'pre';since:string}{
 if(isActive(periods,day))return {state:'on'};
 if(!periods.length)return {state:'on'};
 const future=periods.map(period=>period.from).filter((from):from is string=>from!==null&&from>day).sort()[0];
 if(future)return {state:'pre',since:future};
 const since=periods.map(period=>period.off).filter((off):off is string=>off!==null&&off<=day).sort().at(-1);
 return since?{state:'off',since}:{state:'pre',since:periods.map(period=>period.from).filter((from):from is string=>from!==null).sort()[0]};
}

export function normalizePeriods(periods:readonly Period[]):Period[]{
 const sorted=[...periods].sort((a,b)=>{
 if(a.from===null&&b.from!==null)return -1;
 if(a.from!==null&&b.from===null)return 1;
 if(a.from===b.from)return 0;
 return (a.from||'').localeCompare(b.from||'');
 });
 const result:Period[]=[];
 for(const period of sorted){
 if(!period.from&&!period.off){result.splice(0,result.length,{from:null,off:null});continue;}
 const last=result.at(-1);
 if(!last){result.push({...period});continue;}
 const overlap=last.off===null||period.from===null||period.from<=last.off;
 if(overlap){
 if(last.from===null||period.from===null)last.from=null;
 if(last.off===null||period.off===null)last.off=null;
 else last.off=last.off>period.off?last.off:period.off;
 }else result.push({...period});
 }
 return result;
}

export function endPeriod(periods:readonly Period[],day:string):Period[]{
 if(!isActive(periods,day))throw Error('Em này chưa đang học vào ngày đó');
 if(!periods.length)return [{from:null,off:day}];
 return normalizePeriods(periods.map(period=>(period.from===null||period.from<=day)&&(period.off===null||day<period.off)?{...period,off:day}:period));
}

export function startPeriod(periods:readonly Period[],day:string):Period[]{
 if(isActive(periods,day))throw Error('Em này đang học vào ngày đó');
 return normalizePeriods([...periods,{from:day,off:null}]);
}
