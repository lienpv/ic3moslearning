begin;
create function public.exam_assert_start(p_token_hash text,p_topic_id text)returns void language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);x public.exam_state;action text;begin
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||(actor->>'id')||':'||p_topic_id,0));
 if not public.exam_effective((actor->>'classId')::uuid)then return;end if;
 select *into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date for update;
 if x.state='dead'then
 select e.action into action from public.exam_settings e join public.classes c on c.school_id=e.school_id where c.id=(actor->>'classId')::uuid;
 if action='close'then raise exception 'EXAM_CLOSED';end if;
 if action='lock'and(x.lock_until is null or clock_timestamp()<x.lock_until)then raise exception 'EXAM_LOCKED';end if;
 raise exception 'EXAM_ATTEMPT_CANCELLED';end if;
end$$;
revoke all on function public.exam_assert_start(text,text)from public,anon,authenticated;
grant execute on function public.exam_assert_start(text,text)to service_role;
do $$declare src text;needle text;begin
 select pg_get_functiondef('public.student_start(text,text,boolean,uuid,text)'::regprocedure)into src;
 needle:='perform pg_advisory_xact_lock_shared(hashtextextended(''bank:history:''||p_topic_id,0));';
 if position(needle in src)=0 then raise exception 'student_start purge lock not found';end if;
 src:=replace(src,needle,needle||' perform public.exam_assert_start(p_token_hash,p_topic_id);');execute src;
 select pg_get_functiondef('public.teacher_question_bank_history_purge(text,text,uuid,text,boolean)'::regprocedure)into src;
 needle:='delete from public.submissions where topic_id=p_topic_id;';
 if position(needle in src)=0 then raise exception 'history purge insertion point not found';end if;
 src:=replace(src,needle,'delete from public.exam_log where topic_id=p_topic_id;delete from public.exam_state where topic_id=p_topic_id;'||needle);execute src;
end$$;
-- Include exam-only rows in permission checks and preview concurrency detection.
create or replace function public.bank_history_classes(p_topic text)returns setof uuid language sql stable security definer set search_path='' as $$
 select class_id from public.attempts where topic_id=p_topic union select class_id from public.submissions where topic_id=p_topic
 union select class_id from public.assignments a where exists(select 1 from jsonb_array_elements(a.items)i where i->>'topicId'=p_topic)
 union select st.class_id from public.exam_state x join public.students st on st.id=x.student_id where x.topic_id=p_topic
 union select st.class_id from public.exam_log x join public.students st on st.id=x.student_id where x.topic_id=p_topic
$$;
do $$declare src text;needle text;begin
 select pg_get_functiondef('public.bank_history_state(text)'::regprocedure)into src;
 needle:='return stats||jsonb_build_object';
 if position(needle in src)=0 then raise exception 'preview insertion point not found';end if;
 src:=replace(src,needle,$fragment$
 stats:=stats||jsonb_build_object('examEvents',(select count(*)from public.exam_log where topic_id=p_topic));
 state:=state||jsonb_build_object('examState',(select coalesce(jsonb_agg(to_jsonb(exam_entry)order by student_id,day),'[]')from public.exam_state exam_entry where topic_id=p_topic),
 'examLog',(select coalesce(jsonb_agg(to_jsonb(log_entry)order by id),'[]')from public.exam_log log_entry where topic_id=p_topic));
 return stats||jsonb_build_object$fragment$);execute src;
 -- Result/history displays distinguish cancellation from an ungraded accepted score.
 select pg_get_functiondef('public.student_today(text)'::regprocedure)into src;
 src:=replace(src,'''score'',s.score','''status'',s.status,''score'',s.score');execute src;
 select pg_get_functiondef('public.teacher_results_source(text,date,uuid,text,text)'::regprocedure)into src;
 src:=replace(src,'''score'',sub.score','''status'',sub.status,''score'',sub.score');execute src;
end$$;

commit;
