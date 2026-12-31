// @vitest-environment jsdom
import React from 'react';
import {beforeAll,afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import RosterDialog from './RosterDialog';
const cls={id:'class-a',name:'4.G3469',grade:4,note:'',locked:false,students:1};
const student={id:'student-a',classId:'class-a',externalId:'001',fullName:'Học sinh thử',note:''};
beforeAll(()=>{Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}});});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('creates a class with the full name and retries the same request after a lost response',async()=>{
 const bodies:Record<string,unknown>[]=[];vi.stubGlobal('fetch',vi.fn(async(_:string,init:RequestInit)=>{bodies.push(JSON.parse(init.body as string));if(bodies.length===1)throw Error('Synthetic unavailable');return Response.json({id:'new'});}));
 const saved=vi.fn();render(<RosterDialog action={{kind:'class.create'}} classes={[cls]} onClose={vi.fn()} onSaved={saved}/>);
 fireEvent.change(screen.getByLabelText('Tên lớp'),{target:{value:'4.G3469'}});fireEvent.change(screen.getByLabelText('Khối'),{target:{value:'4'}});fireEvent.change(screen.getByLabelText('Ghi chú'),{target:{value:'Lớp ghép'}});
 fireEvent.click(screen.getByRole('button',{name:'Thêm lớp'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Thêm lớp'}));await waitFor(()=>expect(saved).toHaveBeenCalledTimes(1));
 expect(bodies[0]).toMatchObject({name:'4.G3469',khoi:4,note:'Lớp ghép'});expect(bodies[0].requestId).toBe(bodies[1].requestId);
});
it('adds pasted students in batches, retains partial PINs on failure and prints the completed PIN sheet',async()=>{
 const offsets:number[]=[],keys:string[]=[];vi.stubGlobal('fetch',vi.fn(async(_:string,init:RequestInit)=>{
  const input=JSON.parse(init.body as string);offsets.push(input.offset);keys.push(input.requestId);if(offsets.length===2)throw Error('Synthetic unavailable');
  const count=input.offset===0?5:2;return Response.json({added:Array.from({length:count},(_,i)=>({id:'id-'+(i+input.offset),fullName:'Tên '+(i+input.offset),note:'',pin:'0012'})),names:[{id:'id-0',fullName:input.offset===0?'Tên 0':'Tên 0 A'}],skipped:[]});
 }));
 const print=vi.spyOn(window,'print').mockImplementation(()=>{});render(<RosterDialog action={{kind:'student.create',classId:cls.id}} classes={[cls]} onClose={vi.fn()} onSaved={vi.fn()}/>);
 fireEvent.change(screen.getByLabelText('Danh sách học sinh'),{target:{value:'An ; Ghép 3\n\nBình\nC\nD\nE\nF\nG'}});expect(screen.getByText('7 dòng hợp lệ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Thêm học sinh'}));await screen.findByRole('alert');expect(screen.getByText('PIN cho 5 học sinh')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Thử lại, nhập tiếp'}));await screen.findByText('PIN cho 7 học sinh');
 expect(offsets).toEqual([0,5,5]);expect(keys[1]).toBe(keys[2]);expect(screen.getByRole('cell',{name:'Tên 0 A'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'In PIN'}));expect(print).toHaveBeenCalledOnce();
});
it('resets only the selected student and displays only that PIN',async()=>{
 const fetch=vi.fn(async(_url:string)=>Response.json({id:student.id,pin:'0012'}));vi.stubGlobal('fetch',fetch);
 render(<RosterDialog action={{kind:'student.reset',student}} classes={[cls]} onClose={vi.fn()} onSaved={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận cấp PIN mới'}));await screen.findByRole('cell',{name:'0012'});expect(fetch.mock.calls[0][0]).toBe('/api/teacher/students/student-a/pin/reset');expect(fetch).toHaveBeenCalledOnce();expect(screen.getByText('PIN cho 1 học sinh')).toBeTruthy();
});
it('allows setting a custom 4-digit PIN for one student and validates length',async()=>{
 const bodies:Record<string,unknown>[]=[];
 const fetch=vi.fn(async(_url:string,init?:RequestInit)=>{bodies.push(JSON.parse(String(init?.body)));return Response.json({id:student.id,pin:'2468'});});
 vi.stubGlobal('fetch',fetch);
 render(<RosterDialog action={{kind:'student.reset',student}} classes={[cls]} onClose={vi.fn()} onSaved={vi.fn()}/>);
 fireEvent.click(screen.getByRole('radio',{name:/Tự nhập mã PIN/}));
 const submit=screen.getByRole('button',{name:'Xác nhận cấp PIN mới'}) as HTMLButtonElement;
 expect(submit.disabled).toBe(true);
 fireEvent.change(screen.getByLabelText('Mã PIN 4 số'),{target:{value:'24'}});
 expect(submit.disabled).toBe(true);
 expect(screen.getByText('Mã PIN cần nhập đủ 4 chữ số.')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Mã PIN 4 số'),{target:{value:'24a68'}});
 expect(submit.disabled).toBe(false);
 fireEvent.click(submit);
 await screen.findByRole('cell',{name:'2468'});
 expect(bodies[0]).toMatchObject({pin:'2468'});
});
it('keeps a protected deletion open and shows the server reason verbatim',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'Học sinh đã có bài nộp, không xóa được'},{status:409})));const saved=vi.fn();
 render(<RosterDialog action={{kind:'student.delete',student}} classes={[cls]} onClose={vi.fn()} onSaved={saved}/>);fireEvent.click(screen.getByRole('button',{name:'Xác nhận xóa'}));expect((await screen.findByRole('alert')).textContent).toContain('Học sinh đã có bài nộp, không xóa được');expect(saved).not.toHaveBeenCalled();
});
it('allows correcting rejected student data when validation failed before any batch committed',async()=>{
 const fetch=vi.fn(async()=>Response.json({error:'Tên quá dài'},{status:400}));vi.stubGlobal('fetch',fetch);
 render(<RosterDialog action={{kind:'student.create',classId:cls.id}} classes={[cls]} onClose={vi.fn()} onSaved={vi.fn()}/>);
 const input=screen.getByLabelText('Danh sách học sinh');fireEvent.change(input,{target:{value:'A'.repeat(121)}});fireEvent.click(screen.getByRole('button',{name:'Thêm học sinh'}));await screen.findByRole('alert');await waitFor(()=>expect(input.hasAttribute('disabled')).toBe(false));
});

it('binds students added from attendance to its selected day, including retries',async()=>{
 const bodies:any[]=[];let fail=true;vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{bodies.push(JSON.parse(String(init?.body)));if(fail){fail=false;throw Error('Mất phản hồi');}return Response.json({added:[{id:'added-attendance',fullName:'Học sinh thử ngày cũ',note:'',pin:'0012'}]});}));
 render(<RosterDialog action={{kind:'student.create',classId:cls.id,enrolledOn:'2026-10-05'}} classes={[cls]} onClose={vi.fn()} onSaved={vi.fn()}/>);
 expect(screen.getByLabelText('Lớp nhận học sinh')).toHaveProperty('disabled',true);expect(screen.getByText(/05\/10\/2026/)).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Danh sách học sinh'),{target:{value:'Học sinh thử ngày cũ'}});fireEvent.click(screen.getByRole('button',{name:'Thêm học sinh'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Thử lại, nhập tiếp'}));await screen.findByText('PIN cho 1 học sinh');
 expect(bodies).toHaveLength(2);expect(bodies[0].enrolledOn).toBe('2026-10-05');expect(bodies[1]).toEqual(bodies[0]);
});
it('lets admin choose school and teacher when creating a class',async()=>{
 const bodies:Record<string,unknown>[]=[];vi.stubGlobal('fetch',vi.fn(async(_:string,init:RequestInit)=>{bodies.push(JSON.parse(init.body as string));return Response.json({id:'new'});}));
 const schools=[{id:'s1',parentId:null,name:'TH A',code:'A',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:0,students:0,createdAt:'2026-12-01T00:00:00Z'},{id:'s2',parentId:'s1',parentName:'TH A',name:'CS 2',code:'A2',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:0,students:0,createdAt:'2026-12-01T00:00:00Z'}];
 const teachers=[{id:'u1',username:'admin',displayName:'Admin',role:'admin' as const,active:true,mustChangePassword:false,schoolId:'s1',schoolIds:['s1'],classes:0,hasHistory:false},{id:'u2',username:'gv.lan',displayName:'Cô Lan',role:'teacher' as const,active:true,mustChangePassword:false,schoolId:'s2',schoolIds:['s2'],classes:0,hasHistory:false}];
 render(<RosterDialog action={{kind:'class.create'}} classes={[]} schools={schools} defaultSchoolId="s1" teachers={teachers} currentUserId="u1" isAdmin onClose={vi.fn()} onSaved={vi.fn()}/>);
 expect(screen.queryByRole('option',{name:/@admin/})).toBeNull();
 fireEvent.change(screen.getByLabelText('Trường / Cơ sở'),{target:{value:'s2'}});
 fireEvent.change(screen.getByLabelText('Giáo viên phụ trách'),{target:{value:'u2'}});
 fireEvent.change(screen.getByLabelText('Tên lớp'),{target:{value:'4.1'}});
 fireEvent.click(screen.getByRole('button',{name:'Thêm lớp'}));
 await waitFor(()=>expect(bodies).toHaveLength(1));
 expect(bodies[0]).toMatchObject({schoolId:'s2',teacherId:'u2',name:'4.1',khoi:4});
});
