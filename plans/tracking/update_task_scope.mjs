import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {FileBlob,SpreadsheetFile} from '@oai/artifact-tool';
const root=fileURLToPath(new URL('../../',import.meta.url)),file=path.join(root,'plans/tracking/IC3_Task_Tracker.xlsx');
const defs=JSON.parse(await fs.readFile(path.join(root,'plans/tracking/tasks.json'),'utf8')).tasks;
const selected=process.argv.slice(2);if(!selected.length||selected.some(id=>!defs.some(t=>t.id===id)))throw Error('Choose known task IDs');
const wb=await SpreadsheetFile.importXlsx(await FileBlob.load(file)),sheet=wb.worksheets.getItem('Cong viec');
const before=sheet.getRange('A7:N69').values,formulas=sheet.getRange('A7:N69').formulas;
for(const id of selected){const i=before.findIndex(r=>r[0]===id);if(i<0)throw Error('Missing workbook task');const row=i+7,def=defs.find(t=>t.id===id);sheet.getRange('C'+row).values=[[def.title]];sheet.getRange('F'+row).values=[[def.deps.join(', ')]];sheet.getRange('G'+row).values=[[def.check]];sheet.getRange(`A${row}:N${row}`).format.rowHeight=130;}
// Conditions contain the transitive dependency graph, not a live parse of column F.
// Rebuild only these derived formulas, including descendants of the changed tasks.
const byId=new Map(defs.map(t=>[t.id,t]));
function ancestors(id,seen=new Set()){for(const dep of byId.get(id).deps){if(!byId.has(dep))throw Error('Unknown dependency');if(!seen.has(dep)){seen.add(dep);ancestors(dep,seen);}}return [...seen];}
for(let i=0;i<before.length;i++){
 const row=i+7,parents=ancestors(before[i][0]);const ready=parents.length?'AND('+parents.map(id=>`INDEX($N$7:$N$69,MATCH("${id}",$A$7:$A$69,0))=1`).join(',')+')':'TRUE';
 sheet.getRange('M'+row).formulas=[[`=IF(${ready},IF(D${row}="Hoàn tất",IF(OR(J${row}="",K${row}=""),"Thiếu ngày/bằng chứng","Đã hoàn tất"),IF(D${row}="Chờ xử lý","Cần gỡ vướng",IF(D${row}="Chờ nghiệm thu","Chờ bạn nghiệm thu",IF(D${row}="Đang làm","Đang thực hiện","Có thể bắt đầu")))),"Chờ phụ thuộc")`]];
}
wb.recalculate();const after=sheet.getRange('A7:N69').values,afterFormulas=sheet.getRange('A7:N69').formulas;
for(let r=0;r<before.length;r++)for(let c=0;c<12;c++){if(JSON.stringify(formulas[r][c])!==JSON.stringify(afterFormulas[r][c]))throw Error('Unexpected formula change');if(selected.includes(before[r][0])&&[2,5,6].includes(c))continue;if(JSON.stringify(before[r][c])!==JSON.stringify(after[r][c]))throw Error('Progress cell changed');}
const out=path.join(root,'outputs/01a258a2-5e28-7743-983f-e14e5d7a3a10');await fs.mkdir(out,{recursive:true});const saved=await SpreadsheetFile.exportXlsx(wb);await saved.save(path.join(out,'scope-update.xlsx'));await fs.copyFile(path.join(out,'scope-update.xlsx'),file);await fs.copyFile(file,path.join(out,'IC3_Task_Tracker.xlsx'));
console.log(JSON.stringify({updatedScope:selected,preservedProgress:true,completed:wb.worksheets.getItem('Tong quan').getRange('C16').values[0][0],conditions:selected.map(id=>({id,value:sheet.getRange('M'+(before.findIndex(r=>r[0]===id)+7)).values[0][0]}))}));
