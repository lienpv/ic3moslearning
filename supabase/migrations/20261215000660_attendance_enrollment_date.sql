-- Optional enrollment date for students added from Attendance.
-- Keeps the existing school lock, authorization and receipt replay before any mutation.
begin;

create or replace function public.teacher_roster_write(p_token_hash text,p_request_id text,p_fingerprint text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;ctx jsonb;uid uuid;school uuid;cls public.classes;st public.students;new_student public.students;item jsonb;cid uuid;sid uuid;
 result jsonb:='{}';pins jsonb:='[]';added jsonb:='[]';today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;affected uuid[]:='{}';enrolled_day date;begin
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
  enrolled_day:=today;
  if p_input ? 'enrolledOn' then
   if jsonb_typeof(p_input->'enrolledOn') is distinct from 'string' or p_input->>'enrolledOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT';end if;
   begin enrolled_day:=(p_input->>'enrolledOn')::date;exception when others then raise exception 'INVALID_INPUT';end;
   if to_char(enrolled_day,'YYYY-MM-DD')<>(p_input->>'enrolledOn') then raise exception 'INVALID_INPUT';end if;
  end if;
  for item in select value from jsonb_array_elements(p_input->'students') loop
   new_student:=public.roster_insert_student(cid,item->>'fullName',item->>'note',item->>'pinHash');
   if p_input ? 'enrolledOn' then update public.enrollment_periods set from_date=enrolled_day where student_id=new_student.id;end if;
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

commit;
