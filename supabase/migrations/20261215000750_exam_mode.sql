begin;

alter table public.submissions
 add column status text not null default 'done' check(status in('done','cancelled')),
 add column exam_cancelled_at timestamptz;

create table public.exam_settings(
 school_id uuid primary key references public.schools on delete cascade,
 on boolean not null default false,
 max_violations integer not null default 3 check(max_violations between 1 and 20),
 lock_minutes integer not null default 5 check(lock_minutes between 1 and 120),
 action text not null default 'redo' check(action in('redo','lock','close')),
 fullscreen boolean not null default false,
 ai_enabled_before_exam boolean,
 updated_at timestamptz not null default clock_timestamp()
);

create table public.exam_state(
 student_id uuid not null references public.students on delete cascade,
 topic_id text not null references public.topics on delete cascade,
 day date not null,
 count integer not null default 0 check(count>=0),
 state text not null default 'run' check(state in('run','dead')),
 lock_until timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(student_id,topic_id,day)
);

create table public.exam_log(
 id bigserial primary key,
 attempt_id uuid references public.attempts on delete set null,
 event_id uuid,
 student_id uuid not null references public.students on delete cascade,
 topic_id text not null references public.topics on delete cascade,
 day date not null,
 kind text not null check(kind in('chuot_phai','roi_trang','toan_man_hinh','phim_tat')),
 at timestamptz not null default clock_timestamp(),
 unique(event_id)
);
create index exam_log_student_day_idx on public.exam_log(day,student_id);
create index exam_log_attempt_at_idx on public.exam_log(attempt_id,at desc);

insert into public.exam_settings(school_id,on,max_violations,lock_minutes,action,fullscreen,updated_at)
select s.id,s.exam_enabled or exists(select 1 from public.classes c where c.school_id=s.id and c.exam_enabled),3,5,'redo',false,clock_timestamp()
from public.schools s
on conflict(school_id) do update set on=excluded.on;

create function public.exam_effective(p_class_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.classes c join public.schools s on s.id=c.school_id
  where c.id=p_class_id and (s.exam_enabled or c.exam_enabled))
$$;

create function public.exam_teacher_settings(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);sid uuid;es public.exam_settings;s public.schools;
begin
 sid:=(actor->>'schoolId')::uuid;
 select * into s from public.schools where id=sid;
 select * into es from public.exam_settings where school_id=sid;
 if es.school_id is null then
  insert into public.exam_settings(school_id,on) values(sid,s.exam_enabled)
  on conflict(school_id) do update set on=excluded.on
  returning * into es;
 end if;
 return jsonb_build_object('on',s.exam_enabled or exists(select 1 from public.classes c where c.school_id=sid and c.exam_enabled),
  'maxViolations',es.max_violations,'lockMinutes',es.lock_minutes,'action',es.action,
  'fullscreen',es.fullscreen,'aiEnabledBeforeExam',es.ai_enabled_before_exam,'updatedAt',es.updated_at);
end$$;

create function public.exam_teacher_settings_put(p_token_hash text,p_on boolean,p_max integer,p_lock integer,p_action text,p_fullscreen boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);sid uuid;es public.exam_settings;s public.schools;
begin
 sid:=(actor->>'schoolId')::uuid;
 if p_on is null or p_max is null or p_lock is null or p_action is null or p_action not in('redo','lock','close') or p_fullscreen is null then
  raise exception 'INVALID_INPUT';
 end if;
 p_max:=greatest(1,least(20,p_max));
 p_lock:=greatest(1,least(120,p_lock));
 select * into s from public.schools where id=sid for update;
 select * into es from public.exam_settings where school_id=sid for update;
 if es.school_id is null then
  insert into public.exam_settings(school_id,on) values(sid,s.exam_enabled) returning * into es;
 end if;
 if p_on and not es.on and es.ai_enabled_before_exam is null then
  update public.exam_settings set ai_enabled_before_exam=s.ai_enabled where school_id=sid returning * into es;
  update public.schools set ai_enabled=false where id=sid;
 elsif not p_on then
  if es.ai_enabled_before_exam is not null then
   update public.schools set ai_enabled=es.ai_enabled_before_exam where id=sid;
  end if;
  update public.exam_settings set ai_enabled_before_exam=null where school_id=sid;
 end if;
 update public.schools set exam_enabled=p_on where id=sid;
 update public.exam_settings set on=(p_on or exists(select 1 from public.classes c where c.school_id=sid and c.exam_enabled)),
  max_violations=p_max,lock_minutes=p_lock,action=p_action,fullscreen=p_fullscreen,updated_at=clock_timestamp()
  where school_id=sid;
 return public.exam_teacher_settings(p_token_hash);
