create function public.teacher_regular_actor(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;
begin
 a:=public.auth_session(p_token_hash);
 if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or coalesce((a->>'mustChangePassword')::boolean,true) then raise exception 'FORBIDDEN';end if;
 return a;
end$$;

create function public.teacher_enrollment_normalize(p_student_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare p record;keeper uuid;period_from date;period_off date;
begin
 for p in select id,from_date,off_date from public.enrollment_periods
  where student_id=p_student_id order by from_date nulls first,off_date nulls last,id for update
 loop
  if keeper is null then
   keeper:=p.id;period_from:=p.from_date;period_off:=p.off_date;
  elsif period_off is null or p.from_date is null or p.from_date<=period_off then
   if period_from is null or p.from_date is null then period_from:=null;end if;
   if period_off is null or p.off_date is null then period_off:=null;
   else period_off:=greatest(period_off,p.off_date);end if;
   update public.enrollment_periods set from_date=period_from,off_date=period_off where id=keeper;
   delete from public.enrollment_periods where id=p.id;
  else
   keeper:=p.id;period_from:=p.from_date;period_off:=p.off_date;
  end if;
 end loop;
end$$;

create table public.attendance_write_receipts(
 class_id uuid not null references public.classes on delete cascade,
 request_id uuid not null,
 fingerprint text not null check(fingerprint~'^[a-f0-9]{64}$'),
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(class_id,request_id)
);
alter table public.attendance_write_receipts enable row level security;
revoke all on public.attendance_write_receipts from public,anon,authenticated;
grant all on public.attendance_write_receipts to service_role;

create function public.teacher_attendance_get(p_token_hash text,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;result jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 select jsonb_build_object(
  'locked',c.locked,
  'students',coalesce((select jsonb_agg(jsonb_build_object(
   'id',s.id,'fullName',s.full_name,'periods',coalesce((
    select jsonb_agg(jsonb_build_object('from',e.from_date,'off',e.off_date) order by e.from_date nulls first,e.off_date nulls last)
    from public.enrollment_periods e where e.student_id=s.id),'[]'::jsonb)
  )order by s.full_name,s.id) from public.students s where s.class_id=c.id),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(jsonb_build_object(
   'id',x.id,'day',x.day,'n',x.n,'slot',x.slot,'periods',x.periods,'makeUpFor',x.make_up_for,
   'absent',coalesce((select jsonb_agg(m.student_id order by m.student_id) from public.attendance_marks m where m.session_id=x.id and m.status='absent'),'[]'::jsonb),
   'unknown',coalesce((select jsonb_agg(m.student_id order by m.student_id) from public.attendance_marks m where m.session_id=x.id and m.status='unknown'),'[]'::jsonb),
   'source',x.source,'savedAt',floor(extract(epoch from x.saved_at)*1000)::bigint
  )order by x.day,x.n) from public.attendance_sessions x where x.class_id=c.id),'[]'::jsonb)
 ) into result from public.classes c where c.id=p_class_id;
 if result is null then raise exception 'NOT_FOUND';end if;
 return result;
end$$;

create function public.teacher_attendance_write_receipt_get(p_token_hash text,p_class_id uuid,p_request_id uuid,p_fingerprint text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;r public.attendance_write_receipts;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 select * into r from public.attendance_write_receipts where class_id=p_class_id and request_id=p_request_id;
 if not found then return null;end if;
 if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;
 return r.result;
end$$;

create function public.teacher_attendance_write(
 p_token_hash text,p_class_id uuid,p_day date,p_n integer,p_slot text,p_periods integer,
 p_make_up_for date,p_absent uuid[],p_off uuid[],p_supplement jsonb,p_request_id uuid,p_fingerprint text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a jsonb;v_class public.classes;v_session_id uuid;v_n integer;v_source text;
 v_slots text[]:=array['S1','S2','S3','S4','S5','C1','C2','C3'];
 v_start integer;v_other record;v_other_start integer;v_student uuid;v_old_start date;v_from date;
 v_absent uuid[]:=coalesce(p_absent,'{}'::uuid[]);v_off uuid[]:=coalesce(p_off,'{}'::uuid[]);
 item jsonb;v_sessions jsonb;v_receipt public.attendance_write_receipts;v_result jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 select * into v_class from public.classes where id=p_class_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 select * into v_receipt from public.attendance_write_receipts where class_id=p_class_id and request_id=p_request_id for update;
 if found then
  if v_receipt.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;
  return v_receipt.result;
 end if;
 if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
  or p_day is null or p_n is null or p_n<0 or p_slot is null or p_slot not in('','S1','S2','S3','S4','S5','C1','C2','C3')
  or p_periods is null or p_periods not in(1,2) or (p_make_up_for is not null and p_make_up_for>=p_day)
  or jsonb_typeof(p_supplement) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 if p_make_up_for is not null and cardinality(v_off)>0 then raise exception 'INVALID_INPUT';end if;
 if cardinality(v_absent)<>(select count(distinct x) from unnest(v_absent) x)
  or cardinality(v_off)<>(select count(distinct x) from unnest(v_off) x) then raise exception 'INVALID_INPUT';end if;
 if p_slot<>'' then
  v_start:=array_position(v_slots,p_slot);
  if p_periods=2 and (v_start is null or v_start>=cardinality(v_slots) or
   left(v_slots[v_start],1)<>left(v_slots[v_start+1],1)) then raise exception 'INVALID_INPUT';end if;
   for v_other in select slot,periods from public.attendance_sessions
    where class_id=p_class_id and day=p_day and (p_n=0 or n<>p_n)
   loop
    if v_other.slot='' then continue;end if;
    v_other_start:=array_position(v_slots,v_other.slot);
    if v_start<=v_other_start+v_other.periods-1 and v_other_start<=v_start+p_periods-1 then
     raise exception 'SESSION_OVERLAP';end if;
   end loop;
 end if;
 if p_n=0 then
  select coalesce(max(n),0)+1 into v_n from public.attendance_sessions where class_id=p_class_id and day=p_day;
  insert into public.attendance_sessions(class_id,day,n,slot,periods,make_up_for,source,saved_at)
   values(p_class_id,p_day,v_n,p_slot,p_periods,p_make_up_for,'web',clock_timestamp()) returning id into v_session_id;
 else
  v_n:=p_n;
  select id,source into v_session_id,v_source from public.attendance_sessions
   where class_id=p_class_id and day=p_day and n=p_n for update;
  if not found then raise exception 'NOT_FOUND';end if;
  update public.attendance_sessions set slot=p_slot,periods=p_periods,make_up_for=p_make_up_for,source='web',saved_at=clock_timestamp()
   where id=v_session_id;
 end if;

 for item in select value from jsonb_array_elements(p_supplement) loop
  if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'studentId','') !~* '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$'
   or coalesce(item->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'INVALID_INPUT';end if;
  v_student:=(item->>'studentId')::uuid;
  begin v_from:=(item->>'from')::date;
  exception when datetime_field_overflow or invalid_datetime_format then raise exception 'INVALID_INPUT';end;
  if to_char(v_from,'YYYY-MM-DD')<>item->>'from' then raise exception 'INVALID_INPUT';end if;
  if v_from>p_day or not exists(select 1 from public.students where id=v_student and class_id=p_class_id) then raise exception 'INVALID_INPUT';end if;
  select min(from_date) into v_old_start from public.enrollment_periods where student_id=v_student;
  if v_old_start is null or v_from>=v_old_start then raise exception 'CONFLICT';end if;
  update public.enrollment_periods set from_date=v_from where id=(
   select id from public.enrollment_periods where student_id=v_student
   order by from_date nulls first,off_date nulls last,id limit 1 for update
  );
  insert into public.attendance_marks(session_id,student_id,status)
   select x.id,v_student,'absent' from public.attendance_sessions x
   where x.class_id=p_class_id and x.day>=v_from and x.day<v_old_start
   on conflict(session_id,student_id) do update set status='absent';
 end loop;

 if exists(select 1 from unnest(v_absent||v_off) x left join public.students s on s.id=x and s.class_id=p_class_id where s.id is null)
  or exists(select 1 from unnest(v_off) x where not public.roster_student_active(x,p_day)) then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from unnest(v_absent) x where not public.roster_student_active(x,p_day)) then raise exception 'INVALID_INPUT';end if;
 if p_make_up_for is not null and exists(
  select 1 from unnest(v_absent) x join public.enrollment_periods e on e.student_id=x
  where e.from_date is not null and e.from_date>p_make_up_for
 ) then raise exception 'INVALID_INPUT';end if;
 if cardinality(v_off)>0 then
  insert into public.enrollment_periods(student_id,from_date,off_date,source)
   select x,null,p_day,'w' from unnest(v_off) x
   where not exists(select 1 from public.enrollment_periods e where e.student_id=x);
  update public.enrollment_periods set off_date=p_day
   where student_id=any(v_off) and (from_date is null or from_date<=p_day) and (off_date is null or p_day<off_date);
  if exists(select 1 from unnest(v_off) x where not exists(
   select 1 from public.enrollment_periods e where e.student_id=x and e.off_date=p_day
  )) then raise exception 'CONFLICT';end if;
  for v_student in select unnest(v_off) loop perform public.teacher_enrollment_normalize(v_student);end loop;
 end if;
 delete from public.attendance_marks where session_id=v_session_id;
 insert into public.attendance_marks(session_id,student_id,status)
  select v_session_id,x,'absent' from unnest(v_absent) x;
 select public.teacher_attendance_get(p_token_hash,p_class_id)->'sessions' into v_sessions;
 v_result:=jsonb_build_object('n',v_n,'sessions',v_sessions);
 insert into public.attendance_write_receipts(class_id,request_id,fingerprint,result)
  values(p_class_id,p_request_id,p_fingerprint,v_result);
 return v_result;
end$$;

create function public.teacher_attendance_return(p_token_hash text,p_class_id uuid,p_student_id uuid,p_day date)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 perform 1 from public.classes where id=p_class_id for update;
 perform 1 from public.students where id=p_student_id and class_id=p_class_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if p_day is null or public.roster_student_active(p_student_id,p_day) then raise exception 'CONFLICT';end if;
 insert into public.enrollment_periods(student_id,from_date,source) values(p_student_id,p_day,'w');
 perform public.teacher_enrollment_normalize(p_student_id);
end$$;

create function public.teacher_attendance_delete(p_token_hash text,p_class_id uuid,p_session_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 delete from public.attendance_sessions where id=p_session_id and class_id=p_class_id;
 if not found then raise exception 'NOT_FOUND';end if;
end$$;

create function public.teacher_timetable_get(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;
begin
 a:=public.teacher_regular_actor(p_token_hash);uid:=(a->>'id')::uuid;
 return jsonb_build_object('versions',coalesce((select jsonb_agg(jsonb_build_object(
  'name',v.name,'from',v.from_date,'cells',v.cells
 )order by v.from_date) from public.timetable_versions v where v.owner_id=uid),'[]'::jsonb));
end$$;

create function public.teacher_timetable_save(p_token_hash text,p_versions jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;item jsonb;v_date date;v_cells jsonb;v_day text;v_cell jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if jsonb_typeof(p_versions) is distinct from 'array' or jsonb_array_length(p_versions)>50 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) as versions(value) group by value->>'from' having count(*)>1) then raise exception 'CONFLICT';end if;
 for item in select value from jsonb_array_elements(p_versions) loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'name') is distinct from 'string'
   or char_length(btrim(item->>'name')) not between 1 and 120 or jsonb_typeof(item->'from') is distinct from 'string'
   or coalesce(item->>'from','') !~ '^\d{4}-\d{2}-\d{2}$'
   or jsonb_typeof(item->'cells') is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
  begin v_date:=(item->>'from')::date;
  exception when datetime_field_overflow or invalid_datetime_format then raise exception 'INVALID_INPUT';end;
  if to_char(v_date,'YYYY-MM-DD')<>(item->>'from') then raise exception 'INVALID_INPUT';end if;
  v_cells:=item->'cells';
  foreach v_day in array array['1','2','3','4','5'] loop
   if jsonb_typeof(v_cells->v_day) is distinct from 'array' or jsonb_array_length(v_cells->v_day)<>8 then raise exception 'INVALID_INPUT';end if;
   for v_cell in select value from jsonb_array_elements(v_cells->v_day) loop
    if jsonb_typeof(v_cell) is distinct from 'string' then raise exception 'INVALID_INPUT';end if;
   end loop;
  end loop;
 end loop;
 delete from public.timetable_versions where owner_id=uid;
 for item in select value from jsonb_array_elements(p_versions) loop
  insert into public.timetable_versions(owner_id,name,from_date,cells)
   values(uid,btrim(item->>'name'),(item->>'from')::date,item->'cells');
 end loop;
end$$;

create function public.teacher_period_times_get(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;school uuid;result jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);school:=(a->>'schoolId')::uuid;
 select times into result from public.school_period_times where school_id=school;
 return jsonb_build_object('times',coalesce(result,'["","","","","","","",""]'::jsonb));
end$$;

create function public.teacher_period_times_save(p_token_hash text,p_times jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;school uuid;item jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);school:=(a->>'schoolId')::uuid;
 if jsonb_typeof(p_times) is distinct from 'array' or jsonb_array_length(p_times)<>8 then raise exception 'INVALID_INPUT';end if;
 for item in select value from jsonb_array_elements(p_times) loop
  if jsonb_typeof(item) is distinct from 'string' or char_length(item#>>'{}')>32 then raise exception 'INVALID_INPUT';end if;
 end loop;
 insert into public.school_period_times(school_id,times) values(school,p_times)
 on conflict(school_id) do update set times=excluded.times;
end$$;

create function public.teacher_student_roster_allowed(p_student_id uuid,p_class_id uuid,p_day date)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.students s join public.classes c on c.id=s.class_id
  where s.id=p_student_id and s.class_id=p_class_id and public.roster_student_active(s.id,p_day)
   and (not c.locked or exists(
    select 1 from (
     select x.* from public.attendance_sessions x where x.class_id=c.id and x.day=p_day
     order by case when exists(select 1 from public.attendance_sessions blank where blank.class_id=x.class_id and blank.day=x.day and blank.slot='')
       then extract(epoch from x.saved_at) end desc,
      case when not exists(select 1 from public.attendance_sessions blank where blank.class_id=x.class_id and blank.day=x.day and blank.slot='')
       then array_position(array['S1','S2','S3','S4','S5','C1','C2','C3']::text[],x.slot) end desc,
      x.saved_at desc,x.n desc limit 1
    ) selected
    where (selected.make_up_for is null or selected.make_up_for<p_day)
     and not exists(select 1 from public.attendance_marks m where m.session_id=selected.id and m.student_id=s.id and m.status='absent')
     and (selected.make_up_for is null or not exists(
      select 1 from public.enrollment_periods e where e.student_id=s.id and e.from_date is not null and e.from_date>selected.make_up_for
     ))
   ))
 )
$$;

create or replace function public.public_students(p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;class_locked boolean;has_session boolean;selected_id uuid;
begin
 select c.locked into class_locked from public.classes c where c.id=p_class_id;
 if not found then return jsonb_build_object('status','chua','students','[]'::jsonb);end if;
 select x.id into selected_id from public.attendance_sessions x where x.class_id=p_class_id and x.day=today
  order by case when exists(select 1 from public.attendance_sessions blank where blank.class_id=x.class_id and blank.day=x.day and blank.slot='')
    then extract(epoch from x.saved_at) end desc,
   case when not exists(select 1 from public.attendance_sessions blank where blank.class_id=x.class_id and blank.day=x.day and blank.slot='')
    then array_position(array['S1','S2','S3','S4','S5','C1','C2','C3']::text[],x.slot) end desc,
   x.saved_at desc,x.n desc limit 1;
 has_session:=selected_id is not null;
 if class_locked and not has_session then return jsonb_build_object('status','chua','students','[]'::jsonb);end if;
 return jsonb_build_object('status','open','students',coalesce((
  select jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name) order by s.full_name,s.id)
  from public.students s where s.class_id=p_class_id
   and public.teacher_student_roster_allowed(s.id,p_class_id,today)
 ),'[]'::jsonb));
end$$;

create or replace function public.auth_student_lookup(p_student_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'classId',s.class_id,'fullName',s.full_name,'pinHash',s.pin_hash)
 from public.students s where s.id=p_student_id and s.pin_hash is not null
  and public.teacher_student_roster_allowed(s.id,s.class_id,(now() at time zone 'Asia/Ho_Chi_Minh')::date)
$$;

do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in(
   'teacher_regular_actor','teacher_enrollment_normalize','teacher_attendance_get','teacher_attendance_write_receipt_get','teacher_attendance_write',
   'teacher_attendance_return','teacher_attendance_delete','teacher_timetable_get','teacher_timetable_save',
   'teacher_period_times_get','teacher_period_times_save','teacher_student_roster_allowed','public_students','auth_student_lookup'
  )
 loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
