begin;
-- History belongs to a test ID, never its display title or source-copy relationship.
create function public.bank_history_reports(p_topic text)returns setof public.task_reports language sql stable security definer set search_path='' as $$
 select r.*from public.task_reports r where exists(select 1 from public.assignments a where a.class_id=r.class_id and a.day=r.day and a.task_no=r.task_no and exists(select 1 from jsonb_array_elements(a.items)i where i->>'topicId'=p_topic))
 or exists(select 1 from public.submissions s where s.topic_id=p_topic and s.class_id=r.class_id and s.student_id=r.student_id and s.day=r.day and s.task_no=r.task_no)
 or exists(select 1 from public.attempts x where x.topic_id=p_topic and x.class_id=r.class_id and x.student_id=r.student_id and x.day=r.day and x.task_no=r.task_no)
$$;
create function public.bank_history_classes(p_topic text)returns setof uuid language sql stable security definer set search_path='' as $$
 select class_id from public.attempts where topic_id=p_topic union select class_id from public.submissions where topic_id=p_topic
 union select class_id from public.assignments a where exists(select 1 from jsonb_array_elements(a.items)i where i->>'topicId'=p_topic)
$$;
create function public.bank_history_actor(p_token text,p_topic text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;begin
 a:=public.teacher_content_actor(p_token);uid:=(a->>'id')::uuid;
 if not exists(select 1 from public.topics where id=p_topic)then raise exception 'NOT_FOUND';end if;
 if a->>'role'='admin'then return a;end if;
 if not public.bank_test_can_assign(uid,p_topic)then raise exception 'FORBIDDEN';end if;
 if exists(select 1 from public.classes c where c.id in(select public.bank_history_classes(p_topic))and c.teacher_id<>uid)then raise exception 'BANK_HISTORY_SCOPE';end if;
 return a;
end$$;
create function public.bank_history_state(p_topic text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t public.topics;x jsonb;s jsonb;d jsonb;v jsonb;r jsonb;state jsonb;stats jsonb;begin
 select *into t from public.topics where id=p_topic;if not found then raise exception 'NOT_FOUND';end if;
 select coalesce(jsonb_agg(jsonb_build_array(id,student_id,class_id,version_id,day,task_no,status,expires_at)order by id),'[]')into x from public.attempts where topic_id=p_topic;
 select coalesce(jsonb_agg(jsonb_build_array(id,student_id,class_id,day,task_no,attempt_id,version_id,score,submitted_at)order by id),'[]')into s from public.submissions where topic_id=p_topic;
 select coalesce(jsonb_agg(jsonb_build_array(d.attempt_id,d.seq,d.updated_at)order by d.attempt_id),'[]')into d from public.drafts d join public.attempts a on a.id=d.attempt_id where a.topic_id=p_topic;
 select coalesce(jsonb_agg(jsonb_build_array(id,content_hash)order by id),'[]')into v from public.topic_versions where topic_id=p_topic;
 select coalesce(jsonb_agg(to_jsonb(report)order by class_id,day,task_no,student_id),'[]')into r from public.bank_history_reports(p_topic)report;
 stats:=jsonb_build_object('topicId',t.id,'title',t.test,'version',t.content_version,'ready',t.ready,'attempts',jsonb_array_length(x),'submissions',jsonb_array_length(s),'drafts',jsonb_array_length(d),'versions',jsonb_array_length(v),'reports',jsonb_array_length(r),
 'activeAttempts',(select count(*)from public.attempts where topic_id=p_topic and status='active'and expires_at>clock_timestamp()),
 'students',(select count(*)from(select student_id from public.attempts where topic_id=p_topic union select student_id from public.submissions where topic_id=p_topic union select student_id from public.bank_history_reports(p_topic))q),
 'classes',(select count(*)from(select class_id from public.attempts where topic_id=p_topic union select class_id from public.submissions where topic_id=p_topic union select class_id from public.bank_history_reports(p_topic))q));
 state:=jsonb_build_object('stats',stats,'attempts',x,'submissions',s,'drafts',d,'versions',v,'reports',r);
 return stats||jsonb_build_object('stateHash',encode(sha256(convert_to(state::text,'UTF8')),'hex'));
end$$;
create function public.teacher_question_bank_history(p_token_hash text,p_topic_id text)returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 perform public.bank_history_actor(p_token_hash,p_topic_id);return public.bank_history_state(p_topic_id);
end$$;
create function public.teacher_question_bank_history_purge(p_token_hash text,p_topic_id text,p_request_id uuid,p_state_hash text,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;r public.teacher_content_receipts;fingerprint text;preview jsonb;result jsonb;v bigint;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_state_hash is null or p_state_hash!~'^[a-f0-9]{64}$'or p_confirm is distinct from true then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));
 perform pg_advisory_xact_lock(hashtextextended('bank:history:'||p_topic_id,0));
 perform id from public.users where id=uid for share;
 perform token_hash from public.app_sessions where token_hash=p_token_hash and user_id=uid and revoked_at is null and expires_at>clock_timestamp()for share;
 if not found then raise exception 'UNAUTHENTICATED';end if;
 a:=public.teacher_content_actor(p_token_hash);
 fingerprint:=encode(sha256(convert_to('bank-history-purge:v1:'||p_topic_id||':'||p_state_hash,'UTF8')),'hex');
 -- A replay returns only this actor's prior receipt; it never clears later history again.
 select *into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id;
 if found then if r.fingerprint<>fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 perform public.bank_history_actor(p_token_hash,p_topic_id);
 perform id from public.topics where id=p_topic_id for update;
 perform id from public.attempts where topic_id=p_topic_id order by id for update;
 perform id from public.classes where id in(select public.bank_history_classes(p_topic_id))order by id for update;
 perform public.bank_history_actor(p_token_hash,p_topic_id);
 preview:=public.bank_history_state(p_topic_id);
 if preview->>'stateHash'<>p_state_hash then raise exception 'BANK_HISTORY_CHANGED';end if;
 delete from public.task_reports where(class_id,student_id,day,task_no)in(select class_id,student_id,day,task_no from public.bank_history_reports(p_topic_id));
 delete from public.submissions where topic_id=p_topic_id;
 delete from public.attempts where topic_id=p_topic_id;
 delete from public.topic_versions where topic_id=p_topic_id;
 update public.topics set ready=false,content_version=content_version+1 where id=p_topic_id returning content_version into v;
 result:=jsonb_build_object('topicId',p_topic_id,'version',v,'ready',false,'deleted',jsonb_build_object('attempts',preview->'attempts','submissions',preview->'submissions','drafts',preview->'drafts','versions',preview->'versions','reports',preview->'reports'));
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,fingerprint,result);return result;
end$$;
-- Start/save/submit take the same shared per-test lock before any attempt/class row locks.
-- A queued old request resumes after purge, observes paused/deleted history and cannot resurrect it.
do $$declare f record;src text;begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('student_start','student_draft','student_submit')loop
  src:=pg_get_functiondef(f.oid);
  if position('bank:history:'in src)=0 then src:=regexp_replace(src,'\mbegin\M',$lock$begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank:history:'||p_topic_id,0));$lock$,'i');execute src;end if;
 end loop;
end$$;
do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('bank_history_reports','bank_history_classes','bank_history_actor','bank_history_state','teacher_question_bank_history','teacher_question_bank_history_purge')loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
commit;
