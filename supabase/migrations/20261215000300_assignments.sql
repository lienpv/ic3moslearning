create table public.assignments (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.classes on delete cascade,
 day date not null,
 task_no integer not null check(task_no>0),
 items jsonb not null,
 unique(class_id,day,task_no)
);
create table public.task_reports (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.classes on delete cascade,
 day date not null,
 task_no integer not null,
 student_id uuid not null references public.students,
 machine text not null default '',
 reported_at timestamptz not null default now(),
 unique(class_id,day,task_no,student_id)
);
alter table public.assignments enable row level security;
alter table public.task_reports enable row level security;
revoke all on public.assignments from public,anon,authenticated;
revoke all on public.task_reports from public,anon,authenticated;
grant all on public.assignments to service_role;
grant all on public.task_reports to service_role;

create or replace function public.assignment_topic_ready(p_topic_id text)
returns boolean language sql stable security definer set search_path='' as $$
select exists(
 select 1 from public.topics t where t.id=p_topic_id and t.ready
 and exists(select 1 from public.questions q where q.topic_id=t.id)
 and not exists(select 1 from public.questions q where q.topic_id=t.id and
  (btrim(coalesce(q.body,''))='' or q.qtype='hot' or q.image is not null
   or exists(select 1 from jsonb_array_elements(coalesce(q.options,'[]'::jsonb)) o where o->>'image' is not null)
   or (q.qtype='mc' and (jsonb_typeof(coalesce(q.answer,'[]'::jsonb)) is distinct from 'array' or jsonb_array_length(q.answer)<>1))
   or (q.qtype='cb' and (jsonb_typeof(coalesce(q.answer,'[]'::jsonb)) is distinct from 'array' or jsonb_array_length(q.answer)<1))
   or (q.qtype='grid' and (jsonb_typeof(coalesce(q.rows,'[]'::jsonb)) is distinct from 'array' or jsonb_array_length(q.rows)<1))))
)
$$;

create function public.teacher_assignments_get(p_token_hash text,p_day date,p_class_id uuid)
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
  tasks:=tasks||jsonb_build_array(jsonb_build_object('no',assn.task_no,'items',items));
 end loop;
 return jsonb_build_object('tasks',tasks);
end$$;

create function public.teacher_assignments_put(p_token_hash text,p_day date,p_class_ids jsonb,p_no integer,p_items jsonb)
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
 for cid in select (value#>>'{}')::uuid from jsonb_array_elements(p_class_ids) loop
  perform public.teacher_can_manage_class(p_token_hash,cid);
  select * into cls from public.classes where id=cid for update;
  for i in select value from jsonb_array_elements(p_items) loop
   select * into t from public.topics where id=i->>'topicId';
   if t.id is null then raise exception 'NOT_FOUND';end if;
   if t.khoi<>cls.khoi then raise exception 'FORBIDDEN';end if;
  end loop;
  if p_no is null then
   select coalesce(max(task_no),0)+1 into next_no from public.assignments where class_id=cid and day=p_day;
  else next_no:=p_no;end if;
  insert into public.assignments(class_id,day,task_no,items) values(cid,p_day,next_no,p_items)
  on conflict(class_id,day,task_no) do update set items=excluded.items;
 end loop;
 return jsonb_build_object('ok',true);
end$$;

create function public.teacher_assignments_delete(p_token_hash text,p_class_id uuid,p_day date,p_no integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 delete from public.assignments where class_id=p_class_id and day=p_day and task_no=p_no;
 return jsonb_build_object('ok',true);
end$$;

create function public.teacher_assignments_copy(p_token_hash text,p_to_day date,p_class_ids jsonb,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;cid uuid;source public.assignments;existing_count integer;
 copied jsonb:='[]';need jsonb:='[]';nothing jsonb:='[]';next_no integer;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_to_day is null or jsonb_typeof(p_class_ids) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 for cid in select (value#>>'{}')::uuid from jsonb_array_elements(p_class_ids) loop
  perform public.teacher_can_manage_class(p_token_hash,cid);
  select count(*) into existing_count from public.assignments where class_id=cid and day=p_to_day;
  if existing_count>0 and coalesce(p_confirm,false) is not true then
   need:=need||jsonb_build_array(cid::text);continue;
  end if;
  select * into source from public.assignments where class_id=cid and day<p_to_day order by day desc,task_no desc limit 1;
  if source.id is not null then
   select coalesce(max(task_no),0)+1 into next_no from public.assignments where class_id=cid and day=p_to_day;
   if exists(select 1 from jsonb_array_elements(source.items) i where public.assignment_topic_ready(i->>'topicId') is not true) then raise exception 'QUIZ_NOT_READY';end if;
   insert into public.assignments(class_id,day,task_no,items) values(cid,p_to_day,next_no,source.items);
   copied:=copied||jsonb_build_array(cid::text);
  else nothing:=nothing||jsonb_build_array(cid::text);end if;
 end loop;
 return jsonb_build_object('copied',copied,'needConfirm',need,'nothing',nothing);
end$$;

revoke all on function public.teacher_assignments_get(text,date,uuid),
 public.teacher_assignments_put(text,date,jsonb,integer,jsonb),
 public.teacher_assignments_delete(text,uuid,date,integer),
 public.teacher_assignments_copy(text,date,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.teacher_assignments_get(text,date,uuid),
 public.teacher_assignments_put(text,date,jsonb,integer,jsonb),
 public.teacher_assignments_delete(text,uuid,date,integer),
 public.teacher_assignments_copy(text,date,jsonb,boolean) to service_role;
