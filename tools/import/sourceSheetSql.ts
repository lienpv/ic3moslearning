import type {SourceSheetData} from './sourceSheet';
import {createHash} from 'node:crypto';
export interface SourceImportJob {runId:string;teacherUsername:string;source:SourceSheetData;sourceHash:string;students:{externalId:string;id:string;pinHash:string}[]}
export function sourceSheetSql(job:SourceImportJob):string {
 if(job.source.issues.length||!job.teacherUsername||!job.runId||job.students.length!==job.source.students.length)throw Error('Unvalidated source job');
 const binding=createHash('sha256').update(JSON.stringify({teacherUsername:job.teacherUsername,source:job.source,students:job.students})).digest('hex');
 const encoded=Buffer.from(JSON.stringify({...job,sourceHash:binding}),'utf8').toString('base64');
 return `do $ic3_sheet$
 declare p jsonb:=convert_from(decode('${encoded}','base64'),'UTF8')::jsonb; u public.users;c public.classes;s public.students;t public.topics;row jsonb;pin jsonb;prior jsonb;created jsonb:='[]';
 begin
 select * into u from public.users where username=p->>'teacherUsername';if u.id is null or u.role not in('teacher','admin') then raise exception 'SOURCE_TEACHER_NOT_FOUND';end if;
 perform pg_advisory_xact_lock(hashtextextended('excel-school:'||u.school_id::text,0));
 select payload into prior from public.legacy_records where school_id=u.school_id and collection='source_sheet_runs' and source_key=p->>'runId';
 if found then if prior->>'sourceHash'<>p->>'sourceHash' then raise exception 'SOURCE_RUN_CONFLICT';end if;return;end if;
 -- This source has no student IDs: never silently interpret a rename/removal plus addition as a new identity.
 if exists(select 1 from public.students rs join public.classes rc on rc.id=rs.class_id where rc.teacher_id=u.id and rs.external_id like 'GS-%'
  and not exists(select 1 from jsonb_array_elements(p->'source'->'students') r where r->>'externalId'=rs.external_id))
 and exists(select 1 from jsonb_array_elements(p->'source'->'students') r where not exists(select 1 from public.students rs join public.classes rc on rc.id=rs.class_id where rc.teacher_id=u.id and rc.name=r->>'className' and rs.external_id=r->>'externalId')) then raise exception 'SOURCE_IDENTITY_CONFLICT';end if;
 for row in select value from jsonb_array_elements(p->'source'->'classes') loop
  select * into c from public.classes where school_id=u.school_id and name=row->>'name';
  if c.id is null then insert into public.classes(school_id,teacher_id,khoi,name) values(u.school_id,u.id,(row->>'grade')::int,row->>'name');
  elsif c.teacher_id<>u.id or c.khoi<>(row->>'grade')::int then raise exception 'SOURCE_SCOPE_CONFLICT';end if;
 end loop;
 for row in select value from jsonb_array_elements(p->'source'->'students') loop
  select * into c from public.classes where school_id=u.school_id and teacher_id=u.id and name=row->>'className';if c.id is null then raise exception 'SOURCE_SCOPE_CONFLICT';end if;
  select * into s from public.students where class_id=c.id and external_id=row->>'externalId';
  if s.id is not null then
   if public.roster_name_key(coalesce(s.source_name,s.full_name))<>public.roster_name_key(row->>'fullName') then raise exception 'SOURCE_IDENTITY_CONFLICT';end if;
  else
   if exists(select 1 from public.students where class_id=c.id and (name_key=public.roster_name_key(row->>'fullName') or public.roster_name_key(source_name)=public.roster_name_key(row->>'fullName'))) then raise exception 'SOURCE_IDENTITY_CONFLICT';end if;
   select value into pin from jsonb_array_elements(p->'students') where value->>'externalId'=row->>'externalId';
   if pin is null or pin->>'pinHash' is null or pin->>'pinHash' !~ '^ic3-pbkdf2\\$1\\$600000\\$[a-f0-9]{32}\\$[a-f0-9]{64}$' then raise exception 'SOURCE_PIN_INVALID';end if;
   insert into public.students(id,class_id,external_id,source_name,full_name,name_key,note,pin_hash) values((pin->>'id')::uuid,c.id,row->>'externalId',row->>'fullName',row->>'fullName',public.roster_name_key(row->>'fullName'),row->>'note',pin->>'pinHash');
   insert into public.enrollment_periods(student_id,source) values((pin->>'id')::uuid,'i');created:=created||jsonb_build_array(pin->>'id');
  end if;
 end loop;
 for row in select value from jsonb_array_elements(p->'source'->'topics') loop
  select * into t from public.topics where id=row->>'id';
  if t.id is not null then
   if t.kind<>row->>'kind' or (t.kind='teacher' and t.owner_id<>u.id) or t.legacy_form_id is distinct from row->>'formId' then raise exception 'SOURCE_TOPIC_CONFLICT';end if;
  else
   if exists(select 1 from public.topics where legacy_form_id=row->>'formId') then raise exception 'SOURCE_TOPIC_CONFLICT';end if;
   insert into public.topics(id,khoi,chude,test,kind,owner_id,legacy_form_id,external_id,ready) values(row->>'id',(row->>'grade')::int,row->>'subject',row->>'title',row->>'kind',case when row->>'kind'='teacher' then u.id else null end,row->>'formId',row->>'id',false);
  end if;
 end loop;
 insert into public.resource_revisions(school_id,resource_key) values(u.school_id,'classes') on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 insert into public.resource_revisions(school_id,resource_key) select u.school_id,'roster:'||id from public.classes where teacher_id=u.id on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 insert into public.legacy_records(school_id,collection,source_key,payload) values(u.school_id,'source_sheet_runs',p->>'runId',jsonb_build_object('sourceId',p->'source'->>'sourceId','sourceHash',p->>'sourceHash','createdStudentIds',created,'classes',jsonb_array_length(p->'source'->'classes'),'students',jsonb_array_length(p->'source'->'students'),'topics',jsonb_array_length(p->'source'->'topics')));
 end $ic3_sheet$;`;
}
