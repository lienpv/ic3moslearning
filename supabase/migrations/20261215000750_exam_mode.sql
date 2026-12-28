begin;
alter table public.submissions add column status text not null default 'done' check(status in('done','cancelled')),add column exam_cancelled_at timestamptz;
-- Existing school/class flags remain the only source of exam mode. AI preferences
-- are preserved; class_learning_policy masks AI only for classes taking an exam.
create table public.exam_settings(
 school_id uuid primary key references public.schools on delete cascade,
 max_violations integer not null default 3 check(max_violations between 1 and 20),
 lock_minutes integer not null default 5 check(lock_minutes between 1 and 120),
 action text not null default 'redo' check(action in('redo','lock','close')),
 fullscreen boolean not null default false,updated_at timestamptz not null default clock_timestamp());
create table public.exam_state(
 student_id uuid not null references public.students on delete cascade,topic_id text not null references public.topics on delete cascade,
 day date not null,count integer not null default 0 check(count>=0),state text not null default 'run' check(state in('run','dead')),
 lock_until timestamptz,updated_at timestamptz not null default clock_timestamp(),primary key(student_id,topic_id,day));
create table public.exam_log(
 id bigserial primary key,attempt_id uuid references public.attempts on delete set null,event_id uuid not null unique,
 student_id uuid not null references public.students on delete cascade,topic_id text not null references public.topics on delete cascade,
 day date not null,kind text not null check(kind in('chuot_phai','roi_trang','toan_man_hinh','phim_tat')),
 counted boolean not null default true,at timestamptz not null default clock_timestamp());
create index exam_log_student_day_idx on public.exam_log(day,student_id);
create index exam_log_attempt_at_idx on public.exam_log(attempt_id,at desc);

create function public.exam_effective(p_class_id uuid)returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.classes c join public.schools s on s.id=c.school_id where c.id=p_class_id and(s.exam_enabled or c.exam_enabled))
$$;
create function public.exam_teacher_settings(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);sid uuid;es public.exam_settings;s public.schools;begin
 sid:=(actor->>'schoolId')::uuid;select *into s from public.schools where id=sid;select *into es from public.exam_settings where school_id=sid;
 return jsonb_build_object('on',s.exam_enabled,'maxViolations',coalesce(es.max_violations,3),'lockMinutes',coalesce(es.lock_minutes,5),
 'action',coalesce(es.action,'redo'),'fullscreen',coalesce(es.fullscreen,false),'aiEnabledBeforeExam',s.ai_enabled,'updatedAt',es.updated_at);
end$$;
create function public.exam_teacher_settings_put(p_token_hash text,p_on boolean,p_max integer,p_lock integer,p_action text,p_fullscreen boolean)returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);sid uuid;begin
 sid:=(actor->>'schoolId')::uuid;
 if p_max is null or p_lock is null or p_action is null or p_action not in('redo','lock','close')or p_fullscreen is null then raise exception 'INVALID_INPUT';end if;
 perform id from public.schools where id=sid for update;
 -- NULL updates parameters without changing any school/class mode flag.
 if p_on is not null then update public.schools set exam_enabled=p_on where id=sid;end if;
 insert into public.exam_settings(school_id,max_violations,lock_minutes,action,fullscreen)
 values(sid,greatest(1,least(20,p_max)),greatest(1,least(120,p_lock)),p_action,p_fullscreen)
 on conflict(school_id)do update set max_violations=excluded.max_violations,lock_minutes=excluded.lock_minutes,
 action=excluded.action,fullscreen=excluded.fullscreen,updated_at=clock_timestamp();
 return public.exam_teacher_settings(p_token_hash);
