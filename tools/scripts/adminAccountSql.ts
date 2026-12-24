export interface InitialAdmin{schoolId:string;username:string;displayName:string;passwordHash:string}
export function assertAdminTarget(value:unknown):void{
 const production=value&&typeof value==='object'?(value as {production?:{projectRef?:string;region?:string}}).production:undefined;
 if(production?.projectRef!=='rugtzfigswpodskbqflr'||production.region!=='ap-southeast-1')throw Error('Unexpected cloud target.');
}
export function adminAccountSql(data:InitialAdmin,schema='public'):string{
 if(!/^[a-z_][a-z0-9_]*$/.test(schema))throw Error('Invalid schema');
 if(data.username!=='admin'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.schoolId)||!data.displayName.trim()||!data.passwordHash)throw Error('Invalid initial admin');
 const payload=Buffer.from(JSON.stringify(data),'utf8').toString('base64');
 return `do $ic3_admin$
 declare payload jsonb:=convert_from(decode('${payload}','base64'),'UTF8')::jsonb;
 begin
  perform pg_advisory_xact_lock(hashtext('ic3-initial-admin'));
  if exists(select 1 from ${schema}.users where lower(username)=lower(payload->>'username'))then raise exception 'ADMIN_USERNAME_EXISTS';end if;
  if not exists(select 1 from ${schema}.schools where id=(payload->>'schoolId')::uuid)then raise exception 'ADMIN_SCHOOL_NOT_FOUND';end if;
  insert into ${schema}.users(school_id,username,password_hash,display_name,role,must_change_password)
  values((payload->>'schoolId')::uuid,payload->>'username',payload->>'passwordHash',payload->>'displayName','admin',true);
 end $ic3_admin$;`;
}
