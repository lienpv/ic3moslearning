// @vitest-environment jsdom
import React from 'react';
import {beforeAll,afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import read from 'read-excel-file/browser';
import write from 'write-excel-file/browser';
import ExcelImportPanel from './ExcelImportPanel';
import {TeacherWorkspace} from './TeacherWorkspace';
import {MemoryRouter} from 'react-router-dom';
vi.mock('read-excel-file/browser',()=>({default:vi.fn()}));
vi.mock('write-excel-file/browser',()=>({default:vi.fn()}));
const book=(count=7)=>[
 {sheet:'LopHoc',data:[['Mã lớp','Khối','Ghi chú'],['4.1',4,'']]},
 {sheet:'HocSinh',data:[['Mã lớp','Mã học sinh','Họ và tên','Ghi chú'],...Array.from({length:count},(_,i)=>['4.1',String(i+1).padStart(3,'0'),'Học sinh '+i,''])]},
];
const rows=(start:number,count:number)=>Array.from({length:count},(_,i)=>({id:'id-'+(start+i),className:'4.1',externalId:String(start+i+1).padStart(3,'0'),fullName:'Học sinh '+(start+i),created:true}));
beforeAll(()=>{
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});
 Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}});
 Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:synthetic'});
 Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.clearAllMocks();});
function prepare(count=7){
 vi.mocked(read).mockResolvedValue(book(count));vi.mocked(write).mockReturnValue({toBlob:async()=>new Blob(['synthetic']),toFile:async()=>{}});
 vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
}
async function choose(){fireEvent.change(screen.getByLabelText('Chọn file Excel'),{target:{files:[new File(['synthetic'],'data.xlsx')]}});await screen.findByRole('button',{name:'Xác nhận nhập dữ liệu'});}
const preview=(count:number)=>({issues:[],counts:{newClasses:1,newStudents:count,existingStudents:0,newTopics:0},students:rows(0,count)});
it('retries lost responses with identical receipt/PIN input and warns after a partial download becomes stale',async()=>{
 prepare();const requests:{offset:number;requestId:string;pins:string[]}[]=[];let attempt=0;
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/preview'))return Response.json(preview(7));
  const input=JSON.parse(init!.body as string);requests.push(input);attempt++;
  if(attempt===1||attempt===3)throw Error('Synthetic lost response');
  return Response.json({students:input.offset===0?rows(0,5):rows(5,2)});
 }));
 const onClose=vi.fn(),imported=vi.fn(),confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 render(<ExcelImportPanel onClose={onClose} onImported={imported}/>);await choose();
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập dữ liệu'}));await screen.findByRole('button',{name:'Thử lại, nhập tiếp'});
 fireEvent.click(screen.getByRole('button',{name:'Thử lại, nhập tiếp'}));await screen.findByText('PIN cho 5 học sinh vừa tạo');await waitFor(()=>expect(screen.getByRole('button',{name:'Tải file PIN mới'}).hasAttribute('disabled')).toBe(false));
 fireEvent.click(screen.getByRole('button',{name:'Tải file PIN mới'}));await screen.findByRole('button',{name:'Tải lại file PIN'});
 fireEvent.click(screen.getByRole('button',{name:'Thử lại, nhập tiếp'}));await waitFor(()=>expect(imported).toHaveBeenCalledTimes(1));
 fireEvent.click(screen.getByRole('button',{name:'Đóng nhập Excel'}));expect(confirm).toHaveBeenCalledTimes(1);expect(onClose).not.toHaveBeenCalled();
 expect(requests[0].requestId).toBe(requests[1].requestId);expect(requests[0].pins).toEqual(requests[1].pins);expect(requests[2].requestId).toBe(requests[3].requestId);expect(requests[2].pins).toEqual(requests[3].pins);
 fireEvent.click(screen.getByRole('button',{name:'Tải file PIN mới'}));await screen.findByRole('button',{name:'Tải lại file PIN'});
 const exported=vi.mocked(write).mock.calls.at(-1)![0] as unknown as {type:unknown;value:unknown}[][];expect(exported).toHaveLength(8);expect(exported[1][1]).toMatchObject({type:String,value:'001'});expect(exported.slice(1).every(row=>row[3].type===String&&/^\d{4}$/.test(String(row[3].value)))).toBe(true);
});
it('retains the dialog and new PINs when refreshing the overview fails after the final commit',async()=>{
 prepare(1);let overviewCalls=0;
 vi.mocked(read).mockResolvedValue(book(1).filter(s=>s.sheet==='HocSinh'));
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(url.endsWith('/catalog')){if(++overviewCalls===1)return Response.json({classes:[{id:'c1',name:'4.1',grade:4,note:'',locked:true,students:0}],students:[],topics:[]});throw Error('Synthetic refresh failure');}
  if(url.endsWith('/preview'))return Response.json(preview(1));return Response.json({students:rows(0,1)});
 }));
 render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={{kind:'teacher',id:'test',displayName:'Synthetic',schoolId:'test'}}/></MemoryRouter>);
 const open=await screen.findByRole('button',{name:'Import học sinh'});await waitFor(()=>expect(open.hasAttribute('disabled')).toBe(false));fireEvent.click(open);await screen.findByLabelText('Chọn file Excel');await choose();
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập dữ liệu'}));await waitFor(()=>expect(overviewCalls).toBe(2));
 expect(await screen.findByRole('button',{name:'Tải file PIN mới'})).toBeTruthy();expect(screen.getByRole('dialog')).toBeTruthy();
});
