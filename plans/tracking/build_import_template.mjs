import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const root=fileURLToPath(new URL('../../',import.meta.url));
const scope=process.argv[2]||'all';
const sheetFor={all:null,classes:'LopHoc',students:'HocSinh',topics:'BoDe'};
if(!(scope in sheetFor))throw Error('Unknown template scope');
const wb=Workbook.create();
const guide=wb.worksheets.add('HuongDan');
const instructions=[
 ['IC3 LEARNING — MẪU NHẬP DỮ LIỆU V1'],
 ['Điền dữ liệu từ dòng 2 ở các sheet LopHoc, HocSinh, BoDe. Giữ nguyên hàng tiêu đề.'],
 ['LopHoc: mã lớp dạng 4.1 hoặc 4.G1; Khối là 3, 4 hoặc 5.'],
 ['HocSinh: mã lớp phải có trong LopHoc; mã học sinh ổn định trong cùng lớp, giữ nguyên khi nhập lại.'],
 ['Cột mã là Text để giữ số 0 đầu, ví dụ 001. Không đổi mã chỉ vì sắp xếp lại danh sách.'],
 ['Tên trùng được gắn A/B/C theo thứ tự file lần đầu. Dữ liệu đã có giữ PIN và tên hiển thị.'],
 ['BoDe chỉ nhập danh mục và link chỉnh sửa Google Forms; chưa nhập câu hỏi/đáp án tại đây.'],
 ['Link mẫu: https://docs.google.com/forms/d/ID_TAI_LIEU_FORMS/edit'],
 ['Câu hỏi, đáp án, điểm và Bắt buộc lấy qua bộ xuất Apps Script từ Forms.'],
 ['Bộ đề mới chờ dữ liệu Forms và kiểm tra trước khi mở cho học sinh.'],
 ['Xóa hàng không dùng hoặc để trống; mỗi tệp tối đa 2 MB, tổng tối đa 2000 dòng.'],
 ['Chọn file chỉ để xem trước. Hệ thống chỉ ghi khi giáo viên bấm Xác nhận nhập.'],
 ['Mỗi lô tối đa 5 học sinh; lô đã thành công được giữ nếu mạng lỗi. Có thể thử lại.'],
 ['PIN mới chỉ tải sau khi nhập thành công. Lưu file PIN ở nơi riêng; không chia sẻ toàn lớp.'],
 ['Mẫu trống không chứa lớp/học sinh thử. Không dùng file này nhập điểm hoặc bài nộp cũ.'],
 ['Ví dụ LopHoc: 4.1 | 4 | (ghi chú tùy chọn)'],
 ['Ví dụ HocSinh: 4.1 | 001 | Nguyễn An | (ghi chú tùy chọn)'],
 ['Ví dụ BoDe: DE1 | 4 | Thiết bị | Bàn phím | link chỉnh sửa Forms'],
];
guide.getRange('A1:A18').values=instructions;
if(scope!=='all'){
 guide.getRange('A1').values=[['IC3 — MẪU IMPORT '+sheetFor[scope].toUpperCase()]];
 guide.getRange('A2').values=[['Chỉ điền dữ liệu từ dòng 2 ở sheet '+sheetFor[scope]+'. Các chức năng khác có file mẫu riêng.']];
 guide.getRange('A3').values=[[scope==='students'?'Lớp phải được tạo/nhập trước ở chức năng Lớp học; không cần thêm sheet LopHoc vào file này.':'Chọn đúng nút Import trong chức năng '+(scope==='classes'?'Lớp học':'Bộ đề')+' để nhập file này.']];
}
guide.getRange('A1:A18').format.columnWidth=110;guide.getRange('A1:A18').format.wrapText=true;guide.getRange('A1:A18').format.rowHeight=32;
const definitions=[['LopHoc',['Mã lớp','Khối','Ghi chú'],[20,12,52]],['HocSinh',['Mã lớp','Mã học sinh','Họ và tên','Ghi chú'],[20,20,40,52]],['BoDe',['Mã đề','Khối','Chủ đề','Tên bộ đề','Link chỉnh sửa Google Forms'],[22,12,32,38,80]]];
for(const [name,headers,widths]of definitions.filter(d=>!sheetFor[scope]||d[0]===sheetFor[scope])){
 const s=wb.worksheets.add(name),end=String.fromCharCode(64+headers.length);
 s.getRange(`A1:${end}1`).values=[headers];s.freezePanes.freezeRows(1);s.showGridLines=false;
 s.getRange(`A1:${end}101`).format.font={name:'Arial',size:11,color:'#183C3B'};
 s.getRange(`A1:${end}1`).format.fill='#176D67';s.getRange(`A1:${end}1`).format.font={name:'Arial',size:11,bold:true,color:'#FFFFFF'};s.getRange(`A1:${end}1`).format.rowHeight=30;
 widths.forEach((width,i)=>{const col=String.fromCharCode(65+i);s.getRange(`${col}1:${col}101`).format.columnWidth=width;});
 s.getRange(`A2:${end}101`).setNumberFormat('@');
 if(name!=='HocSinh')s.getRange('B2:B101').dataValidation={rule:{type:'list',values:['3','4','5']}};
}
guide.showGridLines=false;guide.getRange('A1:A18').format.font={name:'Arial',size:11,color:'#183C3B'};guide.getRange('A1').format.fill='#176D67';guide.getRange('A1').format.font={name:'Arial',size:15,bold:true,color:'#FFFFFF'};
const filename={all:'IC3_Import_v1.xlsx',classes:'IC3_LopHoc.xlsx',students:'IC3_HocSinh.xlsx',topics:'IC3_BoDe.xlsx'}[scope];
const target=path.join(root,'apps/web/public/templates/'+filename);await fs.mkdir(path.dirname(target),{recursive:true});
const file=await SpreadsheetFile.exportXlsx(wb);await file.save(target);
await fs.rm(target+'.inspect.ndjson',{force:true});
const out=path.join(root,'outputs/01a258a2-5e28-7743-983f-e14e5d7a3a10');await fs.mkdir(out,{recursive:true});await fs.copyFile(target,path.join(out,filename));
const png=await wb.render({sheetName:'HuongDan',range:'A1:A10',scale:1,format:'png'});await fs.writeFile(path.join(out,'import_template.png'),new Uint8Array(await png.arrayBuffer()));
console.log('Created blank IC3 import template (4 sheets).');