end$$;
create function public.exam_student_state(p_token_hash text,p_topic_id text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);cid uuid;sid uuid;today date;es public.exam_settings;x public.exam_state;cancelled uuid;begin
 cid:=(actor->>'classId')::uuid;select c.school_id into sid from public.classes c where c.id=cid;
 today:=(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date;
 select a.id into cancelled from public.attempts a where a.student_id=(actor->>'id')::uuid and a.class_id=cid and a.topic_id=p_topic_id and a.day=today and a.status='cancelled'
 and exists(select 1 from public.submissions sub where sub.attempt_id=a.id and sub.status='cancelled')order by a.created_at desc,a.id desc limit 1;
 if not public.exam_effective(cid)then return jsonb_build_object('off',true,'cancelledAttemptId',cancelled,'now',clock_timestamp());end if;
 select *into es from public.exam_settings where school_id=sid;
 select *into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 return jsonb_build_object('count',coalesce(x.count,0),'max',coalesce(es.max_violations,3),'state',coalesce(x.state,'run'),
 'lockUntil',x.lock_until,'action',coalesce(es.action,'redo'),'fullscreen',coalesce(es.fullscreen,false),'cancelledAttemptId',cancelled,'now',clock_timestamp());
end$$;
create function public.exam_student_violation(p_token_hash text,p_event_id uuid,p_attempt_id uuid,p_topic_id text,p_kind text)returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb;a public.attempts;x public.exam_state;es public.exam_settings;cid uuid;sid uuid;today date;eventlog public.exam_log;lastlog timestamptz;countnow integer;lockuntil timestamptz;begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank:history:'||p_topic_id,0));
 actor:=public.student_actor(p_token_hash);cid:=(actor->>'classId')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||(actor->>'id')||':'||p_topic_id,0));
 if p_event_id is null or p_kind is null or p_kind not in('chuot_phai','roi_trang','toan_man_hinh','phim_tat')then raise exception 'INVALID_INPUT';end if;
 select *into a from public.attempts where id=p_attempt_id for update;if a.id is null then raise exception 'NOT_FOUND';end if;
 today:=(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date;
 if a.student_id<>(actor->>'id')::uuid or a.class_id<>cid or a.topic_id<>p_topic_id then raise exception 'FORBIDDEN';end if;
 if a.day<>today or a.status='expired'or a.expires_at<=clock_timestamp()then raise exception 'EXAM_ATTEMPT_EXPIRED';end if;
 select *into eventlog from public.exam_log where event_id=p_event_id;
 if found then
 if eventlog.attempt_id is distinct from a.id or eventlog.student_id<>a.student_id or eventlog.kind<>p_kind then raise exception 'CONFLICT';end if;
 return public.exam_student_state(p_token_hash,p_topic_id);end if;
 if a.status='cancelled'then raise exception 'EXAM_ATTEMPT_CANCELLED';end if;
 if a.status='done'then raise exception 'EXAM_ATTEMPT_FINISHED';end if;
 if not public.exam_effective(cid)then return public.exam_student_state(p_token_hash,p_topic_id);end if;
 actor:=public.student_lock_actor(p_token_hash);
 select school_id into sid from public.classes where id=cid;select *into es from public.exam_settings where school_id=sid;
 if not found then es.max_violations:=3;es.lock_minutes:=5;es.action:='redo';end if;
 insert into public.exam_state(student_id,topic_id,day)values(a.student_id,a.topic_id,a.day)on conflict do nothing;
 select *into x from public.exam_state where student_id=a.student_id and topic_id=a.topic_id and day=a.day for update;
 select at into lastlog from public.exam_log where attempt_id=a.id and counted order by at desc limit 1;
 if lastlog is not null and clock_timestamp()-lastlog<interval '1500 milliseconds'then
 insert into public.exam_log(attempt_id,event_id,student_id,topic_id,day,kind,counted)values(a.id,p_event_id,a.student_id,a.topic_id,a.day,p_kind,false);
 return public.exam_student_state(p_token_hash,p_topic_id);end if;
 countnow:=least(x.count+1,es.max_violations);
 if countnow>=es.max_violations then
 if es.action='lock'then lockuntil:=clock_timestamp()+make_interval(mins=>es.lock_minutes);end if;
 insert into public.submissions(student_id,class_id,topic_id,submitted_at,day,score,passed,task_no,machine,attempt_id,version_id,answers,detail,threshold,status,exam_cancelled_at)
 values(a.student_id,a.class_id,a.topic_id,clock_timestamp(),a.day,null,null,a.task_no,'0',a.id,a.version_id,
 coalesce((select answers from public.drafts where attempt_id=a.id),'{}'),'[]',a.threshold,'cancelled',clock_timestamp());
 update public.attempts set status='cancelled'where id=a.id;delete from public.drafts where attempt_id=a.id;end if;
 update public.exam_state set count=countnow,state=case when countnow>=es.max_violations then 'dead'else 'run'end,
 lock_until=lockuntil,updated_at=clock_timestamp()where student_id=a.student_id and topic_id=a.topic_id and day=a.day;
 insert into public.exam_log(attempt_id,event_id,student_id,topic_id,day,kind)values(a.id,p_event_id,a.student_id,a.topic_id,a.day,p_kind);
 return public.exam_student_state(p_token_hash,p_topic_id);
end$$;
create function public.exam_student_redo(p_token_hash text,p_topic_id text)returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;today date;es public.exam_settings;x public.exam_state;begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank:history:'||p_topic_id,0));actor:=public.student_actor(p_token_hash);
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||(actor->>'id')||':'||p_topic_id,0));today:=(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date;
 select *into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today for update;
 select e.*into es from public.exam_settings e join public.classes c on c.school_id=e.school_id where c.id=(actor->>'classId')::uuid;
 if public.exam_effective((actor->>'classId')::uuid)and x.state='dead'then
 if es.action='close'then raise exception 'EXAM_CLOSED';end if;
 if es.action='lock'and(x.lock_until is null or clock_timestamp()<x.lock_until)then raise exception 'EXAM_LOCKED';end if;end if;
 update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp()where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 return jsonb_build_object('ok',true);
end$$;
create function public.exam_teacher_violations(p_token_hash text,p_day date,p_class_id uuid)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);begin
 if p_day is null then raise exception 'INVALID_INPUT';end if;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 return coalesce((select jsonb_agg(item order by item->>'name',item->>'topicId')from(
 select jsonb_build_object('studentId',st.id,'name',st.full_name,'classId',st.class_id,'topicId',x.topic_id,'count',x.count,'state',x.state,'lockUntil',x.lock_until,
 'log',(select coalesce(jsonb_agg(jsonb_build_object('kind',l.kind,'at',l.at,'counted',l.counted)order by l.at),'[]')from public.exam_log l where l.student_id=st.id and l.topic_id=x.topic_id and l.day=p_day))item
 from public.exam_state x join public.students st on st.id=x.student_id join public.classes c on c.id=st.class_id
 where x.day=p_day and c.school_id=(actor->>'schoolId')::uuid and c.teacher_id=(actor->>'id')::uuid
 and(p_class_id is null or c.id=p_class_id)and(x.count>0 or exists(select 1 from public.exam_log l where l.student_id=x.student_id and l.topic_id=x.topic_id and l.day=p_day)))q),'[]');
