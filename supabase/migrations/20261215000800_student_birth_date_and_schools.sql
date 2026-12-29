-- Add student birth_date column, school metadata columns, and school management RPCs.
begin;

alter table public.students
  add column if not exists birth_date date;

alter table public.schools
  add column if not exists code text,
  add column if not exists address text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists note text not null default '',
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists schools_code_unique_idx
  on public.schools(lower(btrim(code)))
  where code is not null and btrim(code) <> '';

-- Include birthDate in teacher_catalog students list.
create or replace function public.teacher_catalog(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;begin
  a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
  return jsonb_build_object(
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'grade',c.khoi,'note',c.note,'locked',c.locked,'students',(select count(*)from public.students where class_id=c.id))order by c.name)from public.classes c where c.teacher_id=uid),'[]'::jsonb),
    'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'classId',s.class_id,'externalId',s.external_id,'fullName',s.full_name,'birthDate',s.birth_date,'note',s.note)order by c.name,s.full_name)from public.students s join public.classes c on c.id=s.class_id where c.teacher_id=uid),'[]'::jsonb),
    'topics',public.teacher_question_bank_get(p_token_hash)->'tests'
  );
end$$;

-- Include birthDate in teacher_roster_students.
create or replace function public.teacher_roster_students(p_token_hash text,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.teacher_can_manage_class(p_token_hash,p_class_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name,'birthDate',s.birth_date,'note',s.note,'externalId',s.external_id,'periods',coalesce((select jsonb_agg(jsonb_build_object('from',p.from_date,'off',p.off_date) order by p.from_date nulls first) from public.enrollment_periods p where p.student_id=s.id),'[]'::jsonb))) from public.students s where s.class_id=p_class_id),'[]'::jsonb);
end$$;

-- Update teacher_roster_write to support birthDate on student.add and student.update.
create or replace function public.teacher_roster_write(p_token_hash text,p_request_id text,p_fingerprint text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;ctx jsonb;uid uuid;school uuid;cls public.classes;st public.students;new_student public.students;item jsonb;cid uuid;sid uuid;
 result jsonb:='{}';pins jsonb:='[]';added jsonb:='[]';today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;affected uuid[]:='{}';enrolled_day date;bd date;raw_bd text;begin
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
   bd:=null;
   if item ? 'birthDate' then
    raw_bd:=nullif(btrim(coalesce(item->>'birthDate','')),'');
    if raw_bd is not null then
     if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT';end if;
     begin bd:=raw_bd::date;exception when others then raise exception 'INVALID_INPUT';end;
     if to_char(bd,'YYYY-MM-DD')<>raw_bd then raise exception 'INVALID_INPUT';end if;
     update public.students set birth_date=bd where id=new_student.id;
    end if;
   end if;
   added:=added||jsonb_build_array(jsonb_build_object('id',new_student.id,'fullName',new_student.full_name,'birthDate',bd,'note',new_student.note));
   pins:=pins||jsonb_build_array(jsonb_build_object('id',new_student.id,'classId',cid,'index',(item->>'pinIndex')::int,'counter',0));
  end loop;
  -- Earlier students in this same batch may have gained the initial A suffix.
  select jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name,'birthDate',s.birth_date,'note',s.note) order by e.ordinality) into added from jsonb_array_elements(added) with ordinality e(value,ordinality) join public.students s on s.id=(e.value->>'id')::uuid;
  result:=jsonb_build_object('added',added,'skipped',p_input->'skipped','names',(select jsonb_agg(jsonb_build_object('id',id,'fullName',full_name)) from public.students where class_id=cid));affected:=array_append(affected,cid);
 elsif p_action='student.update' then
  if st.id is null then raise exception 'FORBIDDEN';end if;
  if p_input ? 'fullName' and p_input->>'fullName'<>st.full_name then
   if exists(select 1 from public.students where class_id=st.class_id and id<>sid and name_key=public.roster_name_key(p_input->>'fullName')) then raise exception 'NAME_CONFLICT';end if;
   update public.students set full_name=p_input->>'fullName',source_name=p_input->>'fullName',name_key=public.roster_name_key(p_input->>'fullName') where id=sid;
  end if;
  if p_input ? 'note' then update public.students set note=p_input->>'note' where id=sid;end if;
  if p_input ? 'birthDate' then
   raw_bd:=nullif(btrim(coalesce(p_input->>'birthDate','')),'');
   if raw_bd is null then
    update public.students set birth_date=null where id=sid;
   else
    if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT';end if;
    begin bd:=raw_bd::date;exception when others then raise exception 'INVALID_INPUT';end;
    if to_char(bd,'YYYY-MM-DD')<>raw_bd then raise exception 'INVALID_INPUT';end if;
    update public.students set birth_date=bd where id=sid;
   end if;
  end if;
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

