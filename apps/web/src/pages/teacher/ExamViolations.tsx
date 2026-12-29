import{useEffect,useState}from'react';
import{Button}from'../../components/ui/button';
import{examClient, type ExamViolationRow}from'../../lib/examClient';
import{useEditorConfirm}from'./components/EditorDialog';
import'./exam.css';

export default function ExamViolations({day,classId}:{day:string;classId?:string}){
 const[rows,setRows]=useState<ExamViolationRow[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[resetting,setResetting]=useState(false);
 const{ask,confirmation}=useEditorConfirm();
 async function load(){setLoading(true);setError('');try{setRows(await examClient.listViolations(day,classId));}catch(e){setError(e instanceof Error?e.message:'Chưa tải được nhật ký vi phạm.');}finally{setLoading(false);}}
 useEffect(()=>{void load();},[day,classId]);
 async function reset(row:ExamViolationRow){if(!await ask(`Mở khóa bài thi của ${row.name}?`,'Mở khóa'))return;setResetting(true);try{await examClient.reset(row.studentId,row.topicId,day);await load();}catch(e){setError(e instanceof Error?e.message:'Chưa mở khóa được.');}finally{setResetting(false);}}
 if(!error&&!rows.length)return null;
 return<section className="exam-violations">
  {rows.length>0&&<div className="exam-violations-head">Vi phạm chế độ thi ({rows.length})</div>}
  {error&&<p role="alert" className="exam-error">{error}</p>}
  {rows.length>0&&<div className="exam-violation-list">{rows.map(row=>{
   const kinds=row.log.filter(item=>item.counted!==false).reduce((map,item)=>({...map,[item.kind]:((map as Record<string,number>)[item.kind]||0)+1}),{} as Record<string,number>);
   const labels:{[key:string]:string}={roi_trang:'rời trang',chuot_phai:'chuột phải',toan_man_hinh:'thoát toàn màn hình',phim_tat:'phím/chụp màn hình'};
   return<article key={row.studentId+'/'+row.topicId}><div><b>{row.name}</b>{row.state==='dead'?<span className="exam-cancelled">Bị hủy · {row.count} vi phạm</span>:<span>⚠ {row.count} lần · {row.topicId}</span>}<small>{Object.entries(kinds).map(([kind,count])=>`${labels[kind]||kind} ×${count}`).join(', ')}</small></div>{row.state==='dead'&&<Button size="sm"variant="outline"disabled={resetting}onClick={()=>void reset(row)}>Mở khóa</Button>}</article>;
  })}</div>}
  {confirmation}
 </section>;
}
