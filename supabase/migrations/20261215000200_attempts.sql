create table public.topic_versions (
 id uuid primary key default gen_random_uuid(),topic_id text not null references public.topics,
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),question_snapshot jsonb not null,
 created_at timestamptz not null default now(),unique(topic_id,content_hash)
);
create table public.attempts (
 id uuid primary key default gen_random_uuid(),student_id uuid not null,class_id uuid not null,
 topic_id text not null references public.topics,version_id uuid not null references public.topic_versions,
 day date not null,task_no integer not null default 0,threshold integer check(threshold between 0 and 1000),
 seed integer not null,status text not null default 'active' check(status in('active','done','cancelled','expired')),
 expires_at timestamptz not null,start_request_id uuid not null,created_at timestamptz not null default now(),
 foreign key(student_id,class_id) references public.students(id,class_id),unique(student_id,start_request_id)
);
create unique index attempts_one_active_idx on public.attempts(student_id,topic_id) where status='active';
create index attempts_student_day_idx on public.attempts(student_id,day);
create table public.drafts (
 attempt_id uuid primary key references public.attempts on delete cascade,answers jsonb not null default '{}',
 seq bigint not null default 0 check(seq>=0),updated_at timestamptz not null default now(),check(jsonb_typeof(answers)='object')
);
alter table public.submissions add column attempt_id uuid unique references public.attempts,
 add column version_id uuid references public.topic_versions,add column answers jsonb,
 add column detail jsonb,add column threshold integer check(threshold between 0 and 1000);
do $$declare t text;begin foreach t in array array['topic_versions','attempts','drafts'] loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant all on public.%I to service_role',t);end loop;end$$;

create function public.quiz_version_immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'IMMUTABLE_VERSION';end$$;
create trigger quiz_version_immutable before update on public.topic_versions for each row execute function public.quiz_version_immutable();
create function public.quiz_preserve_history() returns trigger language plpgsql security definer set search_path='' as $$begin
 if TG_TABLE_NAME='students' and exists(select 1 from public.attempts where student_id=old.id) then raise exception 'STUDENT_HAS_HISTORY';end if;
 if TG_TABLE_NAME='classes' and exists(select 1 from public.attempts where class_id=old.id) then raise exception 'CLASS_HAS_HISTORY';end if;return old;
end$$;
create trigger quiz_preserve_student_history before delete on public.students for each row execute function public.quiz_preserve_history();
create trigger quiz_preserve_class_history before delete on public.classes for each row execute function public.quiz_preserve_history();

