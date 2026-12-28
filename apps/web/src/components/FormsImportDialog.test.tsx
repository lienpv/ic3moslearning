// @vitest-environment jsdom
import React from 'react';
import {beforeAll,afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import FormsImportDialog from './FormsImportDialog';

const authorizeMock=vi.fn(async(_clientId:string)=>'short-lived-token');
vi.mock('../lib/googleForms',async()=>{
 const actual=await vi.importActual<typeof import('../lib/googleForms')>('../lib/googleForms');
 return {...actual,loadGoogleFormsClient:async()=>{},authorizeForms:(clientId:string)=>authorizeMock(clientId)};
});

const topic={id:'t1',externalId:'DE1',grade:4,subject:'Thử',title:'Đề thử',kind:'shared' as const,formId:'FORM_TEST_12345',ready:false,questions:0,canEdit:false};
const preview={preview:'signed-preview',sourceTitle:'Form thử',copied:true,rawTotal:20,media:0,skippedIdentity:1,issues:[],questions:[{legacyId:'q',qtype:'mc',body:'Câu xem trước',description:'',required:true,options:[{text:'A',image:null},{text:'B',image:null}],answer:[1],rows:null,points:20,image:null}]};

beforeAll(()=>{
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true;}});
 Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false;}});
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();authorizeMock.mockReset();authorizeMock.mockResolvedValue('short-lived-token');});

it('shows a teacher preview before committing and keeps the same signed preview after a lost response',async()=>{
 const commits:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.endsWith('/config'))return Response.json({clientId:'configured'});
  if(path.endsWith('/preview'))return Response.json(preview);
  commits.push(init!.body as string);
  if(commits.length===1)throw Error('lost');
  return Response.json({topicId:'private',questions:1,copied:true,ready:false});
 }));
 const saved=vi.fn();
 render(<FormsImportDialog topic={topic} onClose={()=>{}} onSaved={saved}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và đọc Forms'}));
 await screen.findByText('Câu xem trước');
 expect(screen.getByText('Đáp án: B')).toBeTruthy();
 expect(commits).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập 1 câu'}));
 await screen.findByRole('alert');
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập 1 câu'}));
 await screen.findByText(/Đã nhập 1 câu/);
 expect(commits[0]).toBe(commits[1]);
 expect(saved).toHaveBeenCalledTimes(1);
});

it('lets an editable topic paste a Google Forms edit link, authorizes first, saves formId, then previews',async()=>{
 const editable={...topic,kind:'teacher' as const,canEdit:true,formId:null,version:3};
 const events:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  events.push((init?.method||'GET')+' '+path);
  if(path.endsWith('/config'))return Response.json({clientId:'configured'});
  if(path==='/api/teacher/question-bank/tests/t1'&&init?.method==='PUT'){
   const body=JSON.parse(String(init.body));
   expect(body).toMatchObject({version:3,formId:'NEW_FORM_ID_98765'});
   return Response.json({id:'t1',version:4});
  }
  if(path.endsWith('/preview'))return Response.json({...preview,copied:false});
  throw Error('Unexpected '+path);
 }));
 authorizeMock.mockImplementationOnce(async()=>{events.push('OAUTH');return 'tok';});
 const saved=vi.fn();
 render(<FormsImportDialog topic={editable} onClose={()=>{}} onSaved={saved}/>);
 const input=await screen.findByLabelText('Link Google Forms');
 fireEvent.change(input,{target:{value:'https://docs.google.com/forms/d/NEW_FORM_ID_98765/edit'}});
 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và đọc Forms'}));
 await screen.findByText('Câu xem trước');
 expect(events.indexOf('OAUTH')).toBeLessThan(events.indexOf('PUT /api/teacher/question-bank/tests/t1'));
 expect(events.indexOf('PUT /api/teacher/question-bank/tests/t1')).toBeLessThan(events.indexOf('POST /api/teacher/topics/t1/forms/preview'));
 // Closing after linking without committing should still refresh parent version.
 fireEvent.click(screen.getByRole('button',{name:'Đóng nhập Forms'}));
 await waitFor(()=>expect(saved).toHaveBeenCalledTimes(1));
});

it('rejects responder viewform links without calling OAuth or backend APIs',async()=>{
 const editable={...topic,kind:'teacher' as const,canEdit:true,formId:null,version:1};
 const fetch=vi.fn(async(path:string)=>path.endsWith('/config')?Response.json({clientId:'configured'}):Response.json({}));
 vi.stubGlobal('fetch',fetch);
 render(<FormsImportDialog topic={editable} onClose={()=>{}} onSaved={()=>{}}/>);
 const input=await screen.findByLabelText('Link Google Forms');
 fireEvent.change(input,{target:{value:'https://docs.google.com/forms/d/e/1FAIpQLSfDummy/viewform'}});
 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và đọc Forms'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent',expect.stringContaining('viewform'));
 expect(authorizeMock).not.toHaveBeenCalled();
});

it('blocks import for source problems and explains missing one-time Google setup',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.endsWith('/config')?{clientId:null}:{})));
 const view=render(<FormsImportDialog topic={topic} onClose={()=>{}} onSaved={()=>{}}/>);
 await screen.findByText(/Chưa cấu hình kết nối Google/);
 expect(screen.queryByRole('button',{name:'Kết nối Google và đọc Forms'})).toBeNull();
 view.unmount();
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.endsWith('/config')?{clientId:'configured'}:{...preview,preview:null,issues:[{itemId:'q',message:'Thiếu đáp án'}]})));
 render(<FormsImportDialog topic={topic} onClose={()=>{}} onSaved={()=>{}}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Kết nối Google và đọc Forms'}));
 await screen.findByText(/Thiếu đáp án/);
 expect(screen.queryByRole('button',{name:'Xác nhận nhập 1 câu'})).toBeNull();
});
