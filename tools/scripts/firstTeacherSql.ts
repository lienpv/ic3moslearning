export interface FirstTeacher {school:string;username:string;displayName:string;passwordHash:string}
export function firstTeacherSql(data:FirstTeacher,schema='public'):string {
 if(!/^[a-z_][a-z0-9_]*$/.test(schema))throw Error('Invalid schema');
 if(!data.school.trim()||!data.username.trim()||data.username.length>80||!data.displayName.trim()||!data.passwordHash)throw Error('Invalid first teacher');
 const payload=Buffer.from(JSON.stringify(data),'utf8').toString('base64');
 // Only the encoded data and a checked identifier enter the SQL text.
 return `do $ic3_bootstrap$
 declare payload jsonb := convert_from(decode('${payload}','base64'),'UTF8')::jsonb; school_id uuid;
 begin
  perform pg_advisory_xact_lock(hashtext('ic3-initial-teacher'));
  if exists(select 1 from ${schema}.users) then raise exception 'INITIAL_TEACHER_ALREADY_EXISTS'; end if;
  select id into school_id from ${schema}.schools where name=payload->>'school' order by id limit 1;
  if school_id is null then insert into ${schema}.schools(name) values(payload->>'school') returning id into school_id; end if;
  insert into ${schema}.users(school_id,username,password_hash,display_name,role,must_change_password)
   values(school_id,payload->>'username',payload->>'passwordHash',payload->>'displayName','teacher',true);
 end $ic3_bootstrap$;`;
}