create function public.student_actor(p_token_hash text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;c public.classes;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'student' then raise exception 'FORBIDDEN';end if;
 select * into c from public.classes where id=(a->>'classId')::uuid;
 if c.id is null or c.locked or not public.roster_student_active((a->>'id')::uuid,(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date) then raise exception 'FORBIDDEN';end if;
 return a||jsonb_build_object('grade',c.khoi,'teacherId',c.teacher_id);
end$$;
-- Mutation lock order: attempt/advisory -> class -> student -> session.
-- Re-read authorization after waiting; retain these parent locks until commit.
create function public.student_lock_actor(p_token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'student' then raise exception 'FORBIDDEN';end if;
 perform id from public.classes where id=(a->>'classId')::uuid for share;if not found then raise exception 'UNAUTHENTICATED';end if;
 perform id from public.students where id=(a->>'id')::uuid and class_id=(a->>'classId')::uuid for key share;if not found then raise exception 'UNAUTHENTICATED';end if;
 perform id from public.app_sessions where token_hash=p_token_hash and kind='student' and student_id=(a->>'id')::uuid and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then raise exception 'UNAUTHENTICATED';end if;
 return public.student_actor(p_token_hash);
end$$;
create function public.quiz_snapshot(p_topic_id text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare metadata jsonb;questions jsonb;begin
 select jsonb_build_object('id',id,'chude',chude,'test',test) into metadata from public.topics where id=p_topic_id;
 select coalesce(jsonb_agg(item||jsonb_build_object('contentHash',encode(sha256(convert_to(item::text,'UTF8')),'hex')) order by position),'[]'::jsonb) into questions from (
 select position,jsonb_build_object('id',id,'qtype',qtype,'body',body,'image',image,'options',options,'rows',"rows",'answer',answer,'points',points,'required',required) as item from public.questions where topic_id=p_topic_id) q;
 return jsonb_build_object('topic',metadata,'questions',questions);
end$$;
create function public.student_topics(p_token_hash text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;begin a:=public.student_actor(p_token_hash);return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'chude',t.chude,'test',t.test) order by t.chude,t.test) from public.topics t where
 (t.khoi=(a->>'grade')::int and (t.kind='shared' or t.owner_id=(a->>'teacherId')::uuid) and t.ready)
 or exists(select 1 from public.attempts x where x.student_id=(a->>'id')::uuid and x.class_id=(a->>'classId')::uuid and x.topic_id=t.id and x.status='active' and x.expires_at>clock_timestamp())),'[]'::jsonb);end$$;

-- Source read + validated-hash start avoids duplicating the TypeScript readiness validator in SQL.
create function public.student_quiz_source(p_token_hash text,p_topic_id text,p_fresh boolean,p_request_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;x public.attempts;t public.topics;snapshot jsonb;begin
 a:=public.student_actor(p_token_hash);
 select * into x from public.attempts where student_id=(a->>'id')::uuid and start_request_id=p_request_id;
 if x.id is not null and x.topic_id<>p_topic_id then raise exception 'CONFLICT';end if;
 if x.id is null and not p_fresh then select * into x from public.attempts where student_id=(a->>'id')::uuid and topic_id=p_topic_id and status='active' and expires_at>clock_timestamp();end if;
 if x.id is not null then
  if x.status='done' then raise exception 'ATTEMPT_FINISHED';end if;
  if x.status='cancelled' then raise exception 'ATTEMPT_CANCELLED';end if;
  if x.expires_at<=clock_timestamp() or x.status='expired' then raise exception 'ATTEMPT_EXPIRED';end if;
  select question_snapshot into snapshot from public.topic_versions where id=x.version_id;
 else
  select * into t from public.topics where id=p_topic_id and khoi=(a->>'grade')::int and (kind='shared' or owner_id=(a->>'teacherId')::uuid);
  if t.id is null then raise exception 'NOT_FOUND';end if;if not t.ready then raise exception 'QUIZ_NOT_READY';end if;
  snapshot:=public.quiz_snapshot(p_topic_id);
 end if;
 return jsonb_build_object('snapshot',snapshot,'hash',encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'));
end$$;

create function public.student_start(p_token_hash text,p_topic_id text,p_fresh boolean,p_request_id uuid,p_expected_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;x public.attempts;v public.topic_versions;source jsonb;snapshot jsonb;accepted timestamptz;today date;begin
 a:=public.student_actor(p_token_hash);
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||(a->>'id')||':'||p_topic_id,0));
 accepted:=clock_timestamp();today:=(accepted at time zone 'Asia/Ho_Chi_Minh')::date;
 select * into x from public.attempts where student_id=(a->>'id')::uuid and start_request_id=p_request_id for update;
 if x.id is not null and x.topic_id<>p_topic_id then raise exception 'CONFLICT';end if;
 if x.id is null then
  update public.attempts set status='expired' where student_id=(a->>'id')::uuid and topic_id=p_topic_id and status='active' and expires_at<=accepted;
  select * into x from public.attempts where student_id=(a->>'id')::uuid and topic_id=p_topic_id and status='active' for update;
  a:=public.student_lock_actor(p_token_hash);
  if p_fresh and x.id is not null then
   update public.attempts set status='cancelled' where id=x.id;delete from public.drafts where attempt_id=x.id;x:=null;
  end if;
 end if;
 a:=public.student_lock_actor(p_token_hash);
 if x.id is null then
  source:=public.student_quiz_source(p_token_hash,p_topic_id,true,p_request_id);snapshot:=source->'snapshot';
  if source->>'hash' is distinct from p_expected_hash then raise exception 'CONFLICT';end if;
  insert into public.topic_versions(topic_id,content_hash,question_snapshot) values(p_topic_id,p_expected_hash,snapshot) on conflict(topic_id,content_hash) do nothing;
  select * into v from public.topic_versions where topic_id=p_topic_id and content_hash=p_expected_hash;
  insert into public.attempts(student_id,class_id,topic_id,version_id,day,seed,expires_at,start_request_id)
  values((a->>'id')::uuid,(a->>'classId')::uuid,p_topic_id,v.id,today,((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint)%2147483647)::int,((today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'),p_request_id) returning * into x;
  insert into public.drafts(attempt_id) values(x.id);
 end if;
 if x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.status='done' then raise exception 'ATTEMPT_FINISHED';end if;if x.status='cancelled' then raise exception 'ATTEMPT_CANCELLED';end if;
 if x.status='expired' or x.expires_at<=clock_timestamp() then update public.attempts set status='expired' where id=x.id;return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;
 select * into v from public.topic_versions where id=x.version_id;
 return jsonb_build_object('attemptId',x.id,'versionId',v.id,'status',x.status,'seed',x.seed,'day',x.day,'expiresAt',x.expires_at,'now',clock_timestamp(),'snapshot',v.question_snapshot,
 'answers',coalesce((select answers from public.drafts where attempt_id=x.id),'{}'::jsonb),'seq',coalesce((select seq from public.drafts where attempt_id=x.id),0));
end$$;

create function public.student_attempt_data(p_token_hash text,p_attempt_id uuid,p_topic_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;x public.attempts;begin
 a:=public.student_actor(p_token_hash);select * into x from public.attempts where id=p_attempt_id;
 if x.id is null then raise exception 'NOT_FOUND';end if;
 if x.student_id<>(a->>'id')::uuid or x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.topic_id<>p_topic_id then raise exception 'INVALID_INPUT';end if;
 if x.status='done' then return jsonb_build_object('result',public.student_submission_result(x.id));end if;
 if x.status='cancelled' then raise exception 'ATTEMPT_CANCELLED';end if;
 if x.status='expired' or x.expires_at<=clock_timestamp() then raise exception 'ATTEMPT_EXPIRED';end if;
 return jsonb_build_object('snapshot',(select question_snapshot from public.topic_versions where id=x.version_id),'versionId',x.version_id);
end$$;
create function public.student_submission_result(p_attempt_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('attemptId',attempt_id,'score',score,'max',1000,'passed',passed,'threshold',threshold,'submittedAt',submitted_at) from public.submissions where attempt_id=p_attempt_id
$$;
create function public.student_draft(p_token_hash text,p_attempt_id uuid,p_topic_id text,p_answers jsonb,p_seq bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;x public.attempts;begin
 a:=public.student_actor(p_token_hash);select * into x from public.attempts where id=p_attempt_id for update;
 a:=public.student_lock_actor(p_token_hash);
 if x.id is null then raise exception 'NOT_FOUND';end if;if x.student_id<>(a->>'id')::uuid or x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.topic_id<>p_topic_id then raise exception 'INVALID_INPUT';end if;
 if x.status<>'active' then if x.status='expired' then return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;raise exception 'ATTEMPT_CANCELLED';end if;
 if clock_timestamp()>=x.expires_at then update public.attempts set status='expired' where id=x.id;return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;
 if jsonb_typeof(p_answers) is distinct from 'object' or p_seq is null or p_seq<0 then raise exception 'INVALID_INPUT';end if;
 update public.drafts set answers=p_answers,seq=p_seq,updated_at=clock_timestamp() where attempt_id=x.id and seq<p_seq;
 return jsonb_build_object('ok',true);
end$$;
create function public.student_submit(p_token_hash text,p_attempt_id uuid,p_topic_id text,p_version_id uuid,p_answers jsonb,p_score integer,p_detail jsonb,p_machine text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;x public.attempts;accepted timestamptz;begin
 a:=public.student_actor(p_token_hash);select * into x from public.attempts where id=p_attempt_id for update;
 a:=public.student_lock_actor(p_token_hash);
 if x.id is null then raise exception 'NOT_FOUND';end if;if x.student_id<>(a->>'id')::uuid or x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.topic_id<>p_topic_id then raise exception 'INVALID_INPUT';end if;
 if x.status='done' then return public.student_submission_result(x.id);end if;
 if x.status='cancelled' then raise exception 'ATTEMPT_CANCELLED';end if;
 accepted:=clock_timestamp();if x.status='expired' or accepted>=x.expires_at then update public.attempts set status='expired' where id=x.id;return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;
 if x.version_id is distinct from p_version_id or jsonb_typeof(p_answers) is distinct from 'object' or p_score is null or p_score not between 0 and 1000 or jsonb_typeof(p_detail) is distinct from 'array' or length(p_machine)>80 then raise exception 'INVALID_INPUT';end if;
 insert into public.submissions(student_id,class_id,topic_id,submitted_at,day,score,passed,task_no,machine,attempt_id,version_id,answers,detail,threshold)
 values(x.student_id,x.class_id,x.topic_id,accepted,x.day,p_score,case when x.threshold is null then null else p_score>=x.threshold end,x.task_no,p_machine,x.id,x.version_id,p_answers,p_detail,x.threshold);
 update public.attempts set status='done' where id=x.id;delete from public.drafts where attempt_id=x.id;
 return public.student_submission_result(x.id);
end$$;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'student\_%' escape '\' or p.proname in('quiz_snapshot','quiz_version_immutable','quiz_preserve_history')) loop
execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;end$$;