-- Update teacher_import_workbook to preserve bank:mutation lock + bank_test_can_edit check and store optional birthDate.
create or replace function public.teacher_import_workbook(p_token_hash text,p_request_id text,p_fingerprint text,p_classes jsonb,p_topics jsonb,p_students jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;school uuid;item jsonb;cls public.classes;st public.students;old_receipt public.teacher_import_receipts;
 students_result jsonb:='[]';result jsonb;was_created boolean;topic_id text;bd date;raw_bd text;begin
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;school:=(a->>'schoolId')::uuid;
 if p_request_id is null or p_request_id !~ '^[a-f0-9-]{36}$' or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
 or jsonb_typeof(p_classes) is distinct from 'array' or jsonb_typeof(p_topics) is distinct from 'array' or jsonb_typeof(p_students) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 if jsonb_array_length(p_classes)>2000 or jsonb_array_length(p_topics)>2000 or jsonb_array_length(p_students)>5 then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('excel-school:'||school::text,0));
 select * into old_receipt from public.teacher_import_receipts where teacher_id=uid and request_id=p_request_id;
 if found then
  if old_receipt.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;
  return old_receipt.result;
 end if;
 for item in select value from jsonb_array_elements(p_classes) loop
  select * into cls from public.classes where school_id=school and name=item->>'name' for update;
  if found then
   if cls.teacher_id<>uid or cls.khoi<>(item->>'grade')::int then raise exception 'CONFLICT';end if;
   update public.classes set note=item->>'note' where id=cls.id;
  else
   insert into public.classes(school_id,teacher_id,khoi,name,note) values(school,uid,(item->>'grade')::int,item->>'name',item->>'note');
  end if;
 end loop;
 for item in select value from jsonb_array_elements(p_topics) loop
  topic_id:='xlsx:'||uid::text||':'||(item->>'externalId');
  insert into public.topics(id,khoi,chude,test,kind,owner_id,legacy_form_id,external_id)
  values(topic_id,(item->>'grade')::int,item->>'subject',item->>'title','teacher',uid,item->>'formId',item->>'externalId')
  on conflict(id) do update set khoi=excluded.khoi,chude=excluded.chude,test=excluded.test,legacy_form_id=excluded.legacy_form_id,
   ready=case when public.topics.legacy_form_id is distinct from excluded.legacy_form_id or public.topics.khoi<>excluded.khoi then false else public.topics.ready end
  where public.topics.owner_id=uid;
  if not found then raise exception 'CONFLICT';end if;
  if not public.bank_test_can_edit(uid,topic_id) then raise exception 'FORBIDDEN';end if;
 end loop;
 for item in select value from jsonb_array_elements(p_students) loop
  select * into cls from public.classes where school_id=school and name=item->>'className' for update;
  if not found or cls.teacher_id<>uid then raise exception 'FORBIDDEN';end if;
  bd:=null;
  if item ? 'birthDate' then
   raw_bd:=nullif(btrim(coalesce(item->>'birthDate','')),'');
   if raw_bd is not null then
    if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT';end if;
    begin bd:=raw_bd::date;exception when others then raise exception 'INVALID_INPUT';end;
    if to_char(bd,'YYYY-MM-DD')<>raw_bd then raise exception 'INVALID_INPUT';end if;
   end if;
  end if;
  select * into st from public.students where class_id=cls.id and external_id=item->>'externalId' for update;
  was_created:=not found;
  if not was_created then
   if st.source_name is distinct from item->>'sourceName' or st.full_name is distinct from item->>'fullName' then raise exception 'CONFLICT';end if;
   update public.students set note=item->>'note', birth_date=coalesce(bd,birth_date) where id=st.id;
  else
   if item->>'pinHash' is null or item->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
   if exists(select 1 from public.students where class_id=cls.id and name_key=item->>'nameKey') then raise exception 'CONFLICT';end if;
   insert into public.students(class_id,external_id,source_name,full_name,name_key,note,pin_hash,birth_date)
   values(cls.id,item->>'externalId',item->>'sourceName',item->>'fullName',item->>'nameKey',item->>'note',item->>'pinHash',bd) returning * into st;
  end if;
  students_result:=students_result||jsonb_build_array(jsonb_build_object('id',st.id,'className',cls.name,'externalId',st.external_id,'fullName',st.full_name,'created',was_created));
  if was_created then
   insert into public.resource_revisions(school_id,resource_key) values(school,'roster:'||cls.id)
   on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
  end if;
 end loop;
 result:=jsonb_build_object('students',students_result);
 insert into public.teacher_import_receipts(teacher_id,request_id,fingerprint,result) values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;

