// @vitest-environment jsdom
import React from 'react';import {it,expect,vi,afterEach} from 'vitest';import {render,screen,fireEvent,cleanup,waitFor,within} from '@testing-library/react';import {MemoryRouter,Route,Routes,useLocation} from 'react-router-dom';import QuestionBankPage from './QuestionBankPage';
const user={kind:'teacher' as const,id:'u1',schoolId:'a',displayName:'Teacher',role:'teacher' as const};
const access={ownerId:'u1',scope:'private',scopeSchoolId:null,effectiveScope:'private',effectiveSchoolId:null,version:1,canEdit:true,canShare:false};
function fixture(admin=false){const own={...access,canShare:admin},shared={...own,ownerId:null,scope:'system',effectiveScope:'system',canEdit:admin,canShare:false};return{programs:[{...own,id:'p1',title:'Own program',grade:4},{...shared,id:'p2',title:'Common program',grade:4}],subjects:[{...own,id:'s1',programId:'p1',title:'Own subject',grade:4},{...shared,id:'s2',programId:'p2',title:'Common subject',grade:4}],tests:[{...own,id:'t1',externalId:null,title:'Private test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:1,ready:true},{...shared,id:'t2',externalId:null,title:'Shared test',grade:4,subject:'Common subject',programId:'p2',subjectId:'s2',programTitle:'Common program',kind:'shared',formId:'FORM_ID_12345',questions:2,ready:true}],...(admin?{schools:[{id:'a',name:'School A'},{id:'b',name:'School B'}]}:{})};}
const mount=(view:'programs'|'subjects'|'tests'='tests',actor:any=user)=>render(<MemoryRouter><QuestionBankPage view={view}user={actor}onChanged={()=>{}}/></MemoryRouter>);
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();vi.restoreAllMocks();});
it('each_bank_menu_has_real_crud_and_its_own_import',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture())));for(const[view,label]of [['programs','chương trình'],['subjects','chủ đề'],['tests','bộ đề']]as const){const ui=mount(view);await screen.findByRole('button',{name:'Thêm '+label});fireEvent.click(screen.getByRole('button',{name:'Import '+label}));expect(await screen.findByRole('dialog')).toBeTruthy();expect(screen.getByLabelText('Chọn file Excel')).toBeTruthy();ui.unmount();}});
it('parent_selection_filters_children_without_refetch',async()=>{const fetch=vi.fn(async()=>Response.json(fixture()));vi.stubGlobal('fetch',fetch);mount();await screen.findByText('Shared test');fireEvent.change(screen.getByLabelText('Lọc chương trình'),{target:{value:'p1'}});expect(screen.queryByText('Shared test')).toBeNull();expect(screen.getByText('Private test')).toBeTruthy();expect(fetch).toHaveBeenCalledTimes(1);});
it('only_admin_sees_bulk_sharing_and_selects_school_recipient',async()=>{const calls:any[]=[];vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{if(init?.method==='POST'){calls.push(JSON.parse(init.body as string));return Response.json({catalog:fixture(true)});}return Response.json(fixture(true));}));mount('tests',{...user,role:'admin'});fireEvent.click(await screen.findByRole('checkbox',{name:'Chọn Private test'}));fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));fireEvent.click(screen.getByRole('menuitem',{name:/^Thiết lập chia sẻ/}));fireEvent.change(screen.getByLabelText('Phạm vi chia sẻ'),{target:{value:'school'}});fireEvent.change(screen.getByLabelText('Trường nhận'),{target:{value:'b'}});fireEvent.click(screen.getByRole('button',{name:'Xác nhận'}));await waitFor(()=>expect(calls).toHaveLength(1));expect(calls[0]).toMatchObject({kind:'tests',items:[{id:'t1',version:1}],scope:'school',schoolId:'b'});});
it('teacher_shared_rows_are_readonly',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture())));mount();const row=(await screen.findByText('Shared test')).closest('tr')!;expect(within(row).getByRole('link',{name:'Xem câu hỏi'})).toBeTruthy();expect(within(row).getByRole('button',{name:'Sao chép'})).toBeTruthy();expect(within(row).queryByRole('button',{name:'Sửa'})).toBeNull();expect(within(row).queryByRole('button',{name:'Nhập từ Forms'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));expect(screen.queryByRole('menuitem',{name:/Thiết lập chia sẻ/})).toBeNull();const privateRow=screen.getByText('Private test').closest('tr')!;const actions=within(privateRow).getAllByRole('link').concat(within(privateRow).getAllByRole('button'));const editLink=within(privateRow).getByRole('link',{name:'Soạn câu hỏi'});const formsBtn=within(privateRow).getByRole('button',{name:'Nhập từ Forms'});expect(actions.indexOf(formsBtn)).toBe(actions.indexOf(editLink)+1);});
it('failed_mutation_keeps_form_and_same_request_id',async()=>{const writes:any[]=[];const bank=fixture();vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{if(init?.method==='POST'){const body=JSON.parse(init.body as string);writes.push(body);if(writes.length===1)return Response.json({error:'Tạm thời chưa phản hồi'},{status:503});bank.programs.push({...access,id:'new',title:body.title,grade:4}as any);return Response.json({id:'new'},{status:201});}return Response.json(bank);}));mount('programs');fireEvent.click(await screen.findByRole('button',{name:'Thêm chương trình'}));fireEvent.change(screen.getByLabelText('Tên chương trình'),{target:{value:'Program new'}});fireEvent.click(screen.getByRole('button',{name:'Lưu'}));await screen.findByRole('alert');expect(screen.getByLabelText('Tên chương trình')).toHaveProperty('value','Program new');fireEvent.click(screen.getByRole('button',{name:'Thử lại'}));await screen.findByText('Program new');expect(writes).toHaveLength(2);expect(writes[1]).toEqual(writes[0]);expect(writes[0].requestId).toMatch(/^[a-f0-9-]{36}$/);});
it('owner_switch_clears_cached_bank',async()=>{let fail=false;vi.stubGlobal('fetch',vi.fn(async()=>{if(fail)throw Error('Unavailable');return Response.json(fixture());}));const ui=mount();await screen.findByText('Private test');fail=true;ui.rerender(<MemoryRouter><QuestionBankPage view="tests"user={{...user,id:'other'}}onChanged={()=>{}}/></MemoryRouter>);expect(screen.queryByText('Private test')).toBeNull();await screen.findByRole('alert');});
it('copy_defaults_to_a_private_destination_even_when_filtering_the_shared_program',async()=>{const calls:any[]=[];vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{if(init?.method==='POST'){calls.push(JSON.parse(init.body as string));return Response.json({id:'copy'},{status:201});}return Response.json(fixture());}));mount();await screen.findByText('Shared test');fireEvent.change(screen.getByLabelText('Lọc chương trình'),{target:{value:'p2'}});fireEvent.click(screen.getByRole('button',{name:'Sao chép'}));expect(within(screen.getByRole('dialog')).getByLabelText('Chương trình/Môn học')).toHaveProperty('value','p1');expect(within(screen.getByRole('dialog')).getByLabelText('Chủ đề')).toHaveProperty('value','s1');fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Sao chép'}));await waitFor(()=>expect(calls).toHaveLength(1));expect(calls[0]).toMatchObject({sourceVersion:1,targetSubjectId:'s1'});});
it('offers history cleanup only for the teacher own private tests and editable admin tests',async()=>{vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.endsWith('/history')?{topicId:'t1',title:'Private test',version:1,stateHash:'a'.repeat(64),attempts:0,activeAttempts:0,submissions:0,drafts:0,versions:0,reports:0,classes:0,students:0}:fixture())));const ui=mount();await screen.findByText('Private test');expect(within(screen.getByText('Shared test').closest('tr')!).queryByRole('button',{name:'Xóa lịch sử'})).toBeNull();fireEvent.click(within(screen.getByText('Private test').closest('tr')!).getByRole('button',{name:'Xóa lịch sử'}));await screen.findByRole('dialog');expect(screen.getByRole('heading',{name:'Xóa lịch sử bộ đề'})).toBeTruthy();ui.unmount();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture(true))));mount('tests',{...user,role:'admin'});await screen.findByText('Shared test');expect(screen.getAllByRole('button',{name:'Xóa lịch sử'})).toHaveLength(2);});
it('waits for refreshed versions after history cleanup before allowing test deletion',async()=>{let resolve!:(value:Response)=>void;const refresh=new Promise<Response>(r=>{resolve=r;}),writes:any[]=[];let bankReads=0;vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{if(path.endsWith('/history'))return Response.json({topicId:'t1',title:'Private test',version:1,ready:true,stateHash:'a'.repeat(64),attempts:1,activeAttempts:0,submissions:1,drafts:0,versions:1,reports:0,classes:1,students:1});if(path.endsWith('/history/purge'))return Response.json({topicId:'t1',version:2,ready:false,deleted:{attempts:1}});if(init?.method==='DELETE'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}bankReads++;if(bankReads===2)return refresh;const bank=fixture();if(bankReads>2)bank.tests=bank.tests.filter(t=>t.id!=='t1');return Response.json(bank);}));mount();await screen.findByText('Private test');fireEvent.click(within(screen.getByText('Private test').closest('tr')!).getByRole('button',{name:'Xóa lịch sử'}));await screen.findByLabelText('Tôi xác nhận xóa vĩnh viễn lịch sử của bộ đề này.');fireEvent.click(screen.getByLabelText('Tôi xác nhận xóa vĩnh viễn lịch sử của bộ đề này.'));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Xóa lịch sử'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());const row=screen.getByText('Private test').closest('tr')!;expect((within(row).getByRole('button',{name:'Xóa'})as HTMLButtonElement).disabled).toBe(true);const bank=fixture();bank.tests[0].version=2;bank.tests[0].ready=false;resolve(Response.json(bank));await waitFor(()=>expect((within(row).getByRole('button',{name:'Xóa'})as HTMLButtonElement).disabled).toBe(false));fireEvent.click(within(row).getByRole('button',{name:'Xóa'}));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Xóa'}));await waitFor(()=>expect(writes).toHaveLength(1));expect(writes[0].version).toBe(2);});
it('links the test title to its question manager and enables Forms import even without a saved formId',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture())));mount('tests');const titleLink=await screen.findByRole('link',{name:'Private test'});expect(titleLink.getAttribute('href')).toBe('/giao-vien/bo-de/t1');const row=titleLink.closest('tr')!;const formsBtn=within(row).getByRole('button',{name:'Nhập từ Forms'}) as HTMLButtonElement;expect(formsBtn.disabled).toBe(false);});
it('shows bulk Google Forms import button only when editable tests have a formId',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture())));const ui=mount('tests');await screen.findByText('Shared test');fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));expect(screen.queryByRole('menuitem',{name:'Nhập hàng loạt từ Forms'})).toBeNull();ui.unmount();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fixture(true))));mount('tests',{...user,role:'admin'});await screen.findByText('Shared test');fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));expect(screen.getByRole('menuitem',{name:'Nhập hàng loạt từ Forms'})).toBeTruthy();});
it('filters locally with the segmented grade buttons without Tất cả and uses concise Tất cả options',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t3',externalId:null,title:'Grade 3 test',grade:3,subject:'Sub 3',programId:'p3',subjectId:'s3',programTitle:'Prog 3',kind:'teacher',formId:null,questions:1,ready:true},
  {...access,id:'t4',externalId:null,title:'Grade 4 test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:1,ready:true},
 ]};
 const fetch=vi.fn(async()=>Response.json(bank));
 vi.stubGlobal('fetch',fetch);
 mount('tests');
 await screen.findByText('Grade 3 test');
 const gradeGroup=screen.getByRole('group',{name:'Lọc khối'});
 expect(screen.queryByRole('combobox',{name:'Lọc khối'})).toBeNull();
 expect(within(gradeGroup).queryByRole('button',{name:'Tất cả'})).toBeNull();
 expect(within(gradeGroup).getAllByRole('button').map(b=>b.textContent)).toEqual(['Khối 3','Khối 4','Khối 5']);
 expect(within(screen.getByLabelText('Lọc chương trình')).getByRole('option',{name:'Tất cả'})).toBeTruthy();
 expect(within(screen.getByLabelText('Lọc chủ đề')).getByRole('option',{name:'Tất cả'})).toBeTruthy();
 expect(within(screen.getByLabelText('Lọc phạm vi')).getByRole('option',{name:'Tất cả'})).toBeTruthy();

 expect(screen.queryByText('Grade 4 test')).toBeNull();
 fireEvent.click(within(gradeGroup).getByRole('button',{name:'Khối 4'}));
 expect(screen.getByText('Grade 4 test')).toBeTruthy();
 expect(screen.queryByText('Grade 3 test')).toBeNull();
 expect(fetch).toHaveBeenCalledTimes(1);
});
it('remembers selected grade and selectors separately per account',async()=>{
 const bank={
  programs:[
   {...access,id:'p4',title:'Program 4',grade:4},
   {...access,id:'p5',title:'Program 5',grade:5},
  ],
  subjects:[
   {...access,id:'s4',programId:'p4',title:'Subject 4',grade:4},
   {...access,id:'s5',programId:'p5',title:'Subject 5',grade:5},
  ],
  tests:[
   {...access,id:'t4',externalId:null,title:'Test 4',grade:4,subject:'Subject 4',programId:'p4',subjectId:'s4',programTitle:'Program 4',kind:'teacher',formId:null,questions:1,ready:true},
   {...access,id:'t5',externalId:null,title:'Test 5',grade:5,subject:'Subject 5',programId:'p5',subjectId:'s5',programTitle:'Program 5',kind:'teacher',formId:null,questions:1,ready:true},
  ],
 };
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json(bank)));
 const teacherA={...user,id:'gv-a'};
 const teacherB={...user,id:'gv-b'};

 const firstA=mount('tests',teacherA);
 await screen.findByText('Test 4');
 fireEvent.click(within(screen.getByRole('group',{name:'Lọc khối'})).getByRole('button',{name:'Khối 5'}));
 fireEvent.change(screen.getByLabelText('Lọc chương trình'),{target:{value:'p5'}});
 fireEvent.change(screen.getByLabelText('Lọc phạm vi'),{target:{value:'private'}});
 await screen.findByText('Test 5');
 firstA.unmount();

 // Teacher B starts independently and chooses Khối 4.
 const firstB=mount('tests',teacherB);
 await screen.findByText('Test 4');
 expect(within(screen.getByRole('group',{name:'Lọc khối'})).getByRole('button',{name:'Khối 4'}).getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(within(screen.getByRole('group',{name:'Lọc khối'})).getByRole('button',{name:'Khối 4'}));
 firstB.unmount();

 // Teacher A returns and automatically gets Khối 5 + saved selectors.
 mount('tests',teacherA);
 await screen.findByText('Test 5');
 expect(within(screen.getByRole('group',{name:'Lọc khối'})).getByRole('button',{name:'Khối 5'}).getAttribute('aria-pressed')).toBe('true');
 expect((screen.getByLabelText('Lọc chương trình') as HTMLSelectElement).value).toBe('p5');
 expect((screen.getByLabelText('Lọc phạm vi') as HTMLSelectElement).value).toBe('private');
});
it('allows teachers to multi-select eligible tests and open practice in bulk',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t1',externalId:null,title:'Unready 1',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
  {...access,id:'t2',externalId:null,title:'Unready 2',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:3,ready:false},
  {...access,id:'t3',externalId:null,title:'Already ready',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:true},
  {...access,id:'t4',externalId:null,title:'Empty test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:0,ready:false},
  {...access,ownerId:null,scope:'system',effectiveScope:'system',canEdit:false,canShare:false,id:'t5',externalId:null,title:'Readonly shared',grade:4,subject:'Common subject',programId:'p2',subjectId:'s2',programTitle:'Common program',kind:'shared',formId:null,questions:5,ready:false},
 ]};
 const opened:string[]=[];
 const onChanged=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'&&path.endsWith('/availability')){
   const body=JSON.parse(String(init.body));
   expect(body).toEqual({ready:true});
   const id=path.split('/')[4];
   opened.push(id);
   const match=bank.tests.find(t=>t.id===id);
   if(match)match.ready=true;
   return Response.json({ready:true});
  }
  return Response.json(bank);
 }));
 const programsUi=mount('programs');
 await screen.findByText('Own program');
 expect(screen.queryByRole('checkbox')).toBeNull();
 programsUi.unmount();

 render(<MemoryRouter><QuestionBankPage view="tests" user={user} onChanged={onChanged}/></MemoryRouter>);
 await screen.findByText('Unready 1');
 expect((screen.getByRole('checkbox',{name:'Chọn Unready 1'}) as HTMLInputElement).disabled).toBe(false);
 expect((screen.getByRole('checkbox',{name:'Chọn Unready 2'}) as HTMLInputElement).disabled).toBe(false);
 expect((screen.getByRole('checkbox',{name:'Chọn Already ready'}) as HTMLInputElement).disabled).toBe(false);
 expect((screen.getByRole('checkbox',{name:'Chọn Empty test'}) as HTMLInputElement).disabled).toBe(false);
 expect((screen.getByRole('checkbox',{name:'Chọn Readonly shared'}) as HTMLInputElement).disabled).toBe(true);

 fireEvent.click(screen.getByRole('button',{name:'Thao tác hàng loạt'}));
 expect((screen.getByRole('menuitem',{name:'Mở luyện tập'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Thao tác hàng loạt'}));

 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn tất cả bộ đề có thể thao tác'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Mở luyện tập (2)'}));

 const dialog=await screen.findByRole('dialog');
 fireEvent.click(within(dialog).getByRole('button',{name:'Mở 2 bộ đề'}));

 await waitFor(()=>expect(opened).toEqual(['t1','t2']));
 await screen.findByText('Đã mở luyện tập 2 bộ đề.');
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(onChanged).toHaveBeenCalledTimes(1);
});
it('allows multi-select bulk closing practice for ready tests',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t1',externalId:null,title:'Ready 1',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:true},
  {...access,id:'t2',externalId:null,title:'Ready 2',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:3,ready:true},
  {...access,id:'t3',externalId:null,title:'Not ready',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
 ]};
 const closed:string[]=[];
 const onChanged=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'&&path.endsWith('/availability')){
   expect(JSON.parse(String(init.body))).toEqual({ready:false});
   const id=path.split('/')[4];
   closed.push(id);
   const match=bank.tests.find(t=>t.id===id);
   if(match)match.ready=false;
   return Response.json({ready:false});
  }
  return Response.json(bank);
 }));
 render(<MemoryRouter><QuestionBankPage view="tests" user={user} onChanged={onChanged}/></MemoryRouter>);
 await screen.findByText('Ready 1');
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn tất cả bộ đề có thể thao tác'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Đóng luyện tập (2)'}));

 const dialog=await screen.findByRole('dialog');
 fireEvent.click(within(dialog).getByRole('button',{name:'Đóng 2 bộ đề'}));

 await waitFor(()=>expect(closed).toEqual(['t1','t2']));
 await screen.findByText('Đã đóng luyện tập 2 bộ đề.');
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(onChanged).toHaveBeenCalledTimes(1);
});
it('supports bulk history purge skipping tests without history and requiring explicit confirmation',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t1',externalId:null,title:'Has history',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:true},
  {...access,id:'t2',externalId:null,title:'No history',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:true},
 ]};
 const purged:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.endsWith('/t1/history')){
   return Response.json({topicId:'t1',title:'Has history',version:1,ready:true,stateHash:'a'.repeat(64),attempts:3,activeAttempts:0,submissions:2,drafts:0,versions:1,reports:1,students:2,classes:1});
  }
  if(path.endsWith('/t2/history')){
   return Response.json({topicId:'t2',title:'No history',version:1,ready:true,stateHash:'b'.repeat(64),attempts:0,activeAttempts:0,submissions:0,drafts:0,versions:0,reports:0,students:0,classes:0});
  }
  if(path.endsWith('/history/purge')&&init?.method==='POST'){
   const body=JSON.parse(String(init.body));
   purged.push({path,body});
   bank.tests[0].ready=false;
   return Response.json({topicId:'t1',version:2,ready:false,deleted:{attempts:3}});
  }
  return Response.json(bank);
 }));
 mount('tests');
 await screen.findByText('Has history');
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn tất cả bộ đề có thể thao tác'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Xóa lịch sử (2)'}));

 const dialog=await screen.findByRole('dialog');
 await within(dialog).findByText('Chưa có lịch sử');
 const confirmBtn=within(dialog).getByRole('button',{name:'Xóa lịch sử (1)'}) as HTMLButtonElement;
 expect(confirmBtn.disabled).toBe(true);

 fireEvent.click(within(dialog).getByLabelText('Tôi xác nhận xóa vĩnh viễn lịch sử của 1 bộ đề có dữ liệu.'));
 expect(confirmBtn.disabled).toBe(false);
 fireEvent.click(confirmBtn);

 await waitFor(()=>expect(purged).toHaveLength(1));
 expect(purged[0].path).toContain('/t1/history/purge');
 expect(purged[0].body).toMatchObject({stateHash:'a'.repeat(64),confirm:true});
 expect(purged[0].body.requestId).toMatch(/^[a-f0-9-]{36}$/);
 await screen.findByText(/Đã xóa lịch sử của 1 bộ đề\./);
 expect(screen.queryByRole('dialog')).toBeNull();
});
it('keeps admin sharing and bulk practice open selections strictly separated',async()=>{
 const bank={...fixture(true),tests:[
  {...access,canShare:true,id:'t1',externalId:null,title:'Shareable ready',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:1,ready:true},
  {...access,ownerId:null,scope:'system',effectiveScope:'system',canEdit:true,canShare:false,id:'t2',externalId:null,title:'Shared unready',grade:4,subject:'Common subject',programId:'p2',subjectId:'s2',programTitle:'Common program',kind:'shared',formId:null,questions:2,ready:false},
 ]};
 const shareCalls:any[]=[];
 const openCalls:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.endsWith('/sharing')&&init?.method==='POST'){
   shareCalls.push(JSON.parse(String(init.body)));
   return Response.json({catalog:bank});
  }
  if(init?.method==='PUT'&&path.endsWith('/availability')){
   openCalls.push(path);
   return Response.json({ready:true});
  }
  return Response.json(bank);
 }));
 mount('tests',{...user,role:'admin'});
 await screen.findByText('Shared unready');
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn Shared unready'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 expect((screen.getByRole('menuitem',{name:'Thiết lập chia sẻ'}) as HTMLButtonElement).disabled).toBe(true);
 expect((screen.getByRole('menuitem',{name:'Mở luyện tập (1)'}) as HTMLButtonElement).disabled).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));

 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn Shareable ready'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 expect((screen.getByRole('menuitem',{name:'Thiết lập chia sẻ (1)'}) as HTMLButtonElement).disabled).toBe(false);
 expect((screen.getByRole('menuitem',{name:'Mở luyện tập (1)'}) as HTMLButtonElement).disabled).toBe(false);

 fireEvent.click(screen.getByRole('menuitem',{name:'Thiết lập chia sẻ (1)'}));
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Xác nhận'}));
 await waitFor(()=>expect(shareCalls).toHaveLength(1));
 expect(shareCalls[0].items).toEqual([{id:'t1',version:1}]);

 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn Shared unready'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Mở luyện tập (1)'}));
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Mở 1 bộ đề'}));
 await waitFor(()=>expect(openCalls).toEqual(['/api/teacher/topics/t2/availability']));
});
it('allows teachers with only system parents to create private subjects/tests and copy into system subjects',async()=>{
 const shared={...access,ownerId:null,scope:'system',effectiveScope:'system',canEdit:false,canShare:false};
 const systemOnly={
  programs:[{...shared,id:'p-sys',title:'IC3 System Program',grade:4}],
  subjects:[{...shared,id:'s-sys',programId:'p-sys',title:'System Subject',grade:4}],
  tests:[{...shared,id:'t-sys',externalId:null,title:'System Test',grade:4,subject:'System Subject',programId:'p-sys',subjectId:'s-sys',programTitle:'IC3 System Program',kind:'shared',formId:null,questions:2,ready:true}],
 };
 const writes:{path:string;body:any}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='POST'){
   writes.push({path,body:JSON.parse(String(init.body))});
   return Response.json({id:'new-private'},{status:201});
  }
  return Response.json(systemOnly);
 }));

 const subjUi=mount('subjects');
 await screen.findByText('System Subject');
 const addSubj=screen.getByRole('button',{name:'Thêm chủ đề'}) as HTMLButtonElement;
 expect(addSubj.disabled).toBe(false);
 expect(within(screen.getByText('System Subject').closest('tr')!).queryByRole('button',{name:'Sửa'})).toBeNull();
 fireEvent.click(addSubj);
 const subjDialog=screen.getByRole('dialog');
 expect(within(subjDialog).getByText(/kho Riêng của bạn/)).toBeTruthy();
 fireEvent.change(within(subjDialog).getByLabelText('Tên chủ đề'),{target:{value:'My Private Subject'}});
 fireEvent.click(within(subjDialog).getByRole('button',{name:'Lưu'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].body).toMatchObject({programId:'p-sys',title:'My Private Subject'});
 subjUi.unmount();

 mount('tests');
 await screen.findByText('System Test');
 const addTest=screen.getByRole('button',{name:'Thêm bộ đề'}) as HTMLButtonElement;
 expect(addTest.disabled).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Sao chép'}));
 const copyDialog=screen.getByRole('dialog');
 expect((within(copyDialog).getByLabelText('Chương trình/Môn học') as HTMLSelectElement).value).toBe('p-sys');
 expect((within(copyDialog).getByLabelText('Chủ đề') as HTMLSelectElement).value).toBe('s-sys');
 expect(within(copyDialog).getByText(/kho Riêng của bạn/)).toBeTruthy();
 fireEvent.click(within(copyDialog).getByRole('button',{name:'Sao chép'}));
 await waitFor(()=>expect(writes).toHaveLength(2));
 expect(writes[1].path).toContain('/tests/t-sys/copy');
 expect(writes[1].body).toMatchObject({targetSubjectId:'s-sys',sourceVersion:1});
});
it('keeps dialog open on partial failure and supports retry until all succeed',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t1',externalId:null,title:'Flaky test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
  {...access,id:'t2',externalId:null,title:'Valid test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
 ]};
 let t1Attempts=0;
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'&&path.endsWith('/availability')){
   if(path.includes('/t1/')){
    t1Attempts++;
    if(t1Attempts===1)return Response.json({error:'Bộ đề chưa đủ đáp án hợp lệ.'},{status:409});
    bank.tests[0].ready=true;
    return Response.json({ready:true});
   }
   bank.tests[1].ready=true;
   return Response.json({ready:true});
  }
  return Response.json(bank);
 }));
 mount('tests');
 await screen.findByText('Flaky test');
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn tất cả bộ đề có thể thao tác'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Mở luyện tập (2)'}));
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Mở 2 bộ đề'}));

 const dialog=await screen.findByRole('dialog');
 await within(dialog).findByText('Thành công: 1');
 expect(within(dialog).getByText('Không thể mở: 1')).toBeTruthy();
 expect(within(dialog).getAllByText('Bộ đề chưa đủ đáp án hợp lệ.').length).toBeGreaterThan(0);
 expect(within(dialog).getByRole('button',{name:'Soạn câu hỏi'})).toBeTruthy();

 fireEvent.click(within(dialog).getByRole('button',{name:'Thử lại 1 bộ đề'}));
 await screen.findByText('Đã mở luyện tập 2 bộ đề.');
 expect(screen.queryByRole('dialog')).toBeNull();
});
it('stops remaining tests early on 401 session expiration',async()=>{
 const bank={...fixture(),tests:[
  {...access,id:'t1',externalId:null,title:'First test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
  {...access,id:'t2',externalId:null,title:'Second test',grade:4,subject:'Own subject',programId:'p1',subjectId:'s1',programTitle:'Own program',kind:'teacher',formId:null,questions:2,ready:false},
 ]};
 const calls:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'&&path.endsWith('/availability')){
   calls.push(path);
   return Response.json({error:'Bạn cần đăng nhập lại.'},{status:401});
  }
  return Response.json(bank);
 }));
 mount('tests');
 await screen.findByText('First test');
 fireEvent.click(screen.getByRole('checkbox',{name:'Chọn tất cả bộ đề có thể thao tác'}));
 fireEvent.click(screen.getByRole('button',{name:/^Thao tác hàng loạt/}));
 fireEvent.click(screen.getByRole('menuitem',{name:'Mở luyện tập (2)'}));
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Mở 2 bộ đề'}));

 const dialog=await screen.findByRole('dialog');
 await within(dialog).findByText('Đã dừng: 1');
 expect(within(dialog).getByRole('alert').textContent).toContain('Bạn cần đăng nhập lại.');
 expect(calls).toHaveLength(1);
});

