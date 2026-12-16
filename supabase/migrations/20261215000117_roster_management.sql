-- Enrollment/attendance base moved forward from 004 to enforce safe roster operations.
create table public.enrollment_periods (
 id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students on delete cascade,
 from_date date,off_date date,source text not null check(source in('a','i','w')),
 check(from_date is null or off_date is null or off_date>=from_date)
);
create index enrollment_student_idx on public.enrollment_periods(student_id);
create function public.roster_student_active(p_student_id uuid,p_day date) returns boolean language sql stable security definer set search_path='' as $$
select not exists(select 1 from public.enrollment_periods where student_id=p_student_id) or exists(select 1 from public.enrollment_periods where student_id=p_student_id and (from_date is null or from_date<=p_day) and (off_date is null or off_date>p_day))
$$;
create table public.attendance_sessions (
 id uuid primary key default gen_random_uuid(),class_id uuid not null references public.classes on delete cascade,
 day date not null,n integer not null check(n>0),slot text not null default '',periods smallint not null check(periods in(1,2)),
 make_up_for date,source text not null check(source in('web','import')),saved_at timestamptz not null,unique(class_id,day,n)
);
create table public.attendance_marks (
 session_id uuid not null references public.attendance_sessions on delete cascade,student_id uuid not null references public.students,
 status text not null check(status in('absent','unknown')),primary key(session_id,student_id)
);
do $$declare t text;begin foreach t in array array['enrollment_periods','attendance_sessions','attendance_marks'] loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant all on public.%I to service_role',t);end loop;end$$;

create function public.roster_name_key(p_name text) returns text language sql immutable set search_path='' as $$select lower(regexp_replace(btrim(normalize(p_name,NFC)),'\s+',' ','g'))$$;
create function public.roster_suffix(p_index integer) returns text language plpgsql immutable set search_path='' as $$
begin if p_index>=26 then return public.roster_suffix(p_index/26-1)||chr(65+p_index%26);end if;return chr(65+p_index);end$$;
create function public.roster_insert_student(p_class_id uuid,p_name text,p_note text,p_hash text) returns public.students
language plpgsql security definer set search_path='' as $$
declare base text:=public.roster_name_key(p_name);total integer;label text;candidate text;result public.students;begin
 if p_name is null or length(p_name) not between 1 and 120 or p_note is null or length(p_note)>1000 or p_hash is null or p_hash !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 select count(*) into total from public.students where class_id=p_class_id and public.roster_name_key(coalesce(source_name,full_name))=base;
 label:=p_name;
 if total>0 then
  if exists(select 1 from public.students where class_id=p_class_id and name_key=base) then
   if exists(select 1 from public.students where class_id=p_class_id and name_key=public.roster_name_key(p_name||' A')) then raise exception 'NAME_CONFLICT';end if;
   update public.students set full_name=coalesce(source_name,full_name)||' A',name_key=public.roster_name_key(coalesce(source_name,full_name)||' A'),source_name=coalesce(source_name,full_name) where class_id=p_class_id and name_key=base;
  end if;
  loop label:=p_name||' '||public.roster_suffix(total);exit when not exists(select 1 from public.students where class_id=p_class_id and name_key=public.roster_name_key(label));total:=total+1;end loop;
 end if;
 if exists(select 1 from public.students where class_id=p_class_id and name_key=public.roster_name_key(label)) then raise exception 'NAME_CONFLICT';end if;
 insert into public.students(class_id,full_name,name_key,source_name,note,pin_hash,external_id)
 values(p_class_id,label,public.roster_name_key(label),p_name,p_note,p_hash,'HS-'||replace(gen_random_uuid()::text,'-','')) returning * into result;
 insert into public.enrollment_periods(student_id,from_date,source) values(result.id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,'w');return result;
end$$;

