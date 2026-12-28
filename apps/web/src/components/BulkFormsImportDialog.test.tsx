// @vitest-environment jsdom
import React from 'react';
import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {BankTest} from '../../../../packages/shared/src/questionBank';
import BulkFormsImportDialog from './BulkFormsImportDialog';

const authorizeMock=vi.fn(async(_clientId:string)=>'shared-oauth-token');
vi.mock('../lib/googleForms',async()=>{
 const actual=await vi.importActual<typeof import('../lib/googleForms')>('../lib/googleForms');
 return {...actual,loadGoogleFormsClient:async()=>{},authorizeForms:(clientId:string)=>authorizeMock(clientId)};
});

function makeTest(overrides:Partial<BankTest>={}):BankTest{
 return {
  id:'t1',
  externalId:'TP3CD01T01',
  title:'Đề 1',
  grade:3,
  subject:'Chủ đề 1',
  programId:'p1',
  subjectId:'s1',
  programTitle:'Chương trình 1',
  kind:'shared',
  formId:'FORM_ID_11111',
  questions:0,
  ready:false,
  ownerId:null,
  scope:'system',
  scopeSchoolId:null,
  effectiveScope:'system',
  effectiveSchoolId:null,
  version:1,
  canEdit:true,
  canShare:false,
  ...overrides,
 };
}

function makePreview(title:string,count=2,media=1){
 return {
  preview:`sealed-${title}`,
  sourceTitle:title,
  copied:false,
  rawTotal:count*10,
  media,
  skippedIdentity:0,
  issues:[],
  questions:Array.from({length:count},(_,i)=>({
   legacyId:`q${i}`,
   qtype:'mc' as const,
   body:`Câu ${i+1}`,
   description:'',
   required:true,
   options:[{text:'A',image:null},{text:'B',image:null}],
   answer:[0],
   rows:null,
   points:10,
   image:null,
  })),
 };
}

beforeAll(()=>{
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});
 Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}});
});

afterEach(()=>{
 cleanup();
 vi.unstubAllGlobals();
 vi.clearAllMocks();
 authorizeMock.mockReset();
 authorizeMock.mockResolvedValue('shared-oauth-token');
});

it('pre-selects only empty tests, calls authorizeForms once, reuses the token, and calls onSaved once',async()=>{
 const tokens:string[]=[];
 const committed:string[]=[];
 const tests=[
  makeTest({id:'t1',externalId:'TP3CD01T01',title:'Đề 1',questions:0}),
  makeTest({id:'t2',externalId:'TP3CD01T02',title:'Đề 2',formId:'FORM_ID_22222',questions:0}),
  makeTest({id:'t3',externalId:'TP5CD01T01',title:'Đề đã nhập',formId:'FORM_ID_33333',grade:5,questions:14}),
 ];

 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.endsWith('/config'))return Response.json({clientId:'client-123'});
  if(path.endsWith('/forms/preview')){
   const body=JSON.parse(String(init?.body));
   tokens.push(body.accessToken);
   return Response.json(makePreview(path,3,1));
  }
  if(path.endsWith('/forms/commit')){
   committed.push(path);
   return Response.json({topicId:'ok',questions:3,ready:false});
  }
  throw Error('Unexpected '+path);
 }));

 const onSaved=vi.fn();
 render(<BulkFormsImportDialog tests={tests} onClose={()=>{}} onSaved={onSaved}/>);

 const startBtn=await screen.findByRole('button',{name:'Kết nối Google và nhập 2 bộ đề'});
 fireEvent.click(startBtn);

 await waitFor(()=>expect(committed).toHaveLength(2));
 expect(authorizeMock).toHaveBeenCalledTimes(1);
 expect(tokens).toEqual(['shared-oauth-token','shared-oauth-token']);
 expect(committed).toEqual([
  '/api/teacher/topics/t1/forms/commit',
  '/api/teacher/topics/t2/forms/commit',
 ]);
 expect(onSaved).toHaveBeenCalledTimes(1);
 expect(screen.getByText('Thành công: 2')).toBeTruthy();
 expect(screen.getByText('Cần kiểm tra: 0')).toBeTruthy();
});