end$$;

create function public.exam_student_state(p_token_hash text,p_topic_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);cid uuid;sid uuid;today date;es public.exam_settings;x public.exam_state;
begin
 cid:=(actor->>'classId')::uuid;
 select c.school_id into sid from public.classes c where c.id=cid;
 today:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 if not public.exam_effective(cid) then
  return jsonb_build_object('off',true,'now',clock_timestamp());
 end if;
 select * into es from public.exam_settings where school_id=sid;
 select * into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 if es.school_id is null then es.max_violations:=3;es.lock_minutes:=5;es.action:='redo';end if;
 return jsonb_build_object('count',coalesce(x.count,0),'max',es.max_violations,'state',coalesce(x.state,'run'),
  'lockUntil',x.lock_until,'action',es.action,'now',clock_timestamp());
end$$;

create function public.exam_student_violation(p_token_hash text,p_event_id uuid,p_attempt_id uuid,p_topic_id text,p_kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);a public.attempts;x public.exam_state;es public.exam_settings;
 sid uuid;cid uuid;today date;countnow integer;lockuntil timestamptz;lastlog timestamptz;eventlog public.exam_log;
begin
 cid:=(actor->>'classId')::uuid;
 select c.school_id into sid from public.classes c where c.id=cid;
 today:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 if p_kind not in('chuot_phai','roi_trang','toan_man_hinh','phim_tat') then raise exception 'INVALID_INPUT';end if;
 if not public.exam_effective(cid) then return jsonb_build_object('off',true,'now',clock_timestamp());end if;
 select * into es from public.exam_settings where school_id=sid;
 if es.school_id is null then es.max_violations:=3;es.lock_minutes:=5;es.action:='redo';es.fullscreen:=false;end if;
 select * into a from public.attempts where id=p_attempt_id for update;
 if a.id is null then raise exception 'NOT_FOUND';end if;
 if a.student_id<>(actor->>'id')::uuid or a.class_id<>cid or a.topic_id<>p_topic_id or a.day<>today then raise exception 'FORBIDDEN';end if;
 if a.status='cancelled' then raise exception 'EXAM_ATTEMPT_CANCELLED';end if;
 if a.status='expired' or a.expires_at<=clock_timestamp() then raise exception 'EXAM_ATTEMPT_EXPIRED';end if;
 if a.status='done' then raise exception 'EXAM_ATTEMPT_FINISHED';end if;
 select * into eventlog from public.exam_log where event_id=p_event_id;
 if eventlog.id is not null then
  if eventlog.attempt_id is distinct from p_attempt_id or eventlog.student_id<>(actor->>'id')::uuid then raise exception 'CONFLICT';end if;
  return public.exam_student_state(p_token_hash,p_topic_id);
 end if;
 select * into x from public.exam_state where student_id=a.student_id and topic_id=a.topic_id and day=a.day for update;
 if x.student_id is null then
  insert into public.exam_state(student_id,topic_id,day,count,state) values(a.student_id,a.topic_id,a.day,0,'run') returning * into x;
 end if;
 select at into lastlog from public.exam_log where attempt_id=a.id order by at desc limit 1;
 if lastlog is not null and clock_timestamp()-lastlog<interval '1500 milliseconds' then
  insert into public.exam_log(attempt_id,event_id,student_id,topic_id,day,kind) values(a.id,p_event_id,a.student_id,a.topic_id,a.day,p_kind);
  return public.exam_student_state(p_token_hash,p_topic_id);
 end if;
 countnow:=x.count+1;
 lockuntil:=null;
 if countnow>=es.max_violations then
  countnow:=es.max_violations;
  if es.action='lock' then lockuntil:=clock_timestamp()+make_interval(mins=>es.lock_minutes);end if;
  insert into public.submissions(student_id,class_id,topic_id,submitted_at,day,score,passed,task_no,machine,attempt_id,version_id,answers,detail,threshold,status,exam_cancelled_at)
  values(a.student_id,a.class_id,a.topic_id,clock_timestamp(),a.day,null,null,a.task_no,'0',a.id,a.version_id,coalesce((select answers from public.drafts where attempt_id=a.id),'{}'),'[]'::jsonb,a.threshold,'cancelled',clock_timestamp())
  on conflict(attempt_id) do update set status='cancelled',score=null,passed=null,exam_cancelled_at=coalesce(public.submissions.exam_cancelled_at,clock_timestamp());
  update public.attempts set status='cancelled' where id=a.id;
  delete from public.drafts where attempt_id=a.id;
 end if;
 update public.exam_state set count=countnow,state=case when countnow>=es.max_violations then 'dead' else 'run' end,
  lock_until=lockuntil,updated_at=clock_timestamp()
  where student_id=a.student_id and topic_id=a.topic_id and day=a.day;
 insert into public.exam_log(attempt_id,event_id,student_id,topic_id,day,kind) values(a.id,p_event_id,a.student_id,a.topic_id,a.day,p_kind);
 return public.exam_student_state(p_token_hash,p_topic_id);
