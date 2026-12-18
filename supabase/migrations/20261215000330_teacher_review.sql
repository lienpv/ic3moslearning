-- Review fixes: no task-number reuse, retry receipts and deletion/report consistency.
create table public.assignment_counters(class_id uuid not null references public.classes on delete cascade,day date not null,last_no integer not null check(last_no>0),primary key(class_id,day));
alter table public.assignment_counters enable row level security;
revoke all on public.assignment_counters from public,anon,authenticated;
grant all on public.assignment_counters to service_role;
create function public.next_assignment_number(p_class_id uuid,p_day date)returns integer language plpgsql security definer set search_path='' as $$declare n integer;begin
 insert into public.assignment_counters(class_id,day,last_no)values(p_class_id,p_day,greatest(coalesce((select max(task_no)from public.assignments where class_id=p_class_id and day=p_day),0),coalesce((select max(task_no)from public.submissions where class_id=p_class_id and day=p_day),0),coalesce((select max(task_no)from public.task_reports where class_id=p_class_id and day=p_day),0))+1)
 on conflict(class_id,day)do update set last_no=greatest(public.assignment_counters.last_no+1,excluded.last_no)returning last_no into n;return n;end$$;
create function public.teacher_lock_class(p_token_hash text,p_class_id uuid)returns jsonb language plpgsql security definer set search_path='' as $$declare a jsonb;begin
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);perform id from public.classes where id=p_class_id for update;
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 perform id from public.users where id=(a->>'id')::uuid for share;perform id from public.app_sessions where token_hash=p_token_hash and user_id=(a->>'id')::uuid and revoked_at is null and expires_at>clock_timestamp()for share;
 if not found then raise exception 'UNAUTHENTICATED';end if;perform public.teacher_can_manage_class(p_token_hash,p_class_id);return public.auth_session(p_token_hash);
end$$;
create function public.teacher_assignment_action(p_token_hash text,p_request_id uuid,p_fingerprint text,p_action text,p_input jsonb)returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;r public.teacher_import_receipts;result jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;if a->>'kind'<>'teacher'or(a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_request_id is null or p_fingerprint!~'^[a-f0-9]{64}$'then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('excel-school:'||(a->>'schoolId'),0));
 perform id from public.users where id=(a->>'id')::uuid for share;perform id from public.app_sessions where token_hash=p_token_hash and user_id=(a->>'id')::uuid and revoked_at is null and expires_at>clock_timestamp()for share;if not found then raise exception 'UNAUTHENTICATED';end if;
 select * into r from public.teacher_import_receipts where teacher_id=(a->>'id')::uuid and request_id='assignment:'||p_request_id::text;if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 if p_action='put'then result:=public.teacher_assignments_put(p_token_hash,(p_input->>'day')::date,p_input->'classIds',(p_input->>'no')::integer,p_input->'items');
 elsif p_action='copy'then result:=public.teacher_assignments_copy(p_token_hash,(p_input->>'toDay')::date,p_input->'classIds',coalesce((p_input->>'confirm')::boolean,false));
 else raise exception 'INVALID_INPUT';end if;
 insert into public.teacher_import_receipts(teacher_id,request_id,fingerprint,result)values((a->>'id')::uuid,'assignment:'||p_request_id::text,p_fingerprint,result);return result;