create function public.teacher_roster_context(p_token_hash text,p_request_id text,p_fingerprint text,p_student_id uuid,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;r public.teacher_import_receipts;s public.students;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 select * into r from public.teacher_import_receipts where teacher_id=(a->>'id')::uuid and request_id='roster:'||p_request_id;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return jsonb_build_object('actorId',a->>'id','receipt',r.result);end if;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 if p_student_id is not null then
  select * into s from public.students where id=p_student_id; if not found then raise exception 'FORBIDDEN';end if;
  perform public.teacher_can_manage_class(p_token_hash,s.class_id);
 end if;
 return jsonb_build_object('actorId',a->>'id','receipt',null,'secret',case when s.id is null then null else jsonb_build_object('pinHash',s.pin_hash,'classId',s.class_id) end);
end$$;

create function public.teacher_roster_write(p_token_hash text,p_request_id text,p_fingerprint text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;ctx jsonb;uid uuid;school uuid;cls public.classes;st public.students;new_student public.students;item jsonb;cid uuid;sid uuid;
 result jsonb:='{}';pins jsonb:='[]';added jsonb:='[]';today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;affected uuid[]:='{}';begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;school:=(a->>'schoolId')::uuid;
 if p_request_id is null or p_request_id !~ '^[a-f0-9-]{36}$' or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('excel-school:'||school::text,0));
 ctx:=public.teacher_roster_context(p_token_hash,p_request_id,p_fingerprint,null,null);if ctx->'receipt'<>'null'::jsonb then return ctx->'receipt';end if;
 cid:=(p_input->>'classId')::uuid;sid:=(p_input->>'studentId')::uuid;
 if cid is not null then perform public.teacher_can_manage_class(p_token_hash,cid);select * into cls from public.classes where id=cid for update;end if;
 if sid is not null then
  select * into st from public.students where id=sid for update;if not found then raise exception 'FORBIDDEN';end if;
  perform public.teacher_can_manage_class(p_token_hash,st.class_id);affected:=array_append(affected,st.class_id);
 end if;
 if p_action='class.create' then
  if exists(select 1 from public.classes where school_id=school and name=p_input->>'name') then raise exception 'CLASS_EXISTS';end if;
  insert into public.classes(school_id,teacher_id,khoi,name,note,locked) values(school,uid,(p_input->>'khoi')::smallint,p_input->>'name',coalesce(p_input->>'note',''),coalesce((p_input->>'locked')::boolean,true)) returning * into cls;
  result:=jsonb_build_object('id',cls.id);affected:=array_append(affected,cls.id);
 elsif p_action='class.update' then
  if cls.id is null then raise exception 'FORBIDDEN';end if;
  if exists(select 1 from public.classes where school_id=school and name=coalesce(p_input->>'name',cls.name) and id<>cid) then raise exception 'CLASS_EXISTS';end if;
  if left(coalesce(p_input->>'name',cls.name),1)<>coalesce(p_input->>'khoi',cls.khoi::text) then raise exception 'INVALID_INPUT';end if;
  update public.classes set name=coalesce(p_input->>'name',name),khoi=coalesce((p_input->>'khoi')::smallint,khoi),note=coalesce(p_input->>'note',note),locked=coalesce((p_input->>'locked')::boolean,locked) where id=cid;
  if coalesce((p_input->>'locked')::boolean,false) then update public.app_sessions set revoked_at=now() where student_id in(select id from public.students where class_id=cid) and revoked_at is null;end if;
  affected:=array_append(affected,cid);
 elsif p_action='class.delete' then
  if cls.id is null then raise exception 'FORBIDDEN';end if;
  if exists(select 1 from public.submissions where class_id=cid) or exists(select 1 from public.attendance_sessions where class_id=cid) then raise exception 'CLASS_HAS_HISTORY';end if;
  delete from public.app_sessions where student_id in(select id from public.students where class_id=cid);delete from public.classes where id=cid;
 elsif p_action='student.add' then
  if cls.id is null or jsonb_typeof(p_input->'students') is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
  if jsonb_array_length(p_input->'students') not between 1 and 5 then raise exception 'INVALID_INPUT';end if;
  for item in select value from jsonb_array_elements(p_input->'students') loop
   new_student:=public.roster_insert_student(cid,item->>'fullName',item->>'note',item->>'pinHash');
   added:=added||jsonb_build_array(jsonb_build_object('id',new_student.id,'fullName',new_student.full_name,'note',new_student.note));
   pins:=pins||jsonb_build_array(jsonb_build_object('id',new_student.id,'classId',cid,'index',(item->>'pinIndex')::int,'counter',0));
  end loop;
  -- Earlier students in this same batch may have gained the initial A suffix.
  select jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name,'note',s.note) order by e.ordinality) into added from jsonb_array_elements(added) with ordinality e(value,ordinality) join public.students s on s.id=(e.value->>'id')::uuid;
  result:=jsonb_build_object('added',added,'skipped',p_input->'skipped','names',(select jsonb_agg(jsonb_build_object('id',id,'fullName',full_name)) from public.students where class_id=cid));affected:=array_append(affected,cid);
 elsif p_action='student.update' then
  if st.id is null then raise exception 'FORBIDDEN';end if;
  if p_input ? 'fullName' and p_input->>'fullName'<>st.full_name then
   if exists(select 1 from public.students where class_id=st.class_id and id<>sid and name_key=public.roster_name_key(p_input->>'fullName')) then raise exception 'NAME_CONFLICT';end if;
   update public.students set full_name=p_input->>'fullName',source_name=p_input->>'fullName',name_key=public.roster_name_key(p_input->>'fullName') where id=sid;
  end if;
  if p_input ? 'note' then update public.students set note=p_input->>'note' where id=sid;end if;
 elsif p_action='student.delete' then
  if st.id is null then raise exception 'FORBIDDEN';end if;
  if exists(select 1 from public.submissions where student_id=sid) or exists(select 1 from public.attendance_marks where student_id=sid)
   or exists(select 1 from public.attendance_sessions a where a.class_id=st.class_id and public.roster_student_active(sid,a.day)) then raise exception 'STUDENT_HAS_HISTORY';end if;
  delete from public.app_sessions where student_id=sid;delete from public.students where id=sid;
 elsif p_action='student.reset' then
  if st.id is null then raise exception 'FORBIDDEN';end if;
  if not public.roster_student_active(sid,today) then raise exception 'CONFLICT';end if;
  if st.pin_hash is distinct from p_input->>'previousHash' then raise exception 'CONFLICT';end if;
  if p_input->>'pinHash' is null or p_input->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
  update public.students set pin_hash=p_input->>'pinHash' where id=sid;
  update public.app_sessions set revoked_at=now() where student_id=sid and revoked_at is null;
  result:=jsonb_build_object('id',sid);pins:=jsonb_build_array(jsonb_build_object('id',sid,'classId',st.class_id,'index',0,'counter',(p_input->>'pinCounter')::int));
 else raise exception 'INVALID_INPUT';end if;
 foreach cid in array affected loop
  insert into public.resource_revisions(school_id,resource_key) values(school,'roster:'||cid) on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 end loop;
 result:=result||jsonb_build_object('_pins',pins);
 insert into public.teacher_import_receipts(teacher_id,request_id,fingerprint,result) values(uid,'roster:'||p_request_id,p_fingerprint,result);return result;
