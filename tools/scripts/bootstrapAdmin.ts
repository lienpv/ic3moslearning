import {execFileSync}from'node:child_process';
import {randomBytes,randomUUID}from'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,unlinkSync}from'node:fs';
import {createRequire}from'node:module';
import path from'node:path';
import {parseArgs}from'node:util';
import {hashSecret}from'../../supabase/functions/_shared/password.ts';
import {adminAccountSql,assertAdminTarget}from'./adminAccountSql.ts';
import {withOperatorLock}from'./operatorLock.ts';
import {readBootstrapUsers,requireInitialPassword}from'./bootstrapAccount.ts';
const {values}=parseArgs({options:{username:{type:'string'},'show-temporary-password':{type:'boolean',default:false}}});
if(values.username!=='admin')throw Error('Run with --username admin. Existing users are never promoted or reset.');
const project='rugtzfigswpodskbqflr';assertAdminTarget(JSON.parse(readFileSync('supabase/environments.json','utf8')));
const npmCli=process.env.npm_execpath;if(!npmCli)throw Error('Run through npm run bootstrap:admin.');
const globalModules=execFileSync(process.execPath,[npmCli,'root','-g'],{encoding:'utf8'}).trim();
interface Credential{getPassword():string|null;setPassword(value:string):void}
const {Entry}=createRequire(path.join(globalModules,'package.json'))('@napi-rs/keyring')as{Entry:new(service:string,account:string)=>Credential};
const service='ic3moslearning/'+project,credential=new Entry(service,'admin-temp:admin'),cli=path.resolve('node_modules/supabase/dist/supabase.js');
const scratch=path.resolve('.superpowers/sdd/2026-12-23-plan-ngan-hang-de');mkdirSync(scratch,{recursive:true});
function query(sql:string,readOnly=true):unknown{const file=path.join(scratch,'admin-operator-'+randomUUID()+'.sql');writeFileSync(file,sql,{mode:0o600,flag:'wx'});try{return JSON.parse(execFileSync(process.execPath,[cli,'db','query','--remote='+project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output-format','json','--agent','no'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));}catch{throw Error('Admin operator query failed. No password or token was printed.');}finally{unlinkSync(file);}}
await withOperatorLock(project,async()=>{
 const result=query('select username,role,must_change_password,school_id from public.users order by username');
 const users=readBootstrapUsers(result),rows=(Array.isArray(result)?result:(result as {rows:unknown[]}).rows)as{username:string;role:string;school_id:string}[];
 if(!rows.every(row=>['admin','teacher'].includes(row.role)&&typeof row.school_id==='string'))throw Error('Invalid account state from cloud CLI.');
 const existing=rows.find(row=>row.username.toLowerCase()==='admin');
 if(existing){if(existing.role!=='admin')throw Error('Username admin belongs to an existing teacher; no permissions or password were changed.');
  if(values['show-temporary-password']){requireInitialPassword(users,existing.username);const password=credential.getPassword();if(!password)throw Error('Temporary password is not in this computer’s credential store.');console.log(password);}
  else console.log('Admin already exists; kept its password and permissions.');return;
 }
 if(values['show-temporary-password'])throw Error('Create the initial admin first without --show-temporary-password.');
 const schoolId=rows.find(row=>row.username==='lienpv'&&row.role==='teacher')?.school_id;if(!schoolId)throw Error('Cannot identify the approved school from teacher lienpv.');
 const pepper=new Entry(service,'SECRET_PEPPER').getPassword();if(!pepper)throw Error('Cloud pepper is not in this computer’s credential store.');
 const password=credential.getPassword()||'IC3-'+randomBytes(18).toString('base64url');credential.setPassword(password);
 query(adminAccountSql({schoolId,username:'admin',displayName:'Quản trị',passwordHash:await hashSecret(password,pepper)}),false);
 console.log(JSON.stringify({created:true,username:'admin',role:'admin',mustChangePassword:true,temporaryPassword:'Windows Credential Manager'}));
});
