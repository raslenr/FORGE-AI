-- Monthly plan quotas reset each calendar month, including annual subscriptions.
-- Stale in-flight reservations are failed on the next reservation attempt so they cannot hold quota forever.
create or replace function public.reserve_ai_job(
  p_business_id uuid,
  p_requested_by uuid,
  p_job_type text,
  p_quota_key text,
  p_quota_quantity numeric,
  p_idempotency_key text,
  p_provider text,
  p_model text,
  p_estimated_cost_tnd numeric,
  p_request_payload jsonb,
  p_allow_dev_bypass boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job_id uuid;
  v_plan_id text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_entitlements jsonb;
  v_limit numeric;
  v_used numeric;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'AI job reservation is server-only' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.business_memberships m
    where m.business_id = p_business_id and m.user_id = p_requested_by
  ) then
    raise exception 'Workspace membership could not be verified' using errcode = '42501';
  end if;

  if p_job_type not in ('text','research','image','video','voice','audio','campaign','report') then
    raise exception 'Unsupported AI job type';
  end if;
  if p_quota_key is not null and p_quota_key not in ('posts','video_seconds') then
    raise exception 'Unsupported plan quota';
  end if;
  if p_quota_key is not null and coalesce(p_quota_quantity,0) <= 0 then
    raise exception 'Quota reservation quantity must be positive';
  end if;
  if length(coalesce(p_idempotency_key,'')) < 8 then
    raise exception 'A valid idempotency key is required';
  end if;

  update public.ai_jobs
  set status='failed',
      error_code='stale_job_timeout',
      error_message='The AI job exceeded its 30-minute execution lease; its quota reservation was released.',
      completed_at=now(),
      output_quantity=0
  where business_id=p_business_id
    and status in ('queued','running')
    and coalesce(started_at,created_at)<now()-interval '30 minutes';

  select j.id into v_job_id
  from public.ai_jobs j
  where j.business_id = p_business_id and j.idempotency_key = p_idempotency_key;
  if v_job_id is not null then
    return v_job_id;
  end if;

  select s.plan_id, s.current_period_end
    into v_plan_id, v_period_end
  from public.subscriptions s
  where s.business_id = p_business_id
    and s.status in ('active','trialing')
    and (s.current_period_end is null or s.current_period_end > now())
  order by s.created_at desc
  limit 1
  for update;

  if v_plan_id is null then
    if not coalesce(p_allow_dev_bypass,false) then
      raise exception 'An active 1click subscription is required for AI generation' using errcode = '42501';
    end if;
    v_period_start := date_trunc('month', now());
  else
    select sp.entitlements into v_entitlements
    from public.subscription_plans sp
    where sp.id = v_plan_id and sp.active = true;
    if v_entitlements is null then
      raise exception 'The subscribed plan is unavailable or inactive';
    end if;

    -- The included allowances are monthly even when the customer pays annually.
    v_period_start := date_trunc('month', now());

    if p_quota_key = 'posts' then
      v_limit := coalesce((v_entitlements->>'posts_monthly')::numeric, 0);
    elsif p_quota_key = 'video_seconds' then
      v_limit := coalesce((v_entitlements->>'video_seconds_monthly')::numeric, 0);
    end if;

    if p_quota_key is not null then
      select coalesce(sum(
        case when j.status = 'succeeded' then j.output_quantity else j.quota_quantity end
      ),0)
      into v_used
      from public.ai_jobs j
      where j.business_id = p_business_id
        and j.quota_key = p_quota_key
        and j.quota_period_start = v_period_start
        and j.status in ('queued','running','succeeded');

      if coalesce(v_used,0) + p_quota_quantity > coalesce(v_limit,0) then
        raise exception 'Monthly % quota exceeded (% of % already reserved or used)', p_quota_key, coalesce(v_used,0), coalesce(v_limit,0)
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  insert into public.ai_jobs (
    business_id, requested_by, job_type, status, provider, model,
    request_payload, idempotency_key, estimated_cost_tnd,
    quota_key, quota_quantity, quota_period_start
  ) values (
    p_business_id, p_requested_by, p_job_type, 'queued', p_provider, p_model,
    coalesce(p_request_payload,'{}'::jsonb), p_idempotency_key,
    greatest(coalesce(p_estimated_cost_tnd,0),0),
    p_quota_key, greatest(coalesce(p_quota_quantity,0),0), v_period_start
  )
  on conflict (business_id, idempotency_key) do nothing
  returning id into v_job_id;

  if v_job_id is null then
    select j.id into v_job_id from public.ai_jobs j
    where j.business_id = p_business_id and j.idempotency_key = p_idempotency_key;
  end if;
  return v_job_id;
end;
$function$;
