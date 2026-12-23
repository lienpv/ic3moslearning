-- Attendance can be recorded only on or before today's date in Vietnam.
begin;
create or replace function public.teacher_attendance_write(
 p_token_hash text,p_class_id uuid,p_day date,p_n integer,p_slot text,p_periods integer,
 p_make_up_for date,p_absent uuid[],p_off uuid[],p_supplement jsonb,p_request_id uuid,p_fingerprint text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a jsonb;v_class public.classes;v_session_id uuid;v_n integer;v_source text;
 v_slots text[]:=array['S1','S2','S3','S4','S5','C1','C2','C3'];
 v_start integer;v_other record;v_other_start integer;v_student uuid;v_old_start date;v_from date;
 v_absent uuid[]:=coalesce(p_absent,'{}'::uuid[]);v_off uuid[]:=coalesce(p_off,'{}'::uuid[]);
 v_roster_day date:=coalesce(p_make_up_for,p_day);
 item jsonb;v_sessions jsonb;v_receipt public.attendance_write_receipts;v_result jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 if p_day>(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'INVALID_INPUT';end if;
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
 if p_make_up_for is not null and (cardinality(v_off)>0 or jsonb_array_length(p_supplement)>0) then raise exception 'INVALID_INPUT';end if;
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
 if exists(select 1 from unnest(v_absent) x where not public.roster_student_active(x,v_roster_day)) then raise exception 'INVALID_INPUT';end if;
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

commit;
