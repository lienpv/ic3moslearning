-- Auto-delete stale AI explanation cache and pending jobs whenever a question's content changes.
begin;

create or replace function public.ai_invalidate_on_question_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.question_content_hash(new) is distinct from public.question_content_hash(old) then
    delete from public.ai_explanations where question_id = new.id;
    delete from public.ai_jobs where question_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists ai_invalidate_question_cache on public.questions;
create trigger ai_invalidate_question_cache
  after update on public.questions
  for each row
  execute function public.ai_invalidate_on_question_change();

-- Clean up any existing stale cache entries whose hash no longer matches the question.
delete from public.ai_explanations e
using public.questions q
where q.id = e.question_id
  and e.version_hash is distinct from public.question_content_hash(q);

revoke all on function public.ai_invalidate_on_question_change() from public, anon, authenticated;
grant execute on function public.ai_invalidate_on_question_change() to service_role;

commit;
