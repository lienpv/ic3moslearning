create or replace function public.ascii_fold(p_text text)
returns text language sql immutable set search_path='' as $$
select lower(
 translate(
  normalize(coalesce(p_text,''),NFC),
  'ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴàáạảãâầấậẩẫăằắặẳẵÈÉẸẺẼÊỀẾỆỂỄèéẹẻẽêềếệểễÌÍỊỈĨìíịỉĩÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠòóọỏõôồốộổỗơờớợởỡÙÚỤỦŨƯỪỨỰỬỮùúụủũưừứựửữỲÝỴỶỸỳýỵỷỹĐđ',
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeiiiiiiiiiiioooooooooooooooooooooooouuuuuuuuuuuuuuuuyyyyyyddd'
 )
)$$;

create function public.teacher_results_source(p_token_hash text,p_day date,p_class_id uuid,p_task text,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;row record;rows jsonb:='[]';begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(actor->>'id')::uuid;
 if p_day is null then raise exception 'INVALID_INPUT';end if;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 for row in
  select s.id student_id,s.full_name,c.id class_id,c.name class_name,t.id topic_id,t.chude,t.test,
   coalesce(jsonb_agg(jsonb_build_object(
    'id',sub.attempt_id,'score',sub.score,'passed',sub.passed,'at',sub.submitted_at,'taskNo',sub.task_no)
    order by sub.submitted_at) filter(where sub.id is not null),'[]'::jsonb) attempts,
   coalesce((array_agg(sub.machine order by sub.submitted_at desc))[1],'') machine
  from public.students s
  join public.classes c on c.id=s.class_id
  join public.submissions sub on sub.student_id=s.id and sub.class_id=c.id and sub.day=p_day
  join public.topics t on t.id=sub.topic_id
  where c.teacher_id=uid and (p_class_id is null or c.id=p_class_id)
   and (p_task='all' or (p_task='none' and sub.task_no=0) or (p_task ~ '^[1-9][0-9]*$' and sub.task_no=p_task::int))
   and public.ascii_fold(s.full_name) like '%'||public.ascii_fold(coalesce(p_query,''))||'%'
  group by s.id,s.full_name,c.id,c.name,t.id,t.chude,t.test
  order by s.full_name,c.name,t.test
 loop
  rows:=rows||jsonb_build_array(jsonb_build_object(
   'studentId',row.student_id,'fullName',row.full_name,'className',row.class_name,'machine',row.machine,
   'topic',jsonb_build_object('id',row.topic_id,'chude',row.chude,'test',row.test),'attempts',row.attempts));
 end loop;
 return jsonb_build_object('rows',rows);
end$$;

create function public.teacher_result_reports(p_token_hash text,p_day date,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;row record;classes jsonb:='[]';begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(actor->>'id')::uuid;if p_day is null then raise exception 'INVALID_INPUT';end if;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 for row in
  select c.id,c.name,
   coalesce(jsonb_agg(jsonb_build_object(
    'fullName',st.full_name,'machine',tr.machine,'tasks',(
     select jsonb_agg(distinct tr2.task_no order by tr2.task_no)
     from public.task_reports tr2 where tr2.class_id=c.id and tr2.day=p_day and tr2.student_id=st.id
    ),'at',(select max(tr2.reported_at) from public.task_reports tr2 where tr2.class_id=c.id and tr2.day=p_day and tr2.student_id=st.id)
   ) order by st.full_name),'[]'::jsonb) students
  from public.classes c
  join public.task_reports tr on tr.class_id=c.id and tr.day=p_day
  join public.students st on st.id=tr.student_id
  where c.teacher_id=uid and (p_class_id is null or c.id=p_class_id)
  group by c.id,c.name
  order by c.name
 loop
  classes:=classes||jsonb_build_array(jsonb_build_object('className',row.name,'students',row.students));
 end loop;
 return jsonb_build_object('classes',classes);
end$$;

create function public.teacher_result_count(p_token_hash text,p_day date,p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_class_id is null or p_day is null then raise exception 'INVALID_INPUT';end if;
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 return jsonb_build_object('count',(select count(*) from public.submissions s join public.classes c on c.id=s.class_id
  where s.day=p_day and s.class_id=p_class_id and c.teacher_id=(actor->>'id')::uuid));
end$$;

create function public.teacher_result_delete(p_token_hash text,p_day date,p_class_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb;deleted integer;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_class_id is null or p_day is null then raise exception 'INVALID_INPUT';end if;
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 delete from public.submissions where day=p_day and class_id=p_class_id;
 get diagnostics deleted=row_count;
 return jsonb_build_object('deleted',deleted);
end$$;

create function public.teacher_dashboard_source(p_token_hash text,p_day date,p_class_id uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;from_day date;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(actor->>'id')::uuid;if p_day is null or p_days not in(7,14) then raise exception 'INVALID_INPUT';end if;
 if p_class_id is not null then perform public.teacher_can_manage_class(p_token_hash,p_class_id);end if;
 from_day:=p_day-(p_days-1);
 return jsonb_build_object(
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.classes c where c.teacher_id=uid and (p_class_id is null or c.id=p_class_id)),'[]'::jsonb),
  'topics',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'chude',t.chude,'test',t.test) order by t.test) from public.topics t where t.kind='shared' or t.owner_id=uid),'[]'::jsonb),
  'attempts',coalesce((select jsonb_agg(jsonb_build_object(
   'id',sub.attempt_id,'day',sub.day,'score',sub.score,'passed',sub.passed,'taskNo',sub.task_no,
   'topicId',sub.topic_id,'classId',sub.class_id,'submittedAt',sub.submitted_at) order by sub.submitted_at)
   from public.submissions sub join public.classes c on c.id=sub.class_id
   where c.teacher_id=uid and sub.day between from_day and p_day and (p_class_id is null or sub.class_id=p_class_id)),'[]'::jsonb),
  'revision',extract(epoch from clock_timestamp())::bigint);
end$$;

do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in('teacher_results_source','teacher_result_reports','teacher_result_count','teacher_result_delete','teacher_dashboard_source') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
