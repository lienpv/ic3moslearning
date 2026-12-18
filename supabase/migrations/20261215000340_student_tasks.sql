-- Current-day tasks: immutable attempt thresholds, no carry-over from practice or other days.
create function public.student_task_item(p_token_hash text,p_topic_id text)returns jsonb language plpgsql stable security definer set search_path='' as $$declare a jsonb;x public.assignments;i jsonb;today date:=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date;begin
 a:=public.student_actor(p_token_hash);select * into x from public.assignments where class_id=(a->>'classId')::uuid and day=today order by task_no desc limit 1;
 select value into i from jsonb_array_elements(coalesce(x.items,'[]'))where value->>'topicId'=p_topic_id;
 if i is null then raise exception 'NOT_FOUND';end if;return jsonb_build_object('taskNo',x.task_no,'threshold',(i->>'thr')::integer);
end$$;
create or replace function public.student_topics(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$declare a jsonb;items jsonb;begin
 a:=public.student_actor(p_token_hash);select x.items into items from public.assignments x where class_id=(a->>'classId')::uuid and day=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date order by task_no desc limit 1;
 return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'chude',t.chude,'test',t.test)order by t.chude,t.test)from public.topics t where t.ready and t.khoi=(a->>'grade')::int and(t.kind='shared'or t.owner_id=(a->>'teacherId')::uuid)and exists(select 1 from jsonb_array_elements(coalesce(items,'[]'))i where i->>'topicId'=t.id)),'[]');end$$;
create function public.student_today(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$declare a jsonb;x public.assignments;item jsonb;tasks jsonb:='[]';items jsonb;history jsonb;today date:=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date;begin
 a:=public.student_actor(p_token_hash);
 for x in select * from public.assignments where class_id=(a->>'classId')::uuid and day=today order by task_no loop
  select coalesce(jsonb_agg(jsonb_build_object('topicId',i->>'topicId','chude',t.chude,'test',t.test,'times',(i->>'times')::integer,'thr',(i->>'thr')::integer,'done',least((i->>'times')::integer,(select count(*)from public.submissions s where s.student_id=(a->>'id')::uuid and s.class_id=x.class_id and s.day=today and s.task_no=x.task_no and s.topic_id=i->>'topicId'and s.passed is true)))order by n),'[]')into items from jsonb_array_elements(x.items)with ordinality e(i,n)join public.topics t on t.id=i->>'topicId';
  tasks:=tasks||jsonb_build_array(jsonb_build_object('no',x.task_no,'reported',exists(select 1 from public.task_reports r where r.class_id=x.class_id and r.student_id=(a->>'id')::uuid and r.day=today and r.task_no=x.task_no),'reportedAt',(select max(reported_at)from public.task_reports where class_id=x.class_id and day=today and task_no=x.task_no and student_id=(a->>'id')::uuid),'items',items));
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('attemptId',s.attempt_id,'topicId',s.topic_id,'chude',t.chude,'test',t.test,'score',s.score,'passed',s.passed,'submittedAt',s.submitted_at,'taskNo',s.task_no)order by s.submitted_at desc),'[]')into history from public.submissions s join public.topics t on t.id=s.topic_id where s.student_id=(a->>'id')::uuid and s.class_id=(a->>'classId')::uuid and s.day=today;
 return jsonb_build_object('day',today,'tasks',tasks,'history',history,'topics',public.student_topics(p_token_hash));end$$;
