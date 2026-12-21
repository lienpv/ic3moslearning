-- Accepted submissions are reviewed only by their owner, in the same school day.
create function public.student_review(p_token_hash text,p_attempt_id uuid)returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;s public.submissions;x public.attempts;snapshot jsonb;begin
 a:=public.student_actor(p_token_hash);
 select * into s from public.submissions where attempt_id=p_attempt_id;
 if s.id is null then raise exception 'NOT_FOUND';end if;
 if s.student_id<>(a->>'id')::uuid or s.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if s.day<>(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date then raise exception 'NOT_FOUND';end if;
 select * into x from public.attempts where id=s.attempt_id and student_id=s.student_id and class_id=s.class_id and version_id=s.version_id and status='done';
 if x.id is null then raise exception 'NOT_FOUND';end if;
 select question_snapshot into snapshot from public.topic_versions where id=s.version_id;
 if snapshot is null then raise exception 'NOT_FOUND';end if;
 return jsonb_build_object('attemptId',x.id,'day',s.day,'seed',x.seed,'snapshot',snapshot,'answers',s.answers,'detail',s.detail,'result',public.student_submission_result(x.id));
end$$;
revoke all on function public.student_review(text,uuid)from public,anon,authenticated;
grant execute on function public.student_review(text,uuid)to service_role;