it('navigates with ?chon-cau-hoi=1 when creating a test with the bank picker option checked',async()=>{
 const bank=fixture();
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='POST'&&path.endsWith('/tests')){
   return Response.json({id:'new-review'},{status:201});
  }
  return Response.json(bank);
 }));
 function TargetRoute(){const loc=useLocation();return <div data-testid="dest">{loc.pathname+loc.search}</div>;}
 render(<MemoryRouter initialEntries={['/giao-vien/bo-de']}><Routes><Route path="/giao-vien/bo-de" element={<QuestionBankPage view="tests" user={user} onChanged={()=>{}}/>}/><Route path="/giao-vien/bo-de/:id" element={<TargetRoute/>}/></Routes></MemoryRouter>);
 await screen.findByText('Private test');
 fireEvent.click(screen.getByRole('button',{name:'Thêm bộ đề'}));
 const dialog=screen.getByRole('dialog');
 fireEvent.change(within(dialog).getByLabelText('Tên bộ đề'),{target:{value:'Ôn tập 1-2-3'}});
 fireEvent.click(within(dialog).getByLabelText('Lấy câu hỏi từ các chủ đề / bộ đề khác ngay sau khi tạo'));
 fireEvent.click(within(dialog).getByRole('button',{name:'Lưu'}));
 await screen.findByTestId('dest');
 expect(screen.getByTestId('dest').textContent).toBe('/giao-vien/bo-de/new-review?chon-cau-hoi=1');
});