end$$;

create function public.exam_student_redo(p_token_hash text,p_topic_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);cid uuid;sid uuid;today date;es public.exam_settings;x public.exam_state;a public.attempts;
begin
 cid:=(actor->>'classId')::uuid;select c.school_id into sid from public.classes c where c.id=cid;
 today:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 if not public.exam_effective(cid) then
  select * into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
  if x.student_id is not null then update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp() where student_id=x.student_id and topic_id=x.topic_id and day=x.day;end if;
  return jsonb_build_object('ok',true);
 end if;
 select * into es from public.exam_settings where school_id=sid;
 select * into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 if es.school_id is null then es.action:='redo';end if;
 if x.state='dead' and es.action='lock' and (x.lock_until is null or clock_timestamp()<x.lock_until) then raise exception 'EXAM_LOCKED';end if;
 if x.state='dead' and es.action='close' then raise exception 'EXAM_CLOSED';end if;
 update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp() where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 select * into a from public.attempts where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and status='active' and day=today;
 if a.id is not null then delete from public.drafts where attempt_id=a.id;end if;
 return jsonb_build_object('ok',true);
end$$;

create function public.exam_teacher_violations(p_token_hash text,p_day date,p_class_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);
begin
 if p_day is null then raise exception 'INVALID_INPUT';end if;
 if p_class_id is not null then
  if not exists(select 1 from public.classes c where c.id=p_class_id and c.school_id=(actor->>'schoolId')::uuid and c.teacher_id=(actor->>'id')::uuid) then raise exception 'FORBIDDEN';end if;
 end if;
 return coalesce((select jsonb_agg(row order by row->>'name',row->>'topicId')
  from (select jsonb_build_object('studentId',st.id,'name',st.full_name,'classId',st.class_id,'topicId',x.topic_id,'count',x.count,'state',x.state,'lockUntil',x.lock_until,
   'log',(select coalesce(jsonb_agg(jsonb_build_object('kind',l.kind,'at',l.at)order by l.at),'[]'::jsonb)from public.exam_log l where l.student_id=st.id and l.topic_id=x.topic_id and l.day=p_day))
   row
   from public.exam_state x join public.students st on st.id=x.student_id join public.classes c on c.id=st.class_id
   where x.day=p_day and c.school_id=(actor->>'schoolId')::uuid and c.teacher_id=(actor->>'id')::uuid
    and(p_class_id is null or c.id=p_class_id)and(x.count>0 or exists(select 1 from public.exam_log l where l.student_id=x.student_id and l.topic_id=x.topic_id and l.day=p_day)))q),'[]'::jsonb);
end$$;

create function public.exam_teacher_reset(p_token_hash text,p_student_id uuid,p_topic_id text,p_day date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);c public.classes;
begin
 select cl.* into c from public.classes cl join public.students st on st.class_id=cl.id
  where st.id=p_student_id and cl.school_id=(actor->>'schoolId')::uuid and cl.teacher_id=(actor->>'id')::uuid;
 if c.id is null then raise exception 'FORBIDDEN';end if;
 if p_day is null or p_topic_id is null or p_topic_id='' then raise exception 'INVALID_INPUT';end if;
 update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp()
  where student_id=p_student_id and topic_id=p_topic_id and day=p_day;
 return jsonb_build_object('ok',true);
