// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import QuestionForm from './QuestionForm';
import {ApiError} from '../../../lib/api';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

function fill(){
 fireEvent.change(screen.getByLabelText('Câu hỏi'),{target:{value:'Chọn thiết bị'}});
 fireEvent.change(screen.getByLabelText('Nội dung lựa chọn 1'),{target:{value:'Bàn phím'}});
 fireEvent.change(screen.getByLabelText('Nội dung lựa chọn 2'),{target:{value:'Màn hình'}});
}

it('defaults to required and limits MC to one correct answer while retaining an explicit optional flag',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 render(<QuestionForm onSave={save} onClose={()=>{}}/>);
 expect((screen.getByLabelText('Bắt buộc')as HTMLInputElement).checked).toBe(true);
 fill();
 fireEvent.click(screen.getByLabelText('Đáp án đúng 1'));
 fireEvent.click(screen.getByLabelText('Đáp án đúng 2'));
 expect((screen.getByLabelText('Đáp án đúng 1')as HTMLInputElement).checked).toBe(false);
 fireEvent.click(screen.getByLabelText('Bắt buộc'));
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await waitFor(()=>expect(save).toHaveBeenCalledOnce());
 expect(save.mock.calls[0][0]).toMatchObject({qtype:'mc',required:false,body:'Chọn thiết bị',answer:[1]});
});

it('supports multiple checkbox correct answers and keeps a saved optional value when editing',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 render(<QuestionForm initial={{id:'q',qtype:'cb',required:false,body:'Chọn nhiều',image:null,options:[{text:'A',image:null},{text:'B',image:null}],answer:[0],rows:null,points:2,position:0}} onSave={save} onClose={()=>{}}/>);
 expect((screen.getByLabelText('Bắt buộc')as HTMLInputElement).checked).toBe(false);
 fireEvent.click(screen.getByLabelText('Đáp án đúng 2'));
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await waitFor(()=>expect(save).toHaveBeenCalledOnce());
 expect(save.mock.calls[0][0]).toMatchObject({qtype:'cb',answer:[0,1],required:false});
});

