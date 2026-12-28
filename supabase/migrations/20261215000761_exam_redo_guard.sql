begin;
-- Redo is a recovery operation for a cancelled attempt, not a way to clear
-- warnings on active work. A lost-response retry at count zero is harmless.
create or replace function public.exam_student_redo(p_token_hash text,p_topic_id text)returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;today date;es public.exam_settings;x public.exam_state;begin
 perform pg_advisory_xact_lock_shared(hashtextextended('bank:history:'||p_topic_id,0));actor:=public.student_actor(p_token_hash);
 perform pg_advisory_xact_lock(hashtextextended('attempt:'||(actor->>'id')||':'||p_topic_id,0));today:=(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date;
 select *into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today for update;
 if x.state is distinct from 'dead'then
  if coalesce(x.count,0)>0 then raise exception 'EXAM_CONFLICT';end if;
  return jsonb_build_object('ok',true);
 end if;
 select e.*into es from public.exam_settings e join public.classes c on c.school_id=e.school_id where c.id=(actor->>'classId')::uuid;
 if public.exam_effective((actor->>'classId')::uuid)then
  if es.action='close'then raise exception 'EXAM_CLOSED';end if;
  if es.action='lock'and(x.lock_until is null or clock_timestamp()<x.lock_until)then raise exception 'EXAM_LOCKED';end if;
 end if;
 update public.exam_state set count=0,state='run',lock_until=null,updated_at=clock_timestamp()where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.exam_student_redo(text,text)from public,anon,authenticated;
grant execute on function public.exam_student_redo(text,text)to service_role;
-- Keep the actual warning count if the teacher lowers the limit mid-attempt.
do $$declare src text;needle text:='countnow:=least(x.count+1,es.max_violations);';begin
 select pg_get_functiondef('public.exam_student_violation(text,uuid,uuid,text,text)'::regprocedure)into src;
 if position(needle in src)=0 then raise exception 'exam counter insertion point not found';end if;
 execute replace(src,needle,'countnow:=x.count+1;');
end$$;
commit;
