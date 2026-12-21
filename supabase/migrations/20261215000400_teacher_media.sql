insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ic3-quiz-media','ic3-quiz-media',false,5242880,array['image/png','image/jpeg','image/webp','image/gif'])
on conflict(id) do update set public=false;

create function public.teacher_media_path_exists(p_path text)
returns boolean language sql security definer set search_path='' as $$
 select p_path is not null
  and p_path ~ '^teacher/[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}/[0-9a-fA-F]{64}$'
  and exists(select 1 from storage.objects where bucket_id='ic3-quiz-media' and name=p_path)
$$;

create function public.teacher_media_allowed(p_actor_id uuid,p_path text)
returns boolean language sql security definer set search_path='' as $$
 select p_actor_id is not null and public.teacher_media_path_exists(p_path) and (
  (exists(select 1 from public.users u where u.id=p_actor_id) and (
   p_path like 'teacher/'||p_actor_id::text||'/%'
   or exists(
    select 1 from public.questions q join public.topics t on t.id=q.topic_id
    where (q.image=p_path or exists(
     select 1 from jsonb_array_elements(coalesce(q.options,'[]'::jsonb)) o
     where o->>'image'=p_path
    )) and (t.kind='shared' or t.owner_id=p_actor_id)
   )
  ))
  or (exists(select 1 from public.students s where s.id=p_actor_id) and exists(
   select 1 from public.attempts a join public.topic_versions v on v.id=a.version_id
   where a.student_id=p_actor_id
    and ((a.status='active' and a.expires_at>now()) or
         (a.status='done' and a.day=(now() at time zone 'Asia/Ho_Chi_Minh')::date))
    and exists(
     select 1 from jsonb_array_elements(coalesce(v.question_snapshot->'questions','[]'::jsonb)) q
     where q->>'image'=p_path or exists(
      select 1 from jsonb_array_elements(coalesce(q->'options','[]'::jsonb)) o
      where o->>'image'=p_path
     )
    )
  ))
 )
$$;

create function public.teacher_media_validate_question()
returns trigger language plpgsql security definer set search_path='' as $$
declare topic_kind text;topic_owner uuid;option jsonb;
begin
 select kind,owner_id into topic_kind,topic_owner from public.topics where id=new.topic_id;
 if not found then raise exception 'NOT_FOUND';end if;
 if jsonb_typeof(new.options) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 if new.image is not null and not (
  public.teacher_media_path_exists(new.image) and
  (topic_kind='shared' or public.teacher_media_allowed(topic_owner,new.image))
 ) then raise exception 'INVALID_INPUT';end if;
 for option in select value from jsonb_array_elements(new.options) loop
  if option->>'image' is not null and not (
   public.teacher_media_path_exists(option->>'image') and
   (topic_kind='shared' or public.teacher_media_allowed(topic_owner,option->>'image'))
  ) then raise exception 'INVALID_INPUT';end if;
 end loop;
 return new;
end$$;

create trigger teacher_media_validate_question_before_write
before insert or update of image,options,topic_id on public.questions
for each row execute function public.teacher_media_validate_question();

create or replace function public.assignment_topic_ready(p_topic_id text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare q public.questions;o jsonb;r jsonb;answer jsonb;has_points boolean:=false;count_q integer:=0;
begin
 if not exists(select 1 from public.topics where id=p_topic_id and ready) then return false;end if;
 for q in select * from public.questions where topic_id=p_topic_id loop
  count_q:=count_q+1;
  if btrim(coalesce(q.body,''))='' or q.qtype='hot' or jsonb_typeof(q.options) is distinct from 'array'
    or jsonb_array_length(q.options)=0 then return false;end if;
  if q.image is not null and not public.teacher_media_path_exists(q.image) then return false;end if;
  for o in select value from jsonb_array_elements(q.options) loop
   if jsonb_typeof(o->'text') is distinct from 'string' or btrim(o->>'text')=''
    or (o->>'image' is not null and not public.teacher_media_path_exists(o->>'image')) then return false;end if;
  end loop;
  if q.qtype='grid' then
   if jsonb_typeof(q.rows) is distinct from 'array' or jsonb_array_length(q.rows)=0 then return false;end if;
   for r in select value from jsonb_array_elements(q.rows) loop
    if jsonb_typeof(r->'text') is distinct from 'string' or btrim(r->>'text')=''
     or jsonb_typeof(r->'correct') is distinct from 'string' or jsonb_typeof(r->'points') is distinct from 'number'
     or (r->>'points')::numeric<=0
     or (select count(*) from jsonb_array_elements(q.options) opt where opt->>'text'=r->>'correct')<>1 then return false;end if;
    has_points:=true;
   end loop;
  else
   if q.qtype not in('mc','cb') or jsonb_typeof(q.answer) is distinct from 'array'
    or jsonb_array_length(q.answer)=0 or (q.qtype='mc' and jsonb_array_length(q.answer)<>1)
    or (select count(distinct value) from jsonb_array_elements(q.answer))<>jsonb_array_length(q.answer) then return false;end if;
   for answer in select value from jsonb_array_elements(q.answer) loop
    if jsonb_typeof(answer)<>'number' or answer::text !~ '^[0-9]+$'
     or (answer::text)::numeric>=jsonb_array_length(q.options) then return false;end if;
   end loop;
   if q.points>0 then has_points:=true;end if;
  end if;
 end loop;
 return count_q>0 and has_points;
end$$;

create or replace function public.student_review(p_token_hash text,p_attempt_id uuid)returns jsonb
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
 return jsonb_build_object('attemptId',x.id,'versionId',x.version_id,'day',s.day,'seed',x.seed,'snapshot',snapshot,'answers',s.answers,'detail',s.detail,'result',public.student_submission_result(x.id));
end$$;

revoke all on function public.teacher_media_path_exists(text),public.teacher_media_allowed(uuid,text),
 public.teacher_media_validate_question(),public.assignment_topic_ready(text),public.student_review(text,uuid) from public,anon,authenticated;
grant execute on function public.teacher_media_path_exists(text),public.teacher_media_allowed(uuid,text),
 public.assignment_topic_ready(text),public.student_review(text,uuid) to service_role;