it('requires every grid row key using the matrix editor and sums row points',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 render(<QuestionForm onSave={save} onClose={()=>{}}/>);
 fill();
 fireEvent.change(screen.getByLabelText('Loại câu hỏi'),{target:{value:'grid'}});
 fireEvent.click(screen.getByLabelText('Bắt buộc'));
 fireEvent.change(screen.getByLabelText('Nội dung dòng 1'),{target:{value:'Đầu vào'}});
 fireEvent.change(screen.getByLabelText('Điểm dòng 1'),{target:{value:'2'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent',expect.stringContaining('dòng 1'));
 expect(save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByLabelText('Đáp án đúng dòng 1 cột 1'));
 fireEvent.click(screen.getByRole('button',{name:'Thêm dòng'}));
 fireEvent.change(screen.getByLabelText('Nội dung dòng 2'),{target:{value:'Đầu ra'}});
 fireEvent.click(screen.getByLabelText('Đáp án đúng dòng 2 cột 2'));
 fireEvent.change(screen.getByLabelText('Điểm dòng 2'),{target:{value:'3'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await waitFor(()=>expect(save).toHaveBeenCalledOnce());
 expect(save.mock.calls[0][0]).toMatchObject({qtype:'grid',required:false,points:5,rows:[{text:'Đầu vào',correct:'Bàn phím',points:2},{text:'Đầu ra',correct:'Màn hình',points:3}]});
});

it('supports inline mode and Enter shortcut to add a new option',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 render(<QuestionForm inline questionNumber={3} onSave={save} onClose={()=>{}}/>);
 expect(screen.getByRole('region',{name:'Thêm câu hỏi'})).toBeTruthy();
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(screen.getByText('Câu 3')).toBeTruthy();
 const opt2=screen.getByLabelText('Nội dung lựa chọn 2');
 fireEvent.keyDown(opt2,{key:'Enter'});
 expect(await screen.findByLabelText('Nội dung lựa chọn 3')).toBeTruthy();
});

it('retains edited text after validation rejection and retries an unknown write with the same payload/id',async()=>{
 const requests:any[]=[];let stage=0;
 const save=vi.fn(async(draft:any,id:string)=>{requests.push({draft:structuredClone(draft),id});if(stage++===0)throw new ApiError(400,'Lỗi đáp án từ máy chủ.');if(stage===2)throw new ApiError(0,'Mất kết nối.');});
 render(<QuestionForm onSave={save} onClose={()=>{}}/>);
 fill();
 fireEvent.click(screen.getByLabelText('Đáp án đúng 1'));
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Lỗi đáp án từ máy chủ.');
 expect((screen.getByLabelText('Câu hỏi')as HTMLTextAreaElement).value).toBe('Chọn thiết bị');
 fireEvent.change(screen.getByLabelText('Câu hỏi'),{target:{value:'Chọn thiết bị mới'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await screen.findByText('Mất kết nối.');
 expect(screen.getByLabelText('Câu hỏi').matches(':disabled')).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Thử lưu lại'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(3));
 expect(requests[1]).toEqual(requests[2]);
 expect(requests[0].id).not.toBe(requests[1].id);
});

it('displays shared questions read-only with no save operation',()=>{
 render(<QuestionForm readOnly initial={{id:'q',qtype:'mc',required:true,body:'Kho chung',image:null,options:[{text:'A',image:null},{text:'B',image:null}],answer:[1],rows:null,points:1,position:0}} onSave={async()=>{throw Error('must not save');}} onClose={()=>{}}/>);
 expect(screen.getByLabelText('Câu hỏi').matches(':disabled')).toBe(true);
 expect((screen.getByLabelText('Đáp án đúng 2')as HTMLInputElement).checked).toBe(true);
 expect(screen.queryByRole('button',{name:'Lưu câu hỏi'})).toBeNull();
});

it.each([{qtype:'unknown'},{options:{broken:true}},{answer:[7]}])('rejects unsafe initial question shape without crashing or saving: %j',async(change)=>{
 const save=vi.fn(async(_input:any,_id:string)=>{});
 expect(()=>render(<QuestionForm initial={{id:'legacy',qtype:'mc',required:true,body:'Dữ liệu cũ',image:null,options:[{text:'A',image:null},{text:'B',image:null}],answer:[0],rows:null,points:1,position:0,...change}as any} onSave={save} onClose={()=>{}}/>)).not.toThrow();
 expect(screen.getByRole('alert')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Lưu câu hỏi'})).toBeNull();
 expect(save).not.toHaveBeenCalled();
});

it('creates a match question with paired items and rejects duplicate right-side pieces',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 render(<QuestionForm inline questionNumber={5} onSave={save} onClose={()=>{}}/>);
 fireEvent.change(screen.getByLabelText('Câu hỏi'),{target:{value:'Em hãy ghép nối hoạt động với mục đích.'}});
 fireEvent.change(screen.getByLabelText('Loại câu hỏi'),{target:{value:'match'}});
 fireEvent.change(screen.getByLabelText('Vế trái cặp 1'),{target:{value:'Xem video hài'}});
 fireEvent.change(screen.getByLabelText('Vế phải cặp 1'),{target:{value:'Giải trí'}});
 fireEvent.change(screen.getByLabelText('Vế trái cặp 2'),{target:{value:'Gửi email'}});
 fireEvent.change(screen.getByLabelText('Vế phải cặp 2'),{target:{value:'Giải trí'}});
 fireEvent.change(screen.getByLabelText('Vế trái cặp 3'),{target:{value:'Tìm tài liệu'}});
 fireEvent.change(screen.getByLabelText('Vế phải cặp 3'),{target:{value:'Thông tin'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Nội dung các mảnh ghép bên phải không được trùng nhau.');
 expect(save).not.toHaveBeenCalled();

 fireEvent.change(screen.getByLabelText('Vế phải cặp 2'),{target:{value:'Giao tiếp'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][0]).toMatchObject({
  qtype:'match',
  points:3,
  answer:[],
  options:[{text:'Giải trí',image:null},{text:'Giao tiếp',image:null},{text:'Thông tin',image:null}],
  rows:[
   {text:'Xem video hài',correct:'Giải trí',points:1},
   {text:'Gửi email',correct:'Giao tiếp',points:1},
   {text:'Tìm tài liệu',correct:'Thông tin',points:1}
  ]
 });
});

it('converts a grid question to match pairs, supports swapping sides, and saves as match',async()=>{
 const save=vi.fn(async(_draft:any,_id:string)=>{});
 const gridInitial={
  id:'q-grid-1',
  qtype:'grid' as const,
  required:true,
  body:'Ghép hoạt động với mục đích',
  image:null,
  options:[{text:'Giải trí',image:null},{text:'Giao tiếp',image:null},{text:'Thông tin',image:null}],
  rows:[
   {text:'Xem video hài',correct:'Giải trí',points:2},
   {text:'Gửi email',correct:'Giao tiếp',points:1},
   {text:'Google Scholar',correct:'Thông tin',points:3}
  ],
  answer:[],
  points:6,
  position:0
 };
 render(<QuestionForm inline initial={gridInitial} onSave={save} onClose={()=>{}}/>);
 fireEvent.change(screen.getByLabelText('Loại câu hỏi'),{target:{value:'match'}});

 expect((screen.getByLabelText('Vế trái cặp 1') as HTMLInputElement).value).toBe('Xem video hài');
 expect((screen.getByLabelText('Vế phải cặp 1') as HTMLInputElement).value).toBe('Giải trí');
 expect((screen.getByLabelText('Điểm cặp 1') as HTMLInputElement).value).toBe('2');
 expect((screen.getByLabelText('Vế trái cặp 2') as HTMLInputElement).value).toBe('Gửi email');
 expect((screen.getByLabelText('Vế phải cặp 2') as HTMLInputElement).value).toBe('Giao tiếp');
 expect((screen.getByLabelText('Vế trái cặp 3') as HTMLInputElement).value).toBe('Google Scholar');
 expect((screen.getByLabelText('Vế phải cặp 3') as HTMLInputElement).value).toBe('Thông tin');
 expect((screen.getByLabelText('Điểm cặp 3') as HTMLInputElement).value).toBe('3');

 fireEvent.click(screen.getByRole('button',{name:'Đảo vế trái ↔ phải'}));
 expect((screen.getByLabelText('Vế trái cặp 1') as HTMLInputElement).value).toBe('Giải trí');
 expect((screen.getByLabelText('Vế phải cặp 1') as HTMLInputElement).value).toBe('Xem video hài');

 fireEvent.click(screen.getByRole('button',{name:'Lưu câu hỏi'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][0]).toMatchObject({
  qtype:'match',
  points:6,
  answer:[],
  options:[{text:'Xem video hài',image:null},{text:'Gửi email',image:null},{text:'Google Scholar',image:null}],
  rows:[
   {text:'Giải trí',correct:'Xem video hài',points:2},
   {text:'Giao tiếp',correct:'Gửi email',points:1},
   {text:'Thông tin',correct:'Google Scholar',points:3}
  ]
 });
});

it('converts a match question back to grid preserving rows, columns, and correct answers',()=>{
 const matchInitial={
  id:'q-match-1',
  qtype:'match' as const,
  required:true,
  body:'Ghép hoạt động với mục đích',
  image:null,
  options:[{text:'Giải trí',image:null},{text:'Giao tiếp',image:null}],
  rows:[
   {text:'Xem video hài',correct:'Giải trí',points:2},
   {text:'Gửi email',correct:'Giao tiếp',points:1}
  ],
  answer:[],
  points:3,
  position:0
 };
 render(<QuestionForm inline initial={matchInitial} onSave={async()=>{}} onClose={()=>{}}/>);
 fireEvent.change(screen.getByLabelText('Loại câu hỏi'),{target:{value:'grid'}});

 expect((screen.getByLabelText('Nội dung dòng 1') as HTMLInputElement).value).toBe('Xem video hài');
 expect((screen.getByLabelText('Nội dung dòng 2') as HTMLInputElement).value).toBe('Gửi email');
 expect((screen.getByLabelText('Nội dung lựa chọn 1') as HTMLInputElement).value).toBe('Giải trí');
 expect((screen.getByLabelText('Nội dung lựa chọn 2') as HTMLInputElement).value).toBe('Giao tiếp');
 expect((screen.getByLabelText('Đáp án đúng dòng 1 cột 1') as HTMLInputElement).checked).toBe(true);
 expect((screen.getByLabelText('Đáp án đúng dòng 2 cột 2') as HTMLInputElement).checked).toBe(true);
 expect((screen.getByLabelText('Điểm dòng 1') as HTMLInputElement).value).toBe('2');
});
