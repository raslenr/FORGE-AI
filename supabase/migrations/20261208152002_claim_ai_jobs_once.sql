-- Prevent duplicate workers from executing the same reserved AI job.
create or replace function public.claim_ai_job(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_claimed boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'AI job execution is server-only' using errcode = '42501';
  end if;

  update public.ai_jobs
  set status='running',started_at=coalesce(started_at,now())
  where id=p_job_id and status='queued';
  v_claimed := found;
  return v_claimed;
end;
$function$;

revoke all on function public.claim_ai_job(uuid) from public, anon, authenticated;
grant execute on function public.claim_ai_job(uuid) to service_role;