create function public.student_report(p_token_hash text,p_no integer,p_machine text,p_expected_day date default null)returns jsonb language plpgsql security definer set search_path='' as $$declare a jsonb;x public.assignments;i jsonb;today date;begin
 a:=public.student_actor(p_token_hash);perform pg_advisory_xact_lock(hashtextextended('report:'||(a->>'id')||':'||p_no::text,0));a:=public.student_lock_actor(p_token_hash);today:=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date;
 if p_expected_day is not null and p_expected_day<>today then raise exception 'ATTEMPT_EXPIRED';end if;
 if p_no is null or p_no<1 or p_machine is null or char_length(p_machine)>80 then raise exception 'INVALID_INPUT';end if;
 select * into x from public.assignments where class_id=(a->>'classId')::uuid and day=today and task_no=p_no;if not found then raise exception 'NOT_FOUND';end if;if x.task_no<>(select max(task_no)from public.assignments where class_id=x.class_id and day=today)then raise exception 'CONFLICT';end if;
 if exists(select 1 from public.task_reports where class_id=x.class_id and student_id=(a->>'id')::uuid and day=today and task_no=p_no)then raise exception 'CONFLICT';end if;
 for i in select value from jsonb_array_elements(x.items)loop if(select count(*)from public.submissions where student_id=(a->>'id')::uuid and class_id=x.class_id and day=today and task_no=p_no and topic_id=i->>'topicId'and passed is true)<(i->>'times')::integer then raise exception 'CONFLICT';end if;end loop;
 insert into public.task_reports(class_id,day,task_no,student_id,machine)values(x.class_id,today,p_no,(a->>'id')::uuid,p_machine);return jsonb_build_object('ok',true);end$$;
create or replace function public.student_quiz_source(p_token_hash text,p_topic_id text,p_fresh boolean,p_request_id uuid) returns jsonb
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
  perform public.student_task_item(p_token_hash,p_topic_id);
  select * into t from public.topics where id=p_topic_id and khoi=(a->>'grade')::int and (kind='shared' or owner_id=(a->>'teacherId')::uuid);
  if t.id is null then raise exception 'NOT_FOUND';end if;if not t.ready then raise exception 'QUIZ_NOT_READY';end if;
  snapshot:=public.quiz_snapshot(p_topic_id);
 end if;
 return jsonb_build_object('snapshot',snapshot,'hash',encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'));
end$$;
create or replace function public.student_start(p_token_hash text,p_topic_id text,p_fresh boolean,p_request_id uuid,p_expected_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;x public.attempts;v public.topic_versions;source jsonb;task jsonb;snapshot jsonb;accepted timestamptz;today date;begin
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
  accepted:=clock_timestamp();today:=(accepted at time zone 'Asia/Ho_Chi_Minh')::date;task:=public.student_task_item(p_token_hash,p_topic_id);
  source:=public.student_quiz_source(p_token_hash,p_topic_id,true,p_request_id);snapshot:=source->'snapshot';
  if source->>'hash' is distinct from p_expected_hash then raise exception 'CONFLICT';end if;
  insert into public.topic_versions(topic_id,content_hash,question_snapshot) values(p_topic_id,p_expected_hash,snapshot) on conflict(topic_id,content_hash) do nothing;
  select * into v from public.topic_versions where topic_id=p_topic_id and content_hash=p_expected_hash;
  insert into public.attempts(student_id,class_id,topic_id,version_id,day,task_no,threshold,seed,expires_at,start_request_id)
  values((a->>'id')::uuid,(a->>'classId')::uuid,p_topic_id,v.id,today,(task->>'taskNo')::integer,(task->>'threshold')::integer,((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint)%2147483647)::int,((today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'),p_request_id) returning * into x;
  insert into public.drafts(attempt_id) values(x.id);
 end if;
 if x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.status='done' then raise exception 'ATTEMPT_FINISHED';end if;if x.status='cancelled' then raise exception 'ATTEMPT_CANCELLED';end if;
 if x.status='expired' or x.expires_at<=clock_timestamp() then update public.attempts set status='expired' where id=x.id;return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;
 select * into v from public.topic_versions where id=x.version_id;
 return jsonb_build_object('attemptId',x.id,'versionId',v.id,'status',x.status,'seed',x.seed,'day',x.day,'taskNo',x.task_no,'threshold',x.threshold,'expiresAt',x.expires_at,'now',clock_timestamp(),'snapshot',v.question_snapshot,
 'answers',coalesce((select answers from public.drafts where attempt_id=x.id),'{}'::jsonb),'seq',coalesce((select seq from public.drafts where attempt_id=x.id),0));
end$$;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('student_task_item','student_topics','student_today','student_report','student_quiz_source','student_start')loop execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;end$$;