it('continues processing subsequent tests when one test returns issues',async()=>{
 const committed:string[]=[];
 const tests=[
  makeTest({id:'t1',externalId:'TP3CD01T01',title:'Đề lỗi định dạng',questions:0}),
  makeTest({id:'t2',externalId:'TP3CD01T02',title:'Đề hợp lệ',formId:'FORM_ID_22222',questions:0}),
 ];

 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path.endsWith('/config'))return Response.json({clientId:'client-123'});
  if(path.includes('/t1/forms/preview')){
   return Response.json({...makePreview('t1'),preview:null,issues:[{itemId:'item-9',message:'Thiếu đáp án đúng'}]});
  }
  if(path.includes('/t2/forms/preview')){
   return Response.json(makePreview('t2',5,2));
  }
  if(path.endsWith('/forms/commit')){
   committed.push(path);
   return Response.json({ok:true});
  }
  throw Error('Unexpected '+path);
 }));

 const onSaved=vi.fn();
 render(<BulkFormsImportDialog tests={tests} onClose={()=>{}} onSaved={onSaved}/>);

 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và nhập 2 bộ đề'}));

 await screen.findByText(/Mục item-9: Thiếu đáp án đúng/);
 expect(committed).toEqual(['/api/teacher/topics/t2/forms/commit']);
 expect(screen.getByText('Thành công: 1')).toBeTruthy();
 expect(screen.getByText('Cần kiểm tra: 1')).toBeTruthy();
 expect(onSaved).toHaveBeenCalledTimes(1);
});

it('stops early on expired Google token and lets user retry remaining tests',async()=>{
 let attempt=0;
 const tests=[
  makeTest({id:'t1',externalId:'TP3CD01T01',title:'Đề 1',questions:0}),
  makeTest({id:'t2',externalId:'TP3CD01T02',title:'Đề 2',formId:'FORM_ID_22222',questions:0}),
 ];

 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path.endsWith('/config'))return Response.json({clientId:'client-123'});
  if(path.endsWith('/forms/preview')){
   attempt++;
   if(attempt===1)return Response.json({error:'Kết nối Google hết hạn. Hãy kết nối lại.'},{status:400});
   return Response.json(makePreview(path,2,0));
  }
  if(path.endsWith('/forms/commit'))return Response.json({ok:true});
  throw Error('Unexpected '+path);
 }));

 render(<BulkFormsImportDialog tests={tests} onClose={()=>{}} onSaved={()=>{}}/>);

 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và nhập 2 bộ đề'}));
 await screen.findByText('Lỗi: 1');
 expect(screen.getByText('Đã dừng: 1')).toBeTruthy();

 const retryBtn=await screen.findByRole('button',{name:'Thử lại 2 đề lỗi/chưa xong'});
 fireEvent.click(retryBtn);

 await waitFor(()=>expect(authorizeMock).toHaveBeenCalledTimes(2));
 await screen.findByText('Thành công: 2');
});

it('supports quick-select toggles',async()=>{
 const tests=[
  makeTest({id:'t1',externalId:'TP3CD01T01',title:'Đề rỗng',questions:0}),
  makeTest({id:'t2',externalId:'TP3CD01T02',title:'Đề đã có câu',formId:'FORM_ID_22222',questions:10}),
 ];
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({clientId:'client-123'})));
 render(<BulkFormsImportDialog tests={tests} onClose={()=>{}} onSaved={()=>{}}/>);

 await screen.findByRole('button',{name:'Kết nối Google và nhập 1 bộ đề'});
 fireEvent.click(screen.getByRole('button',{name:'Chọn tất cả (2)'}));
 expect(screen.getByRole('button',{name:'Kết nối Google và nhập 2 bộ đề'})).toBeTruthy();

 fireEvent.click(screen.getByRole('button',{name:'Bỏ chọn'}));
 expect(screen.getByRole('button',{name:'Kết nối Google và nhập 0 bộ đề'})).toHaveProperty('disabled',true);

 fireEvent.click(screen.getByRole('button',{name:'Chọn chưa có câu hỏi (1)'}));
 expect(screen.getByRole('button',{name:'Kết nối Google và nhập 1 bộ đề'})).toBeTruthy();
});
