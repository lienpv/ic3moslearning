import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {parseArgs} from 'node:util';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import read from 'read-excel-file/node';
import write from 'write-excel-file/node';
import {parseSourceSheet} from '../import/sourceSheet';
import {sourceSheetSql,type SourceImportJob} from '../import/sourceSheetSql';
import {normalizeImportName} from '../../packages/shared/src/excelImport';
import {hashSecret,verifySecret} from '../../supabase/functions/_shared/password';
import {withOperatorLock} from './operatorLock';
import {readDeployedSecretDigest} from './deployedSecret';
const project='rugtzfigswpodskbqflr',scratch=path.resolve('.superpowers/sdd/first-playable');
const {values}=parseArgs({options:{file:{type:'string'},'sheet-id':{type:'string'},username:{type:'string'},prepare:{type:'boolean'},apply:{type:'string'}}});
const env=JSON.parse(await fs.readFile('supabase/environments.json','utf8'));if(env.production.projectRef!==project||env.production.region!=='ap-southeast-1')throw Error('Unexpected project');
await fs.mkdir(scratch,{recursive:true});
function rows(value:unknown):Record<string,unknown>[]{if(Array.isArray(value))return value;if(value&&typeof value==='object'&&Array.isArray((value as {rows?:unknown}).rows))return (value as {rows:Record<string,unknown>[]}).rows;throw Error('Unexpected CLI result');}
async function query(sql:string,readOnly=true){const file=path.join(scratch,'sheet-query-'+randomUUID()+'.sql');await fs.writeFile(file,sql,{mode:0o600,flag:'wx'});try{
 const output=execFileSync(process.execPath,[path.resolve('node_modules/supabase/dist/supabase.js'),'db','query','--remote='+project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output-format','json','--agent','no'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:20*1024*1024});
 return readOnly?rows(JSON.parse(output)):[];
}catch{throw Error('Source query failed. No raw data or credentials printed.');}finally{await fs.unlink(file);}}
const encoded=(value:string)=>`convert_from(decode('${Buffer.from(value).toString('base64')}','base64'),'UTF8')`;
interface Credential{getPassword():string|null;setPassword(value:string):void;deleteCredential():void}
async function credentials(){const npmCli=process.env.npm_execpath;if(!npmCli)throw Error('Run with npm run import:source-sheet');const root=execFileSync(process.execPath,[npmCli,'root','-g'],{encoding:'utf8'}).trim();return createRequire(path.join(root,'package.json'))('@napi-rs/keyring') as {Entry:new(service:string,account:string)=>Credential};}
function pinFor(seed:Buffer,id:string){let counter=0;for(;;){const bytes=createHmac('sha256',seed).update('sheet-pin:v1:'+id+':'+counter++).digest();for(let i=0;i<8;i++){const n=bytes.readUInt32BE(i*4);if(n<4294960000)return String(n%10000).padStart(4,'0');}}}
await withOperatorLock(project,async()=>{
 if(values.apply){
  const jobPath=path.resolve(values.apply);if(!jobPath.startsWith(path.resolve('data/export')+path.sep))throw Error('Use a prepared job in data/export');
  const job=JSON.parse(await fs.readFile(jobPath,'utf8')) as SourceImportJob&{completed?:boolean};if(job.completed)throw Error('This job is complete. Lost PINs must be reset individually in the app.');
  const {Entry}=await credentials(),seedStore=new Entry('ic3moslearning/'+project,'sheet-run:'+job.runId),saved=seedStore.getPassword();if(!saved)throw Error('Prepared PIN seed is not on this machine.');
  const pepper=new Entry('ic3moslearning/'+project,'SECRET_PEPPER').getPassword();if(!pepper)throw Error('Production pepper not on this machine');
  let metadata:unknown;try{metadata=JSON.parse(execFileSync(process.execPath,[path.resolve('node_modules/supabase/dist/supabase.js'),'secrets','list','--remote='+project,'--output-format','json','--agent','no'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));}catch{throw Error('Cannot verify deployed credential digest. No data imported.');}
  const digest=readDeployedSecretDigest(metadata,'SECRET_PEPPER');
  if(digest!==createHash('sha256').update(pepper).digest('hex'))throw Error('Deployed credential digest does not match this machine. No data imported.');
  const sample=job.students.find(s=>s.pinHash);if(sample&&!await verifySecret(pinFor(Buffer.from(saved,'base64'),sample.id),sample.pinHash,pepper))throw Error('Prepared PIN seed/hash mismatch. No data imported.');
  await query(sourceSheetSql(job),false);
  const receipt=(await query(`select payload from public.legacy_records where collection='source_sheet_runs' and source_key=${encoded(job.runId)}`))[0]?.payload as {createdStudentIds:string[]}|undefined;if(!receipt)throw Error('Commit not confirmed; keep this job and retry.');
  const ids=receipt.createdStudentIds,pins:unknown[][]=[['Lớp','Mã học sinh','Họ và tên','PIN']];
  if(ids.length){
   const checked=await query(`select id,external_id,pin_hash from public.students where id in(select value::uuid from jsonb_array_elements_text(convert_from(decode('${Buffer.from(JSON.stringify(ids)).toString('base64')}','base64'),'UTF8')::jsonb))`);
   for(const entry of checked){const prepared=job.students.find(s=>s.id===entry.id),source=job.source.students.find(s=>s.externalId===entry.external_id);if(!prepared||!source||prepared.pinHash!==entry.pin_hash)throw Error('A PIN changed after import. Keep the job for operator review.');pins.push([source.className,source.externalId,source.fullName,pinFor(Buffer.from(saved,'base64'),prepared.id)]);}
   if(pins.length!==ids.length+1)throw Error('Imported students do not match the receipt.');
  }
  let pinFile:string|null=null;if(ids.length){await fs.mkdir('data/pins',{recursive:true});pinFile='data/pins/source-'+job.runId+'.xlsx';await write(pins.map(row=>row.map(value=>({type:String,value:String(value),format:'@'}))),{sheet:'PIN moi',columns:[{width:18},{width:48},{width:36},{width:12}]}).toFile(pinFile);}
  await fs.writeFile(jobPath,JSON.stringify({...job,completed:true,pinFile},null,2),{mode:0o600});
  console.log(JSON.stringify({committed:true,classes:job.source.classes.length,students:job.source.students.length,topics:job.source.topics.length,newStudents:ids.length,pinFile,newClassesLocked:true,existingClassAccessPreserved:true,newTopicsReady:false}));return;
 }
 if(!values.file||!values['sheet-id']||!values.username)throw Error('Provide --file, --sheet-id and --username; add --prepare after reviewing preview.');
 const source=parseSourceSheet(await read(values.file),values['sheet-id']);if(source.issues.length){console.log(JSON.stringify({valid:false,issues:source.issues}));return;}
 const context=(await query(`select jsonb_build_object('id',u.id,'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'grade',c.khoi,'teacherId',c.teacher_id)) from public.classes c where c.school_id=u.school_id),'[]'::jsonb),'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'className',c.name,'externalId',s.external_id,'sourceName',coalesce(s.source_name,s.full_name))) from public.students s join public.classes c on c.id=s.class_id where c.teacher_id=u.id),'[]'::jsonb),'topics',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'ownerId',owner_id,'formId',legacy_form_id)) from public.topics),'[]'::jsonb)) as data from public.users u where username=${encoded(values.username)}`))[0]?.data as {id:string;classes:{id:string;name:string;grade:number;teacherId:string}[];students:{id:string;className:string;externalId:string;sourceName:string}[];topics:{id:string;kind:string;ownerId:string|null;formId:string}[]}|undefined;
 if(!context)throw Error('Teacher not found');let conflicts=0;
 for(const cls of source.classes){const old=context.classes.find(c=>c.name===cls.name);if(old&&(old.teacherId!==context.id||old.grade!==cls.grade))conflicts++;}
 const existing=new Map<string,string>();for(const student of source.students){const old=context.students.find(s=>s.className===student.className&&s.externalId===student.externalId);if(old){if(normalizeImportName(old.sourceName)!==normalizeImportName(student.fullName))conflicts++;existing.set(student.externalId,old.id);}else if(context.students.some(s=>s.className===student.className&&normalizeImportName(s.sourceName)===normalizeImportName(student.fullName)))conflicts++;}
 const unmatchedExisting=context.students.filter(s=>s.externalId?.startsWith('GS-')&&!source.students.some(n=>n.externalId===s.externalId)).length;
 if(unmatchedExisting&&existing.size<source.students.length)conflicts++;
 for(const topic of source.topics){const old=context.topics.find(t=>t.id===topic.id);if(old&&(old.kind!==topic.kind||old.formId!==topic.formId||(old.kind==='teacher'&&old.ownerId!==context.id)))conflicts++;if(!old&&context.topics.some(t=>t.formId===topic.formId))conflicts++;}
 console.log(JSON.stringify({valid:conflicts===0,classes:source.classes.length,students:source.students.length,topics:source.topics.length,newClasses:source.classes.filter(c=>!context.classes.some(x=>x.name===c.name)).length,newStudents:source.students.length-existing.size,newTopics:source.topics.filter(t=>!context.topics.some(x=>x.id===t.id)).length,unmatchedExisting,conflicts}));
 if(conflicts||!values.prepare)return;
 const {Entry}=await credentials(),pepper=new Entry('ic3moslearning/'+project,'SECRET_PEPPER').getPassword();if(!pepper)throw Error('Production pepper not on this machine');
 const runId=randomUUID(),seed=randomBytes(32);new Entry('ic3moslearning/'+project,'sheet-run:'+runId).setPassword(seed.toString('base64'));
 const entries:SourceImportJob['students']=[];for(let i=0;i<source.students.length;i+=4){entries.push(...await Promise.all(source.students.slice(i,i+4).map(async s=>{const id=existing.get(s.externalId)??randomUUID();return {externalId:s.externalId,id,pinHash:existing.has(s.externalId)?'':await hashSecret(pinFor(seed,id),pepper)};})));}
 const job:SourceImportJob={runId,teacherUsername:values.username,source,sourceHash:createHash('sha256').update(JSON.stringify(source)).digest('hex'),students:entries};await fs.mkdir('data/export',{recursive:true});const jobPath='data/export/source-job-'+runId+'.json';await fs.writeFile(jobPath,JSON.stringify(job),{mode:0o600,flag:'wx'});console.log(JSON.stringify({prepared:true,jobPath,newStudents:source.students.length-existing.size}));
});