end$$;

create function public.teacher_roster_students(p_token_hash text,p_class_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform public.teacher_can_manage_class(p_token_hash,p_class_id);return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name,'note',s.note,'externalId',s.external_id,'periods',coalesce((select jsonb_agg(jsonb_build_object('from',p.from_date,'off',p.off_date) order by p.from_date nulls first) from public.enrollment_periods p where p.student_id=s.id),'[]'::jsonb))) from public.students s where s.class_id=p_class_id),'[]'::jsonb);end$$;
create or replace function public.auth_student_lookup(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('id',s.id,'classId',s.class_id,'fullName',s.full_name,'pinHash',s.pin_hash) from public.students s join public.classes c on c.id=s.class_id where s.id=p_student_id and not c.locked and s.pin_hash is not null and public.roster_student_active(s.id,(now() at time zone 'Asia/Ho_Chi_Minh')::date)
$$;
create or replace function public.public_students(p_class_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name) order by s.full_name),'[]'::jsonb)
from public.students s join public.classes c on c.id=s.class_id where c.id=p_class_id and not c.locked and
public.roster_student_active(s.id,(now() at time zone 'Asia/Ho_Chi_Minh')::date)
$$;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('roster_name_key','roster_suffix','roster_insert_student','roster_student_active','teacher_roster_context','teacher_roster_write','teacher_roster_students') loop
execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;end$$;