-- School / Center management RPCs.
create function public.teacher_schools_list(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;sid uuid;is_admin boolean;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;
 select school_id,(role='admin') into sid,is_admin from public.users where id=uid;
 return jsonb_build_object(
  'canManage',coalesce(is_admin,false),
  'currentSchoolId',sid,
  'schools',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',s.id,
    'name',s.name,
    'code',s.code,
    'address',s.address,
    'phone',s.phone,
    'note',s.note,
    'aiEnabled',s.ai_enabled,
    'examEnabled',s.exam_enabled,
    'teachers',(select count(*) from public.users u where u.school_id=s.id),
    'classes',(select count(*) from public.classes c where c.school_id=s.id),
    'students',(select count(*) from public.students st join public.classes c on c.id=st.class_id where c.school_id=s.id),
    'createdAt',s.created_at
   ) order by lower(s.name),s.id)
   from public.schools s
   where is_admin or s.id=sid
  ),'[]'::jsonb)
 );
end$$;

create function public.teacher_school_create(p_token_hash text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;u_role text;v_name text;v_code text;v_address text;v_phone text;v_note text;new_id uuid;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;select role into u_role from public.users where id=uid;
 if u_role<>'admin' then raise exception 'FORBIDDEN';end if;
 if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 v_name:=btrim(coalesce(p_input->>'name',''));
 v_code:=nullif(btrim(coalesce(p_input->>'code','')),'');
 v_address:=btrim(coalesce(p_input->>'address',''));
 v_phone:=btrim(coalesce(p_input->>'phone',''));
 v_note:=btrim(coalesce(p_input->>'note',''));
 if char_length(v_name) not between 1 and 160 or char_length(coalesce(v_code,''))>40 or char_length(v_address)>300 or char_length(v_phone)>30 or char_length(v_note)>1000 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.schools where lower(btrim(name))=lower(v_name)) then raise exception 'SCHOOL_NAME_EXISTS';end if;
 if v_code is not null and exists(select 1 from public.schools where code is not null and lower(btrim(code))=lower(v_code)) then raise exception 'SCHOOL_NAME_EXISTS';end if;
 insert into public.schools(name,code,address,phone,note) values(v_name,v_code,v_address,v_phone,v_note) returning id into new_id;
 return jsonb_build_object('id',new_id);
end$$;

create function public.teacher_school_update(p_token_hash text,p_school_id uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;u_role text;v_name text;v_code text;v_address text;v_phone text;v_note text;s public.schools;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;select role into u_role from public.users where id=uid;
 if u_role<>'admin' then raise exception 'FORBIDDEN';end if;
 if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 select * into s from public.schools where id=p_school_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 v_name:=btrim(coalesce(case when p_input ? 'name' then p_input->>'name' else s.name end,''));
 v_code:=case when p_input ? 'code' then nullif(btrim(coalesce(p_input->>'code','')),'') else s.code end;
 v_address:=btrim(coalesce(case when p_input ? 'address' then p_input->>'address' else s.address end,''));
 v_phone:=btrim(coalesce(case when p_input ? 'phone' then p_input->>'phone' else s.phone end,''));
 v_note:=btrim(coalesce(case when p_input ? 'note' then p_input->>'note' else s.note end,''));
 if char_length(v_name) not between 1 and 160 or char_length(coalesce(v_code,''))>40 or char_length(v_address)>300 or char_length(v_phone)>30 or char_length(v_note)>1000 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.schools where id<>p_school_id and lower(btrim(name))=lower(v_name)) then raise exception 'SCHOOL_NAME_EXISTS';end if;
 if v_code is not null and exists(select 1 from public.schools where id<>p_school_id and code is not null and lower(btrim(code))=lower(v_code)) then raise exception 'SCHOOL_NAME_EXISTS';end if;
 update public.schools set name=v_name,code=v_code,address=v_address,phone=v_phone,note=v_note where id=p_school_id;
 return jsonb_build_object('id',p_school_id);
end$$;

create function public.teacher_school_delete(p_token_hash text,p_school_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;u_role text;my_school uuid;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;select role,school_id into u_role,my_school from public.users where id=uid;
 if u_role<>'admin' then raise exception 'FORBIDDEN';end if;
 perform 1 from public.schools where id=p_school_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if p_school_id=my_school
  or exists(select 1 from public.users where school_id=p_school_id)
  or exists(select 1 from public.classes where school_id=p_school_id)
  or exists(select 1 from public.bank_programs where scope_school_id=p_school_id)
  or exists(select 1 from public.bank_subjects where scope_school_id=p_school_id)
  or exists(select 1 from public.topics where bank_scope_school_id=p_school_id)
 then raise exception 'SCHOOL_IN_USE';end if;
 delete from public.schools where id=p_school_id;
 return jsonb_build_object('deleted',true);
end$$;

revoke all on function
  public.teacher_schools_list(text),
  public.teacher_school_create(text,jsonb),
  public.teacher_school_update(text,uuid,jsonb),
  public.teacher_school_delete(text,uuid)
from public,anon,authenticated;

grant execute on function
  public.teacher_schools_list(text),
  public.teacher_school_create(text,jsonb),
  public.teacher_school_update(text,uuid,jsonb),
  public.teacher_school_delete(text,uuid)
to service_role;

commit;
