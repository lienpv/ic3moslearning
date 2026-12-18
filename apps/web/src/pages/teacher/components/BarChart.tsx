export function BarChart({data}:{data:{label:string;value:number}[]}) {
 const max=Math.max(...data.map(item=>item.value),1);
 return <div className="bar-chart" role="img" aria-label="Biểu đồ cột">
  {data.map((item,index)=>{
   const height=item.value===0?0:Math.max(8,Math.round(item.value/max*100));
   return <div className="bar-column" key={item.label+'-'+index}><span className="bar-value">{item.value}</span><div className="bar-track"><div className="bar-fill" data-testid="bar" style={{height:height+'%'}}/></div><small>{item.label}</small></div>;
  })}
 </div>;
}
