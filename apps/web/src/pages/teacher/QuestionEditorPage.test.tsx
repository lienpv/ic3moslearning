// @vitest-environment jsdom
import React from 'react';
import {beforeAll,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup,within,act} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import QuestionEditorPage from './QuestionEditorPage';

const topic:any={id:'t',grade:4,subject:'Thiết bị',title:'Bài 1',kind:'teacher',questions:2,formId:null,ready:false,canEdit:true,version:1};
const questions:any[]=[
 {id:'q1',position:0,qtype:'mc',body:'Câu thứ nhất',options:[{text:'Đáp án A',image:null},{text:'Đáp án B',image:null}],answer:[0],required:false,points:1,image:null,rows:null},
 {id:'q2',position:1,qtype:'cb',body:'Câu thứ hai',options:[{text:'Mục 1',image:null},{text:'Mục 2',image:null}],answer:[0,1],required:true,points:2,image:null,rows:null}
];

beforeAll(()=>{
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});
 Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}});
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it('loads shared questions read-only and previews choices with correct answer markers',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({version:1,questions})));
 render(<MemoryRouter><QuestionEditorPage topic={{...topic,kind:'shared',canEdit:false,formId:'FORM_SHARED_12345'}} onChanged={()=>{}}/></MemoryRouter>);
 await screen.findByText('Đáp án A');
 expect(screen.getByText('Đáp án B')).toBeTruthy();
 expect(screen.getAllByText('Đúng').length).toBeGreaterThanOrEqual(1);
 expect(screen.queryByRole('button',{name:'Nhập từ Google Forms'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Xem câu hỏi 1'}));
 expect(screen.getByLabelText('Câu hỏi').matches(':disabled')).toBe(true);
 expect(screen.queryByRole('button',{name:'Lưu câu hỏi'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Thêm câu hỏi'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Xóa câu hỏi 1'})).toBeNull();
});

it('sends the exact complete order with its loaded version only after choosing move',async()=>{
 const writes:any[]=[];let list=questions;
 vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));list=[questions[1],questions[0]];return new Response(null,{status:204});}return Response.json({version:1,questions:list});}));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:'Đưa câu hỏi 1 xuống'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0]).toMatchObject({ids:['q2','q1'],version:1});
 expect(writes[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
});

it('edits inline and retains optional draft and version on a server rejection',async()=>{
 let reads=0;
 vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{if(init?.method==='PUT')return Response.json({error:'Bộ đề đã thay đổi.'},{status:409});reads++;return Response.json({version:1,questions});}));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:'Sửa câu hỏi 1'}));
 const editor=screen.getByRole('region',{name:'Sửa câu hỏi'});
 expect((within(editor).getByLabelText('Bắt buộc')as HTMLInputElement).checked).toBe(false);
 fireEvent.change(within(editor).getByLabelText('Câu hỏi'),{target:{value:'Bản đang sửa'}});
 fireEvent.click(within(editor).getByRole('button',{name:'Lưu câu hỏi'}));
 expect(await within(editor).findByRole('alert')).toHaveProperty('textContent','Bộ đề đã thay đổi.');
 expect((within(editor).getByLabelText('Câu hỏi')as HTMLTextAreaElement).value).toBe('Bản đang sửa');
 expect(reads).toBe(1);
});

it('duplicates a question using POST with the current version',async()=>{
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(init?.method==='POST'){writes.push({url,body:JSON.parse(String(init.body))});return Response.json({id:'q3',version:2},{status:201});}
  return Response.json({version:1,questions});
 }));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:'Nhân bản câu hỏi 1'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].url).toBe('/api/teacher/topics/t/questions');
 expect(writes[0].body).toMatchObject({qtype:'mc',body:'Câu thứ nhất',version:1,required:false,answer:[0]});
 expect(writes[0].body.requestId).toMatch(/^[a-f0-9-]{36}$/);
});

it('opens Google Forms import directly inside the question editor page',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(url.endsWith('/forms/config'))return Response.json({clientId:null});
  return Response.json({version:1,questions:[]});
 }));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:'Nhập từ Google Forms'}));
 expect(await screen.findByRole('dialog')).toBeTruthy();
 expect(screen.getByLabelText('Link Google Forms')).toBeTruthy();
});

it('ignores a slow response belonging to the previous topic',async()=>{
 let release!:(value:Response)=>void;
 const old=new Promise<Response>(resolve=>{release=resolve;});
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/t/questions')?old:Response.json({version:2,questions:[{...questions[0],id:'new',body:'Câu topic mới'}]})));
 const view=render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 view.rerender(<MemoryRouter><QuestionEditorPage topic={{...topic,id:'new'}} onChanged={()=>{}}/></MemoryRouter>);
 await screen.findByText('Câu topic mới');
 await act(async()=>{release(Response.json({version:1,questions}));});
 expect(screen.queryByText('Câu thứ nhất')).toBeNull();
});

it('shows safe notices for unknown and malformed legacy questions without enabling an incompatible editor',async()=>{
 const legacy=[{...questions[0],id:'unk',qtype:'unknown',body:'Câu dạng cũ lạ'},{...questions[0],id:'bad-options',body:'Lựa chọn cũ lỗi',options:{broken:true}},{...questions[0],id:'bad-key',body:'Đáp án vượt chỉ số',answer:[7]}];
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({version:1,questions:legacy})));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 await screen.findByText('Câu dạng cũ lạ');
 expect(screen.queryByText('Câu bảng')).toBeNull();
 expect(screen.getAllByRole('note')).toHaveLength(3);
 for(let i=1;i<=3;i++)expect((screen.getByRole('button',{name:'Sửa câu hỏi '+i})as HTMLButtonElement).disabled).toBe(true);
 expect(screen.queryByRole('dialog')).toBeNull();
});

it('auto-opens bank question picker when ?chon-cau-hoi=1 is present',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(url.endsWith('/api/teacher/question-bank'))return Response.json({programs:[],subjects:[],tests:[]});
  return Response.json({version:1,questions});
 }));
 render(<MemoryRouter initialEntries={['/giao-vien/bo-de/t?chon-cau-hoi=1']}><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 expect(await screen.findByRole('dialog')).toBeTruthy();
 expect(screen.getByText(/Lấy câu hỏi từ ngân hàng đề/)).toBeTruthy();
});

it('supports quick-select by question type and bulk delete confirmation',async()=>{
 const writes:any[]=[];
 const list=[
  ...questions,
  {id:'q3',position:2,qtype:'cb',body:'Câu nhiều đáp án thứ hai',options:[{text:'1',image:null},{text:'2',image:null}],answer:[0,1],required:true,points:1,image:null,rows:null},
 ];
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/questions/bulk-delete')){
   writes.push(JSON.parse(String(init?.body)));
   return Response.json({version:2,deleted:1});
  }
  return Response.json({version:1,questions:list});
 }));
 render(<MemoryRouter><QuestionEditorPage topic={topic} onChanged={()=>{}}/></MemoryRouter>);
 await screen.findByText('Câu nhiều đáp án thứ hai');

 const toolbar=screen.getByRole('region',{name:'Chọn nhanh và xóa hàng loạt'});
 fireEvent.click(within(toolbar).getByRole('button',{name:/Nhiều đáp án/}));
 expect(screen.getByRole('button',{name:'Xóa 2 câu đã chọn'})).toBeTruthy();

 // Uncheck one question before deleting
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn câu hỏi 2'}));
 fireEvent.click(screen.getByRole('button',{name:'Xóa 1 câu đã chọn'}));
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Xóa 1 câu'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0]).toMatchObject({version:1,ids:['q3']});
 expect(writes[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
});
