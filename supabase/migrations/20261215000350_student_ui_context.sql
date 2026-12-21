create or replace function public.student_today(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$declare a jsonb;x public.assignments;item jsonb;tasks jsonb:='[]';items jsonb;history jsonb;today date:=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date;begin
 a:=public.student_actor(p_token_hash);
 for x in select * from public.assignments where class_id=(a->>'classId')::uuid and day=today order by task_no loop
  select coalesce(jsonb_agg(jsonb_build_object('topicId',i->>'topicId','chude',t.chude,'test',t.test,'times',(i->>'times')::integer,'thr',(i->>'thr')::integer,'done',least((i->>'times')::integer,(select count(*)from public.submissions s where s.student_id=(a->>'id')::uuid and s.class_id=x.class_id and s.day=today and s.task_no=x.task_no and s.topic_id=i->>'topicId'and s.passed is true)))order by n),'[]')into items from jsonb_array_elements(x.items)with ordinality e(i,n)join public.topics t on t.id=i->>'topicId';
  tasks:=tasks||jsonb_build_array(jsonb_build_object('no',x.task_no,'reported',exists(select 1 from public.task_reports r where r.class_id=x.class_id and r.student_id=(a->>'id')::uuid and r.day=today and r.task_no=x.task_no),'reportedAt',(select max(reported_at)from public.task_reports where class_id=x.class_id and day=today and task_no=x.task_no and student_id=(a->>'id')::uuid),'items',items));
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('attemptId',s.attempt_id,'topicId',s.topic_id,'chude',t.chude,'test',t.test,'score',s.score,'passed',s.passed,'submittedAt',s.submitted_at,'taskNo',s.task_no)order by s.submitted_at desc),'[]')into history from public.submissions s join public.topics t on t.id=s.topic_id where s.student_id=(a->>'id')::uuid and s.class_id=(a->>'classId')::uuid and s.day=today;
 return jsonb_build_object('className',(select name from public.classes where id=(a->>'classId')::uuid),'grade',(a->>'grade')::integer,'day',today,'tasks',tasks,'history',history,'topics',public.student_topics(p_token_hash));end$$;

revoke all on function public.student_today(text)from public,anon,authenticated;
grant execute on function public.student_today(text)to service_role;
