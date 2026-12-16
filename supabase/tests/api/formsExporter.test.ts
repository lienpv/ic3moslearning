import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {expect,it} from 'vitest';
function harness(options:{assets?:number;imageFailure?:boolean}={}){
 const files=new Map<string,{name:string;text:string;parent:string}>(),folders=new Map<string,{name:string;parent:string}>(),props=new Map<string,string>([['FB_KEY','NEVER_EXPORT_SECRET']]);let next=0,version=1,revision='revision-1',busy=false,failManifest=false;
 const file=(id:string)=>({getId:()=>id,getName:()=>files.get(id)!.name,getBlob:()=>({getDataAsString:()=>files.get(id)!.text}),setContent:(text:string)=>{if(failManifest&&files.get(id)!.name==='manifest.json'&&JSON.parse(text).status==='DONE'){failManifest=false;throw Error('Synthetic manifest failure');}files.get(id)!.text=text;return file(id);}});
 const folder=(id:string)=>({getId:()=>id,getUrl:()=> 'https://drive.google.com/drive/folders/'+id,createFolder:(name:string)=>{const key='d'+next++;folders.set(key,{name,parent:id});return folder(key);},createFile:(name:string,text:string)=>{const key='f'+next++;files.set(key,{name,text,parent:id});return file(key);},getFilesByName:(name:string)=>{const matches=[...files].filter(([,value])=>value.parent===id&&value.name===name);let i=0;return {hasNext:()=>i<matches.length,next:()=>file(matches[i++][0])};}});
 const topic={id:'DE1',khoi:'4',cd:'Thiết bị',t:'Bàn phím',fid:'FORM_ID_12345',type:0};
 const getApi=()=>({formId:topic.fid,revisionId:revision,info:{title:topic.t},settings:{quizSettings:{isQuiz:true}},items:[{itemId:'65',title:'Câu hỏi',questionItem:{question:{questionId:'q1',required:false,grading:{pointValue:30,correctAnswers:{answers:[{value:'Đáp án đúng'}]}},choiceQuestion:{type:'RADIO',options:[{value:'Đáp án đúng',image:{contentUri:'https://lh3.googleusercontent.com/image-0'}},{value:'Sai'}]}}}},{itemId:'66',title:'Không được bỏ câu không hỗ trợ',questionItem:{question:{questionId:'q2',required:true,textQuestion:{paragraph:false}}}},...Array.from({length:options.assets??0},(_,i)=>({itemId:String(i+200),imageItem:{image:{contentUri:'https://lh3.googleusercontent.com/image-'+i}}}))]});
 const blob={getContentType:()=> 'image/png',getBytes:()=>[1,2,3]};
 const item=(id:number,type:string)=>({getId:()=>id,getTitle:()=>type==='IMAGE'?'Hình minh họa':'Câu hỏi',getType:()=>type,asImageItem:()=>({getImage:()=>blob})});
 const api={PropertiesService:{getScriptProperties:()=>({getProperty:(key:string)=>props.get(key)||null,setProperty:(key:string,value:string)=>props.set(key,value)})},LockService:{getScriptLock:()=>({tryLock:()=>!busy,releaseLock:()=>{}})},DriveApp:{createFolder:(name:string)=>{const id='d'+next++;folders.set(id,{name,parent:''});return folder(id);},getFolderById:folder,getFileById:file},Utilities:{getUuid:()=> 'run-'+next++,DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(_:unknown,text:string)=>[...createHash('sha256').update(text).digest()],base64Encode:(bytes:number[])=>Buffer.from(bytes).toString('base64')},FormApp:{ItemType:{IMAGE:'IMAGE'},openById:()=>({getItems:()=>[item(99,'IMAGE'),item(101,'MULTIPLE_CHOICE'),item(102,'TEXT')],getItemById:(id:number)=>item(id,'IMAGE')})},UrlFetchApp:{fetch:()=>({getResponseCode:()=>options.imageFailure?403:200,getBlob:()=>blob})},ScriptApp:{getOAuthToken:()=> 'DO_NOT_EXPORT_OAUTH_TOKEN'},fbGetDoc:(path:string)=>path==='meta/topics'?{list:[topic]}:{quiz:version},apiGet:getApi,console:{log:()=>{}},Date,JSON,Object,Array,Number,String,RegExp,Error,encodeURIComponent};
 Object.assign(api,{SpreadsheetApp:{openById:()=>({getSheetByName:(name:string)=>({getDataRange:()=>({getValues:()=>name==='Topic'?[['Khối','Chủ đề','Test','Link Form','Mã','Type'],[4,topic.cd,topic.t,'https://docs.google.com/forms/d/'+topic.fid+'/edit',topic.id,0]]:[['Lớp','Họ và tên'],['4.2','Synthetic student']]})})})}});
 const context=vm.createContext(api);const source=fs.readFileSync('legacy/GoogleFormsExport.gs','utf8');vm.runInContext(source,context);
 const call=(code:string)=>vm.runInContext(code,context);
 const state=()=>{const pointer=JSON.parse(props.get('IC3_FORMS_EXPORT_V1')!);return JSON.parse(files.get(pointer.stateFileId)!.text);};
 return {call,files,props,state,setVersion:(v:number)=>{version=v;},setRevision:(v:string)=>{revision=v;},setBusy:()=>{busy=true;},failFinalManifest:()=>{failManifest=true;}};
}
it('preserves raw answers, points, required, unsupported items and image files without exporting properties/tokens',()=>{
 const h=harness();h.call('IC3ExportFormsStart()');for(let i=0;i<12&&h.state().status==='RUNNING';i++)h.call('IC3ExportFormsContinue()');
 expect(h.state().status).toBe('DONE');const source=[...h.files.values()].find(f=>f.name==='form-0001.json')!;const exported=JSON.parse(source.text);
 expect(exported.form.items[0].questionItem.question).toMatchObject({required:false,grading:{pointValue:30,correctAnswers:{answers:[{value:'Đáp án đúng'}]}}});expect(exported.form.items).toHaveLength(2);
 expect(exported.assets.every((a:{status:string;file:string})=>a.status==='ok'&&!!a.file)).toBe(true);expect(exported.layout[0]).toMatchObject({id:'99',type:'IMAGE',position:0});
 expect([...h.files.values()].map(f=>f.text).join('')).not.toMatch(/NEVER_EXPORT_SECRET|DO_NOT_EXPORT_OAUTH_TOKEN/);
});
it('resumes bounded operations from Drive state without duplicate files and keeps only the pointer in properties',()=>{
 const h=harness({assets:30});h.call('IC3ExportFormsStart()');h.call('IC3ExportFormsContinue()');expect(h.state().status).toBe('RUNNING');
 expect(h.props.get('IC3_FORMS_EXPORT_V1')!.length).toBeLessThan(300);
 for(let i=0;i<20&&h.state().status==='RUNNING';i++)h.call('IC3ExportFormsContinue()');expect(h.state().status).toBe('DONE');
 const paths=[...h.files.values()].map(f=>f.parent+'/'+f.name);expect(new Set(paths).size).toBe(paths.length);
 const before=h.files.size;h.call('IC3ExportFormsContinue()');expect(h.files.size).toBe(before);
});
it('fails closed if metadata changes across runs and leaves exported sources for comparison',()=>{
 const h=harness({assets:30});h.call('IC3ExportFormsStart()');h.call('IC3ExportFormsContinue()');const before=h.files.size;h.setVersion(2);
 expect(()=>h.call('IC3ExportFormsContinue()')).toThrow('SOURCE_CHANGED');expect(h.state().status).toBe('STALE');expect(h.files.size).toBeGreaterThanOrEqual(before);
});
it('checks each Form revision before accepting the completed run',()=>{
 const h=harness({assets:30});h.call('IC3ExportFormsStart()');h.call('IC3ExportFormsContinue()');h.setRevision('revision-2');
 expect(()=>{for(let i=0;i<20&&h.state().status==='RUNNING';i++)h.call('IC3ExportFormsContinue()');}).toThrow('FORM_CHANGED');expect(h.state().status).toBe('STALE');
});
it('records image errors explicitly and keeps all source questions, without claiming a clean export',()=>{
 const h=harness({imageFailure:true});h.call('IC3ExportFormsStart()');for(let i=0;i<12&&h.state().status==='RUNNING';i++)h.call('IC3ExportFormsContinue()');expect(h.state().status).toBe('DONE_WITH_WARNINGS');
 const source=JSON.parse([...h.files.values()].find(f=>f.name==='form-0001.json')!.text);expect(source.form.items).toHaveLength(2);expect(source.assets.some((a:{status:string})=>a.status==='failed')).toBe(true);
});
it('refuses overlapping starts/locked executions without changing the active run',()=>{
 const h=harness();h.call('IC3ExportFormsStart()');const before=h.files.size;expect(()=>h.call('IC3ExportFormsStart()')).toThrow('EXPORT_ALREADY_RUNNING');h.setBusy();expect(()=>h.call('IC3ExportFormsContinue()')).toThrow('EXPORT_BUSY');expect(h.files.size).toBe(before);
});
it('repairs the archive manifest when final state persisted but its following manifest write failed',()=>{
 const h=harness();h.call('IC3ExportFormsStart()');h.failFinalManifest();
 expect(()=>h.call('IC3ExportFormsContinue()')).toThrow('Synthetic manifest failure');expect(h.state().status).toBe('DONE');
 const manifest=()=>JSON.parse([...h.files.values()].find(f=>f.name==='manifest.json')!.text);
 expect(manifest().status).toBe('RUNNING');h.call('IC3ExportFormsContinue()');expect(manifest().status).toBe('DONE');
});
it('can read the supplied Sheet schema without relying on Firestore metadata',()=>{
 const h=harness();h.call("IC3_EXPORT_SOURCE_SHEET_ID='SYNTHETIC_SHEET';fbGetDoc=function(){throw Error('Do not read Firestore in Sheet mode');};");
 h.call('IC3ExportFormsStart()');for(let i=0;i<12&&h.state().status==='RUNNING';i++)h.call('IC3ExportFormsContinue()');expect(h.state().status).toBe('DONE');
 const meta=JSON.parse([...h.files.values()].find(f=>f.name==='source-meta.json')!.text);expect(meta.students).toHaveLength(1);expect(meta.topics[0].fid).toBe('FORM_ID_12345');expect(meta.version.source).toBe('google-sheet');
});