end$$;
revoke all on function public.next_assignment_number(uuid,date),public.teacher_lock_class(text,uuid),public.assignment_topic_ready(text),public.teacher_assignment_action(text,uuid,text,text,jsonb)from public,anon,authenticated;
grant execute on function public.teacher_assignment_action(text,uuid,text,text,jsonb)to service_role;
create or replace function public.teacher_assignments_put(p_token_hash text,p_day date,p_class_ids jsonb,p_no integer,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;cid uuid;cls public.classes;t public.topics;i jsonb;next_no integer;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_day is null or jsonb_typeof(p_class_ids) is distinct from 'array' or jsonb_array_length(p_class_ids)<1
  or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<1
  or (p_no is not null and p_no<1) then raise exception 'INVALID_INPUT';end if;
 for i in select value from jsonb_array_elements(p_items) loop
  if i->>'topicId' is null or i->>'times' !~ '^[0-9]+$' or i->>'thr' !~ '^[0-9]+$'
   or (i->>'times')::int not between 1 and 20 or (i->>'thr')::int not between 0 and 1000
   or public.assignment_topic_ready(i->>'topicId') is not true then raise exception 'QUIZ_NOT_READY';end if;
 end loop;
 for cid in select distinct (value#>>'{}')::uuid from jsonb_array_elements(p_class_ids) order by 1 loop
  perform public.teacher_lock_class(p_token_hash,cid);
  select * into cls from public.classes where id=cid for update;
  for i in select value from jsonb_array_elements(p_items) loop
   select * into t from public.topics where id=i->>'topicId';
   if t.id is null then raise exception 'NOT_FOUND';end if;
   if (t.kind='teacher' and t.owner_id<>(actor->>'id')::uuid) or t.khoi<>cls.khoi then raise exception 'FORBIDDEN';end if;
  end loop;
  if p_no is null then
   next_no:=public.next_assignment_number(cid,p_day);
  else if not exists(select 1 from public.assignments where class_id=cid and day=p_day and task_no=p_no)then raise exception 'NOT_FOUND';end if;next_no:=p_no;delete from public.task_reports where class_id=cid and day=p_day and task_no=p_no and exists(select 1 from public.assignments where class_id=cid and day=p_day and task_no=p_no and items is distinct from p_items);end if;
  insert into public.assignments(class_id,day,task_no,items) values(cid,p_day,next_no,p_items)
  on conflict(class_id,day,task_no) do update set items=excluded.items;
 end loop;
 return jsonb_build_object('ok',true);
end$$;
create or replace function public.teacher_assignments_copy(p_token_hash text,p_to_day date,p_class_ids jsonb,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;cid uuid;source public.assignments;existing_count integer;
 copied jsonb:='[]';need jsonb:='[]';nothing jsonb:='[]';next_no integer;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_to_day is null or jsonb_typeof(p_class_ids) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 for cid in select distinct (value#>>'{}')::uuid from jsonb_array_elements(p_class_ids) order by 1 loop
  perform public.teacher_lock_class(p_token_hash,cid);
  select count(*) into existing_count from public.assignments where class_id=cid and day=p_to_day;
  if existing_count>0 and coalesce(p_confirm,false) is not true then
   need:=need||jsonb_build_array(cid::text);continue;
  end if;
  select * into source from public.assignments where class_id=cid and day<p_to_day order by day desc,task_no desc limit 1;
  if source.id is not null then
   perform t.id from public.topics t where t.id in(select value->>'topicId'from jsonb_array_elements(source.items))order by t.id for share;
   if exists(select 1 from jsonb_array_elements(source.items)i join public.topics t on t.id=i->>'topicId'where t.khoi<>(select khoi from public.classes where id=cid)or(t.kind='teacher'and t.owner_id<>(actor->>'id')::uuid))then raise exception 'FORBIDDEN';end if;
   next_no:=public.next_assignment_number(cid,p_to_day);
   if exists(select 1 from jsonb_array_elements(source.items) i where public.assignment_topic_ready(i->>'topicId') is not true) then raise exception 'QUIZ_NOT_READY';end if;
   insert into public.assignments(class_id,day,task_no,items) values(cid,p_to_day,next_no,source.items);
   copied:=copied||jsonb_build_array(cid::text);
  else nothing:=nothing||jsonb_build_array(cid::text);end if;
 end loop;
 return jsonb_build_object('copied',copied,'needConfirm',need,'nothing',nothing);
end$$;
create or replace function public.teacher_assignments_delete(p_token_hash text,p_class_id uuid,p_day date,p_no integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.teacher_lock_class(p_token_hash,p_class_id);delete from public.task_reports where class_id=p_class_id and day=p_day and task_no=p_no;
 delete from public.assignments where class_id=p_class_id and day=p_day and task_no=p_no;
 return jsonb_build_object('ok',true);
end$$;

create or replace function public.teacher_result_reports(p_token_hash text,p_day date,p_class_id uuid)returns jsonb language plpgsql stable security definer set search_path='' as $$declare a jsonb;result jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;if a->>'kind'<>'teacher'or(a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 select coalesce(jsonb_agg(jsonb_build_object('className',c.name,'students',students)order by c.name),'[]'::jsonb)into result from public.classes c cross join lateral(
 select jsonb_agg(jsonb_build_object('studentId',r.student_id,'fullName',s.full_name,'machine',r.machine,'tasks',r.tasks,'at',r.at)order by s.full_name)students from(
 select tr.student_id,jsonb_agg(distinct tr.task_no order by tr.task_no)tasks,max(tr.reported_at)at,(array_agg(tr.machine order by tr.reported_at desc,tr.task_no desc))[1]machine from public.task_reports tr where tr.class_id=c.id and tr.day=p_day group by tr.student_id)r join public.students s on s.id=r.student_id and s.class_id=c.id)g
 where c.teacher_id=(a->>'id')::uuid and(p_class_id is null or c.id=p_class_id)and students is not null;
 return jsonb_build_object('classes',result);end$$;
drop function public.teacher_result_delete(text,date,uuid);
create function public.teacher_result_delete(p_token_hash text,p_day date,p_class_id uuid,p_expected_count integer default null)returns jsonb language plpgsql security definer set search_path='' as $$declare n integer;begin
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 perform x.id from public.attempts x where x.class_id=p_class_id and x.day=p_day and exists(select 1 from public.submissions s where s.attempt_id=x.id)order by x.id for update;
 perform public.teacher_lock_class(p_token_hash,p_class_id);
 select count(*)into n from public.submissions where class_id=p_class_id and day=p_day;
 if p_expected_count is null or p_expected_count<>n then raise exception 'CONFLICT';end if;
 update public.attempts x set status='cancelled'where x.class_id=p_class_id and x.day=p_day and exists(select 1 from public.submissions s where s.attempt_id=x.id);
 delete from public.submissions where class_id=p_class_id and day=p_day;delete from public.task_reports where class_id=p_class_id and day=p_day;
 return jsonb_build_object('deleted',n);end$$;
revoke all on function public.teacher_result_delete(text,date,uuid,integer)from public,anon,authenticated;
grant execute on function public.teacher_result_delete(text,date,uuid,integer)to service_role;
create or replace function public.assignment_topic_ready(p_topic_id text)returns boolean language plpgsql stable security definer set search_path='' as $$declare q public.questions;o jsonb;r jsonb;answer jsonb;has_points boolean:=false;count_q integer:=0;begin
 if not exists(select 1 from public.topics where id=p_topic_id and ready)then return false;end if;
 for q in select * from public.questions where topic_id=p_topic_id loop
  count_q:=count_q+1;if btrim(q.body)=''or q.qtype='hot'or q.image is not null or jsonb_typeof(q.options)<>'array'or jsonb_array_length(q.options)=0 then return false;end if;
  for o in select value from jsonb_array_elements(q.options)loop if jsonb_typeof(o->'text')is distinct from'string'or btrim(o->>'text')=''or o->>'image'is not null then return false;end if;end loop;
  if q.qtype='grid'then
   if jsonb_typeof(q.rows)is distinct from'array'or jsonb_array_length(q.rows)=0 then return false;end if;
   for r in select value from jsonb_array_elements(q.rows)loop
    if jsonb_typeof(r->'text')is distinct from'string'or btrim(r->>'text')=''or jsonb_typeof(r->'correct')is distinct from'string'or jsonb_typeof(r->'points')is distinct from'number'then return false;end if;
    if(r->>'points')::numeric<0 or(select count(*)from jsonb_array_elements(q.options)opt(option) where opt.option->>'text'=r->>'correct')<>1 then return false;end if;if(r->>'points')::numeric>0 then has_points:=true;end if;
   end loop;
  else
   if jsonb_typeof(q.answer)is distinct from'array'or jsonb_array_length(q.answer)=0 or(q.qtype='mc'and jsonb_array_length(q.answer)<>1)then return false;end if;
   if(select count(distinct value)from jsonb_array_elements(q.answer))<>jsonb_array_length(q.answer)then return false;end if;
   for answer in select value from jsonb_array_elements(q.answer)loop if jsonb_typeof(answer)<>'number'or answer::text!~'^[0-9]+$'then return false;end if;if(answer::text)::numeric>=jsonb_array_length(q.options)then return false;end if;end loop;
   if q.points>0 then has_points:=true;end if;
  end if;
 end loop;return count_q>0 and has_points;
end$$;
create or replace function public.teacher_assignments_get(p_token_hash text,p_day date,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;assn public.assignments;items jsonb;tasks jsonb:='[]';begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(actor->>'id')::uuid;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 for assn in
  select a.* from public.assignments a join public.classes c on c.id=a.class_id
  where a.day=p_day and c.teacher_id=uid and (p_class_id is null or a.class_id=p_class_id) order by a.task_no
 loop
  select coalesce(jsonb_agg(jsonb_build_object(
   'topicId',e.i->>'topicId','times',(e.i->>'times')::int,'thr',(e.i->>'thr')::int,
   'chude',t.chude,'test',t.test) order by e.ordinality),'[]'::jsonb)
  into items
  from jsonb_array_elements(assn.items) with ordinality e(i,ordinality)
  join public.topics t on t.id=e.i->>'topicId';
  tasks:=tasks||jsonb_build_array(jsonb_build_object('no',assn.task_no,'classId',assn.class_id,'className',(select name from public.classes where id=assn.class_id),'items',items));
 end loop;
 return jsonb_build_object('tasks',tasks);
end$$;