end$$;

create function public.exam_ai_read_allowed(p_token_hash text) returns boolean
language sql stable security definer set search_path='' as $$
 select not public.exam_effective((public.student_actor(p_token_hash)->>'classId')::uuid)
$$;

create function public.exam_sync_school_setting() returns trigger
language plpgsql security definer set search_path='' as $$
declare es public.exam_settings;
begin
 select * into es from public.exam_settings where school_id=NEW.id;
 if NEW.exam_enabled and not OLD.exam_enabled then
  if es.school_id is null then
   insert into public.exam_settings(school_id,on,ai_enabled_before_exam)
   values(NEW.id,true,OLD.ai_enabled);
  else
   update public.exam_settings set on=true,
    ai_enabled_before_exam=coalesce(es.ai_enabled_before_exam,OLD.ai_enabled),
    updated_at=clock_timestamp() where school_id=NEW.id;
  end if;
  update public.schools set ai_enabled=false where id=NEW.id;
 elsif not NEW.exam_enabled and OLD.exam_enabled then
  if es.school_id is not null and es.ai_enabled_before_exam is not null then
   update public.schools set ai_enabled=es.ai_enabled_before_exam where id=NEW.id;
  end if;
  update public.exam_settings set on=(exists(select 1 from public.classes c where c.school_id=NEW.id and c.exam_enabled)),
   ai_enabled_before_exam=case when exists(select 1 from public.classes c where c.school_id=NEW.id and c.exam_enabled)
    then ai_enabled_before_exam else null end,
   updated_at=clock_timestamp() where school_id=NEW.id;
 end if;
 return NEW;
end$$;

create function public.exam_sync_class_setting() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.exam_settings set on=(NEW.exam_enabled or
  exists(select 1 from public.classes c where c.school_id=NEW.school_id and c.exam_enabled) or
  exists(select 1 from public.schools s where s.id=NEW.school_id and s.exam_enabled)),
  updated_at=clock_timestamp() where school_id=NEW.school_id;
 if not found then
  insert into public.exam_settings(school_id,on)
  select NEW.school_id,(NEW.exam_enabled or exists(select 1 from public.schools s where s.id=NEW.school_id and s.exam_enabled))
  on conflict(school_id) do update set on=excluded.on;
 end if;
 return NEW;
end$$;

create trigger exam_sync_school_setting_after_update
after update of exam_enabled on public.schools
for each row execute function public.exam_sync_school_setting();
create trigger exam_sync_class_setting_after_update
after update of exam_enabled on public.classes
for each row execute function public.exam_sync_class_setting();

-- Keep history purge compatible: remove exam state/log for the purged test.
do $$declare f record;src text;begin
 select p.oid into f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='teacher_question_bank_history_purge';
 if f.oid is not null then
  src:=pg_get_functiondef(f.oid);
  if position('delete from public.exam_state' in src)=0 then
   src:=replace(src,'delete from public.topic_versions where topic_id=p_topic_id;',
    'delete from public.exam_log where topic_id=p_topic_id;delete from public.exam_state where topic_id=p_topic_id;delete from public.topic_versions where topic_id=p_topic_id;');
   execute src;
  end if;
 end if;
end$$;

alter table public.exam_settings enable row level security;
alter table public.exam_state enable row level security;
alter table public.exam_log enable row level security;
revoke all on table public.exam_settings,public.exam_state,public.exam_log from public,anon,authenticated;
grant all on table public.exam_settings,public.exam_state,public.exam_log to service_role;
grant usage,select on sequence public.exam_log_id_seq to service_role;

do $$declare f regprocedure;begin
 foreach f in array array[
 'public.exam_effective(uuid)'::regprocedure,'public.exam_teacher_settings(text)'::regprocedure,
 'public.exam_teacher_settings_put(text,boolean,integer,integer,text,boolean)'::regprocedure,
 'public.exam_student_state(text,text)'::regprocedure,'public.exam_student_violation(text,uuid,uuid,text,text)'::regprocedure,
 'public.exam_student_redo(text,text)'::regprocedure,'public.exam_teacher_violations(text,date,uuid)'::regprocedure,
 'public.exam_teacher_reset(text,uuid,text,date)'::regprocedure,'public.exam_ai_read_allowed(text)'::regprocedure] loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end$$;

commit;