end$$;
create function public.exam_teacher_reset(p_token_hash text,p_student_id uuid,p_topic_id text,p_day date)returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);cid uuid;begin
 if p_day is null or p_topic_id is null or p_topic_id=''then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock_shared(hashtextextended('bank:history:'||p_topic_id,0));
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||p_student_id::text||':'||p_topic_id,0));
 select class_id into cid from public.students where id=p_student_id;if cid is null then raise exception 'FORBIDDEN';end if;
 perform public.teacher_can_manage_class(p_token_hash,cid);
 update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp()where student_id=p_student_id and topic_id=p_topic_id and day=p_day;
 return jsonb_build_object('ok',true);
end$$;
create function public.exam_ai_read_allowed(p_token_hash text)returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((public.class_learning_policy((public.student_actor(p_token_hash)->>'classId')::uuid)->>'ai')::boolean,false)
$$;
alter table public.exam_settings enable row level security;
alter table public.exam_state enable row level security;
alter table public.exam_log enable row level security;
revoke all on table public.exam_settings,public.exam_state,public.exam_log from public,anon,authenticated;
grant all on table public.exam_settings,public.exam_state,public.exam_log to service_role;
grant usage,select on sequence public.exam_log_id_seq to service_role;
do $$declare f record;begin
 for f in select oid::regprocedure signature from pg_proc where pronamespace='public'::regnamespace and proname like 'exam_%'loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;
end$$;
commit;
