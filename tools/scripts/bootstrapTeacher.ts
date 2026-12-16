import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,unlinkSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {hashSecret} from '../../supabase/functions/_shared/password.ts';
import {firstTeacherSql} from './firstTeacherSql.ts';
import {withOperatorLock} from './operatorLock.ts';

const {values}=parseArgs({options:{username:{type:'string'},school:{type:'string'},'show-temporary-password':{type:'boolean',default:false}}});
const username=values.username?.trim();
if(!username||username.length>80)throw Error('Provide --username (maximum 80 characters).');
const project='rugtzfigswpodskbqflr';
const environments=JSON.parse(readFileSync('supabase/environments.json','utf8'));
if(environments.production.projectRef!==project||environments.production.region!=='ap-southeast-1')throw Error('Unexpected cloud target.');
const npmCli=process.env.npm_execpath;
if(!npmCli)throw Error('Run through npm run bootstrap:teacher.');
const globalModules=execFileSync(process.execPath,[npmCli,'root','-g'],{encoding:'utf8'}).trim();
interface Credential {getPassword():string|null;setPassword(value:string):void}
const {Entry}=createRequire(path.join(globalModules,'package.json'))('@napi-rs/keyring') as {Entry:new(service:string,account:string)=>Credential};
const service='ic3moslearning/'+project;
const credential=new Entry(service,'teacher-temp:'+username);
const cli=path.resolve('node_modules/supabase/dist/supabase.js');
const scratch=path.resolve('.superpowers/sdd/first-playable');
mkdirSync(scratch,{recursive:true});
function query(sql:string,readOnly=true):{rows?:{username:string;must_change_password:boolean}[]} {
 const file=path.join(scratch,'operator-'+randomUUID()+'.sql');
 writeFileSync(file,sql,{mode:0o600,flag:'wx'});
 try {
  const output=execFileSync(process.execPath,[cli,'db','query','--remote='+project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output-format','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  return JSON.parse(output);
 }catch{throw Error('Cloud operator query failed. No password or token was printed.');}
 finally{unlinkSync(file);}
}
await withOperatorLock(project,async()=>{
const users=query('select username,must_change_password from public.users order by username').rows||[];
const existing=users.find(user=>user.username===username);
if(values['show-temporary-password']){
 if(!existing?.must_change_password)throw Error('No initial password to display; existing passwords are never reset.');
 const password=credential.getPassword();
 if(!password)throw Error('Temporary password is not in this computer’s credential store.');
 // This opt-in mode is for the owner to run in their private terminal, never an agent log.
 console.log(password);
}else if(existing){
 console.log('Teacher already exists; kept its password and permissions.');
}else{
 if(users.length)throw Error('First-teacher bootstrap is closed because users already exist.');
 const school=values.school?.trim();
 if(!school)throw Error('Provide --school for the first teacher.');
 const pepper=new Entry(service,'SECRET_PEPPER').getPassword();
 if(!pepper)throw Error('Cloud pepper is not in this computer’s credential store.');
 const password=credential.getPassword()||'IC3-'+randomBytes(18).toString('base64url');
 credential.setPassword(password);
 const passwordHash=await hashSecret(password,pepper);
 query(firstTeacherSql({school,username,displayName:username,passwordHash}),false);
 console.log(JSON.stringify({created:true,username,mustChangePassword:true,temporaryPassword:'Windows Credential Manager'}));
 const origin='https://ic3moslearning.pages.dev';
 const response=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 if(response.status!==200)throw Error('Teacher created; hosted login check failed. No credential reset was attempted.');
 const sessionCookie=response.headers.getSetCookie().find(value=>value.startsWith('ic3_session='));
 if(!sessionCookie?.includes('HttpOnly')||!sessionCookie.includes('Secure'))throw Error('Hosted cookie flags failed.');
 const cookie=sessionCookie.split(';')[0];
 const session=await fetch(origin+'/api/auth/me',{headers:{Cookie:cookie}});
 const actor=await session.json() as {kind?:string;mustChangePassword?:boolean};
 if(actor.kind!=='teacher'||actor.mustChangePassword!==true)throw Error('Hosted teacher session gate failed.');
 const overview=await fetch(origin+'/api/teacher/overview',{headers:{Cookie:cookie}});
 if(overview.status!==403)throw Error('First-password gate failed.');
 await fetch(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie}});
 console.log(JSON.stringify({hostedLogin:200,me:session.status,firstPasswordGate:403,httpOnly:true,secure:true}));
}
});
