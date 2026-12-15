import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Workbook, SpreadsheetFile } from "@oai/artifact-tool";

const root = fileURLToPath(new URL('../../',import.meta.url));
const out = path.join(root, "outputs/01a258a2-5e28-7743-983f-e14e5d7a3a10");
const outputFile=path.join(root,"plans/tracking/IC3_Task_Tracker.xlsx");
try{await fs.access(outputFile);if(!process.argv.includes("--rebuild"))throw new Error("Tệp theo dõi đã tồn tại. Không tạo lại để tránh mất tiến độ đã cập nhật; --rebuild chỉ dành cho tái tạo có chủ đích.");}catch(e){if(e.code!=="ENOENT")throw e;}
const data = JSON.parse(await fs.readFile(path.join(root,"plans/tracking/tasks.json"),"utf8"));
const {tasks,phases,files}=data;
const first=7,last=first+tasks.length-1;
const ids=new Map(tasks.map((t,i)=>[t.id,first+i]));
if(ids.size!==tasks.length)throw Error("Duplicate task ID");
for(const [i,t]of tasks.entries())for(const dep of t.deps)if(!ids.has(dep)||ids.get(dep)>=first+i)throw Error("Invalid dependency "+t.id+" / "+dep);
const sourceSet=new Set(tasks.flatMap(t=>t.source.split(";")));
let sourceCount=0;
for(const [p,file]of Object.entries(files)){
 const text=await fs.readFile(path.join(root,"plans",file),"utf8");
 for(const m of text.matchAll(/^#{2,3} Task ([0-9.]+):/gm)){sourceCount++;if(!sourceSet.has(p+"/"+m[1]))throw Error("Unmapped source task "+p+"/"+m[1]);}
}
const wb=Workbook.create();
const summary=wb.worksheets.add("Tong quan");
const detail=wb.worksheets.add("Cong viec");
for(const s of [summary,detail]){s.showGridLines=false;s.getRange(s===summary?"A1:I38":`A1:N${last}`).format.font={name:"Arial",size:10,color:"#172033"};s.tabColor=s===summary?"#243B53":"#5E7288";}
const statuses=["Chưa làm","Đang làm","Chờ xử lý","Chờ nghiệm thu","Hoàn tất"];
detail.getRange("A2").values=[["IC3 — DANH MỤC CÔNG VIỆC"]];
detail.getRange("A2").format.font={name:"Arial",size:15,bold:true,color:"#172033"};
detail.getRange("A3").values=[["Cập nhật các cột màu vàng nhạt. Lọc Điều kiện để chọn việc tiếp theo."]];
detail.getRange("A4").values=[["Hoàn tất cần đủ phụ thuộc, ngày kết thúc và bằng chứng. Không sửa mã task."]];
const headers=["Mã","Giai đoạn","Công việc","Trạng thái","Người phụ trách","Phụ thuộc","Kết quả cần kiểm tra","Nguồn kế hoạch","Bắt đầu","Kết thúc","Bằng chứng / liên kết","Ghi chú / vướng mắc","Điều kiện","Đủ hồ sơ (1/0)"];
detail.getRange("A6:N6").values=[headers];
detail.getRange(`A${first}:N${last}`).values=tasks.map(t=>[t.id,t.phase,t.title,t.status,null,t.deps.join(", "),t.check,t.source,null,null,null,null,null,null]);
const table=detail.tables.add(`A6:N${last}`,true,"IC3Tasks");
table.showFilterButton=true;
detail.getRange(`A7:N${last}`).format.fill="#FFFFFF";
detail.freezePanes.freezeRows(6);
detail.freezePanes.freezeColumns(2);
const widths=[12,29,45,20,22,31,68,30,14,14,36,42,29,16];
for(let i=0;i<widths.length;i++)detail.getRange(`${String.fromCharCode(65+i)}1:${String.fromCharCode(65+i)}${last}`).format.columnWidth=widths[i];
for(const [i,t]of tasks.entries()){const lines=Math.max(1,Math.ceil(t.title.length/45),Math.ceil(t.check.length/68),Math.ceil(t.source.length/30),Math.ceil(t.deps.join(", ").length/31));detail.getRange(`A${first+i}:N${first+i}`).format.rowHeight=Math.max(32,lines*15+10);}
detail.getRange(`A7:M${last}`).format.verticalAlignment="center";
detail.getRange(`B7:H${last}`).format.wrapText=true;
detail.getRange(`K7:L${last}`).format.wrapText=true;
detail.getRange(`I7:J${last}`).setNumberFormat("dd/mm/yyyy");
detail.getRange(`D7:E${last}`).format.fill="#FFF4D6";
detail.getRange(`I7:L${last}`).format.fill="#FFF4D6";
detail.getRange(`D7:D${last}`).dataValidation={rule:{type:"list",values:statuses}};
detail.getRange("A6:N6").format={fill:"#243B53",font:{name:"Arial",size:10,bold:true,color:"#FFFFFF"},wrapText:true,horizontalAlignment:"center",verticalAlignment:"center",rowHeight:34};
detail.getRange(`N7:N${last}`).formulas=tasks.map((_,i)=>{const r=first+i;return [`=IF(AND(D${r}="Hoàn tất",J${r}<>"",K${r}<>""),1,0)`]});
function ancestors(id,seen=new Set()){for(const d of tasks[ids.get(id)-first].deps){if(!seen.has(d)){seen.add(d);ancestors(d,seen);}}return [...seen];}
const formulas=tasks.map((t,i)=>{
const r=first+i;
const parents=ancestors(t.id);
const deps=parents.length?"AND("+parents.map(d=>`INDEX($N$${first}:$N$${last},MATCH("${d}",$A$${first}:$A$${last},0))=1`).join(",")+")":"TRUE";
return [`=IF(${deps},IF(D${r}="Hoàn tất",IF(OR(J${r}="",K${r}=""),"Thiếu ngày/bằng chứng","Đã hoàn tất"),IF(D${r}="Chờ xử lý","Cần gỡ vướng",IF(D${r}="Chờ nghiệm thu","Chờ bạn nghiệm thu",IF(D${r}="Đang làm","Đang thực hiện","Có thể bắt đầu")))),"Chờ phụ thuộc")`];
});
detail.getRange(`M7:M${last}`).formulas=formulas;
for(const [status,fill]of [["Chưa làm","#EEF1F5"],["Đang làm","#DBEAFE"],["Chờ xử lý","#FEE2E2"],["Chờ nghiệm thu","#FEF3C7"],["Hoàn tất","#DCFCE7"]]){
 detail.getRange(`D7:D${last}`).conditionalFormats.addCustom(`D7="${status}"`,{fill});
}
detail.getRange(`M7:M${last}`).conditionalFormats.addCustom('M7="Thiếu ngày/bằng chứng"',{fill:"#FEE2E2",font:{bold:true,color:"#991B1B"}});
detail.getRange(`M7:M${last}`).conditionalFormats.addCustom('M7="Có thể bắt đầu"',{fill:"#DBEAFE",font:{color:"#1D4ED8"}});
detail.getRange(`M7:M${last}`).conditionalFormats.addCustom('M7="Đã hoàn tất"',{fill:"#DCFCE7"});
summary.getRange("A2").values=[["IC3 — THEO DÕI TRIỂN KHAI"]];
summary.getRange("A2").format.font={name:"Arial",size:15,bold:true,color:"#172033"};
summary.getRange("A3").values=[["Một trường, khoảng 130 học sinh đồng thời. Cloudflare Pages + Supabase."]];
summary.getRange("A4").values=[["Lập ngày 15/12/2026. Tiến độ bên dưới tính từ sheet Cong viec."]];
summary.getRange("A6").values=[["Cập nhật Trạng thái, Người phụ trách, ngày, bằng chứng và ghi chú tại Cong viec."]];
summary.getRange("A7:I7").values=[["Giai đoạn","Tổng","Hoàn tất","Đang làm","Chờ nghiệm thu","Chờ xử lý","Chưa làm","Thiếu hồ sơ","% hoàn tất"]];
for(let i=0;i<phases.length;i++){
const r=8+i,phase=phases[i][1];
summary.getRange("A"+r).values=[[phase]];
const phaseRange=`'Cong viec'!$B$${first}:$B$${last}`,statusRange=`'Cong viec'!$D$${first}:$D$${last}`,conditionRange=`'Cong viec'!$M$${first}:$M$${last}`;
summary.getRange(`B${r}:I${r}`).formulas=[[
`=COUNTIF(${phaseRange},A${r})`,
`=COUNTIFS(${phaseRange},A${r},${conditionRange},"Đã hoàn tất")`,
`=COUNTIFS(${phaseRange},A${r},${statusRange},"Đang làm")`,
`=COUNTIFS(${phaseRange},A${r},${statusRange},"Chờ nghiệm thu")`,
`=COUNTIFS(${phaseRange},A${r},${statusRange},"Chờ xử lý")`,
`=COUNTIFS(${phaseRange},A${r},${statusRange},"Chưa làm")`,
`=COUNTIFS(${phaseRange},A${r},${statusRange},"Hoàn tất")-C${r}`,
`=IF(B${r}=0,0,C${r}/B${r})`
]];
}
summary.getRange("A16").values=[["TỔNG"]];
summary.getRange("B16:H16").formulas=[["=SUM(B8:B15)","=SUM(C8:C15)","=SUM(D8:D15)","=SUM(E8:E15)","=SUM(F8:F15)","=SUM(G8:G15)","=SUM(H8:H15)"]];
summary.getRange("I16").formulas=[["=IF(B16=0,0,C16/B16)"]];
summary.getRange("A18").values=[["Hoàn tất chỉ tính khi đủ phụ thuộc, ngày kết thúc và bằng chứng."]];
summary.getRange("A19").values=[["Có thể bắt đầu"]];
summary.getRange("B19").formulas=[[`=COUNTIF('Cong viec'!$M$${first}:$M$${last},"Có thể bắt đầu")`]];
summary.getRange("A20").values=[["Lọc cột Điều kiện = Có thể bắt đầu để thấy task tiếp theo."]];
summary.getRange("A22").values=[["Các trạng thái được chọn: Chưa làm, Đang làm, Chờ xử lý, Chờ nghiệm thu, Hoàn tất."]];
summary.getRange("A24").values=[["Nguồn kế hoạch"]];
summary.getRange("A24").format.font={bold:true,color:"#243B53"};
let sr=25;
for(const [p,file]of Object.entries(files)){summary.getRange(`A${sr}:B${sr}`).values=[[p,file]];sr++;}
summary.getRange("A33").values=[["P2/7 là Task 7 của Plan 2. P0/0.2 là Task 0.2 của Plan 0."]];
summary.getRange("A34").values=[["Mọi task khởi tạo Chưa làm; chưa có kết quả triển khai hoặc đo tải."]];
summary.getRange("A35").values=[["Ngày bắt đầu/kết thúc để trống tới khi thực hiện; không phải lịch cam kết."]];
summary.getRange("A36").values=[["Danh mục và tiêu chí chi tiết: plans/TASK_TRACKER.md trong dự án."]];
summary.getRange("A7:I7").format={fill:"#243B53",font:{name:"Arial",size:10,bold:true,color:"#FFFFFF"},wrapText:true,horizontalAlignment:"center",verticalAlignment:"center",rowHeight:34};
summary.getRange("A8:I16").format.rowHeight=26;
summary.getRange("A16:I16").format.fill="#E7ECF2";
summary.getRange("A16:I16").format.font={bold:true};
summary.getRange("I8:I16").setNumberFormat("0%");
summary.getRange("B8:H19").setNumberFormat("0");
summary.getRange("B8:I19").format.horizontalAlignment="right";
summary.getRange("H8:H16").conditionalFormats.add("cellIs",{operator:"greaterThan",formula:0,format:{fill:"#FEE2E2",font:{bold:true,color:"#991B1B"}}});
const sw=[31,12,13,14,19,16,14,16,15];
for(let i=0;i<sw.length;i++)summary.getRange(`${String.fromCharCode(65+i)}1:${String.fromCharCode(65+i)}38`).format.columnWidth=sw[i];
summary.getRange("A25:B31").format.rowHeight=21;
summary.getRange("A25:B31").format.font={size:9,color:"#526174"};
wb.recalculate();
const get=(s,a)=>s.getRange(a).values[0][0];
function assert(ok,message){if(!ok)throw Error(message);}
assert(get(summary,"B16")===tasks.length,"Wrong task total");
assert(get(summary,"C16")===0,"Invented completion");
assert(get(summary,"B19")===2,"Wrong initial ready count");
function setDone(id,proof=true){const r=ids.get(id);detail.getRange("D"+r).values=[["Hoàn tất"]];if(proof){detail.getRange("J"+r).values=[[new Date("2026-12-15T00:00:00Z")]];detail.getRange("K"+r).values=[["Kiểm tra tạm — sẽ phục hồi"]];}}
setDone("CB-01",false);wb.recalculate();
assert(get(summary,"C16")===0,"Unproven done counted");
assert(get(detail,"M"+ids.get("CB-01"))==="Thiếu ngày/bằng chứng","Missing evidence not surfaced");
setDone("CB-01");setDone("CB-04");wb.recalculate();
assert(get(detail,"M"+ids.get("NT-01"))==="Chờ phụ thuộc","One prerequisite masked another");
setDone("CB-02");wb.recalculate();
assert(get(detail,"M"+ids.get("NT-01"))==="Có thể bắt đầu","Ready state not updated");
assert(get(summary,"C16")===3,"Summary does not recalculate");
for(const id of ["CB-01","CB-02","CB-04"]){const r=ids.get(id);detail.getRange("D"+r).values=[["Chưa làm"]];detail.getRange("J"+r).values=[[null]];detail.getRange("K"+r).values=[[null]];}
wb.recalculate();
assert(get(summary,"C16")===0&&get(summary,"B19")===2,"Temporary edits not restored");
await fs.mkdir(out,{recursive:true});
const check=await wb.inspect({kind:"region",sheetId:"Tong quan",range:"A7:I19",maxChars:3500,tableMaxRows:13,tableMaxCols:9});
const errors=await wb.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!",options:{useRegex:true,maxResults:30},maxChars:1500});
await fs.writeFile(path.join(out,"verification.json"),JSON.stringify({taskCount:tasks.length,sourceTaskCount:sourceCount,initialCompleted:get(summary,"C16"),initialReady:get(summary,"B19"),summary:check.ndjson,errors:errors.ndjson},null,2));
const book=await SpreadsheetFile.exportXlsx(wb);
await book.save(path.join(out,"IC3_Task_Tracker.xlsx"));
await fs.copyFile(path.join(out,"IC3_Task_Tracker.xlsx"),outputFile);
for(const [sheetName,range,file]of [["Tong quan","A1:I20","summary.png"],["Cong viec","A5:G12","tasks.png"]]){
 const img=await wb.render({sheetName,range,scale:1.5,format:"png"});await fs.writeFile(path.join(out,file),new Uint8Array(await img.arrayBuffer()));
}
console.log(JSON.stringify({file:path.join(out,"IC3_Task_Tracker.xlsx"),tasks:tasks.length,coveredSourceTasks:sourceCount,completed:get(summary,"C16"),ready:get(summary,"B19"),errorScan:errors.ndjson}));
