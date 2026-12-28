create function public.teacher_quiz_context(p_token_hash text,p_topic_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;u public.users;t public.topics;s jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 select * into u from public.users where id=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id;if t.id is null then raise exception 'NOT_FOUND';end if;
 if (t.kind='shared' and u.role<>'admin') or (t.kind='teacher' and t.owner_id<>u.id) then raise exception 'FORBIDDEN';end if;
 s:=public.quiz_snapshot(t.id);return jsonb_build_object('snapshot',s,'hash',encode(sha256(convert_to(s::text,'UTF8')),'hex'),'ready',t.ready);
end$$;
create function public.teacher_quiz_ready(p_token_hash text,p_topic_id text,p_expected_hash text,p_ready boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;c jsonb;sid uuid;begin
 perform 1 from public.topics where id=p_topic_id for update;
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 perform 1 from public.users where id=(a->>'id')::uuid for share;
 perform 1 from public.app_sessions where token_hash=p_token_hash for share;
 c:=public.teacher_quiz_context(p_token_hash,p_topic_id);
 if c->>'hash' is distinct from p_expected_hash then raise exception 'CONFLICT';end if;
 if p_ready is null then raise exception 'INVALID_INPUT';end if;
 select school_id into sid from public.users where id=(a->>'id')::uuid;
 update public.topics set ready=p_ready where id=p_topic_id;
 insert into public.resource_revisions(school_id,resource_key) values(sid,'topics') on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 return jsonb_build_object('ready',p_ready);
end$$;
revoke all on function public.teacher_quiz_context(text,text),public.teacher_quiz_ready(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.teacher_quiz_context(text,text),public.teacher_quiz_ready(text,text,text,boolean) to service_role;

-- A 204 must mean this exact sequence was accepted, rather than silently ignoring another device's stale draft.
create or replace function public.student_draft(p_token_hash text,p_attempt_id uuid,p_topic_id text,p_answers jsonb,p_seq bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb;x public.attempts;d public.drafts;begin
 a:=public.student_actor(p_token_hash);select * into x from public.attempts where id=p_attempt_id for update;
 a:=public.student_lock_actor(p_token_hash);
 if x.id is null then raise exception 'NOT_FOUND';end if;if x.student_id<>(a->>'id')::uuid or x.class_id<>(a->>'classId')::uuid then raise exception 'FORBIDDEN';end if;
 if x.topic_id<>p_topic_id then raise exception 'INVALID_INPUT';end if;
 if x.status<>'active' then if x.status='expired' then return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;raise exception 'ATTEMPT_CANCELLED';end if;
 if clock_timestamp()>=x.expires_at then update public.attempts set status='expired' where id=x.id;return jsonb_build_object('error','ATTEMPT_EXPIRED');end if;
 if jsonb_typeof(p_answers) is distinct from 'object' or p_seq is null or p_seq<0 then raise exception 'INVALID_INPUT';end if;
 select * into d from public.drafts where attempt_id=x.id for update;if d.attempt_id is null then raise exception 'NOT_FOUND';end if;
 if p_seq<d.seq or (p_seq=d.seq and p_answers is distinct from d.answers) then raise exception 'CONFLICT';end if;
 update public.drafts set answers=p_answers,seq=p_seq,updated_at=clock_timestamp() where attempt_id=x.id and seq<p_seq;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.student_draft(text,uuid,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.student_draft(text,uuid,text,jsonb,bigint) to service_role;
