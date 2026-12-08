-- 1click: Supabase workspace asset storage and atomic AI quota controls.
-- Additive only: preserves existing customers, subscriptions, workspace data and plan IDs.

alter table public.ai_jobs
  add column if not exists quota_key text
    check (quota_key is null or quota_key in ('posts','video_seconds')),
  add column if not exists quota_quantity numeric(14,3) not null default 0
    check (quota_quantity >= 0),
  add column if not exists output_quantity numeric(14,3) not null default 0
    check (output_quantity >= 0),
  add column if not exists quota_period_start timestamptz;

alter table public.ai_usage_ledger
  add column if not exists idempotency_key text;

create unique index if not exists ai_usage_ledger_idempotency_uidx
  on public.ai_usage_ledger (business_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists ai_jobs_quota_period_idx
  on public.ai_jobs (business_id, quota_key, quota_period_start, status)
  where quota_key is not null;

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

  select j.id into v_job_id
  from public.ai_jobs j
  where j.business_id = p_business_id and j.idempotency_key = p_idempotency_key;
  if v_job_id is not null then
    return v_job_id;
  end if;

  select s.plan_id, s.current_period_start, s.current_period_end
    into v_plan_id, v_period_start, v_period_end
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

    v_period_start := coalesce(v_period_start, date_trunc('month', now()));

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

create or replace function public.finish_ai_job(
  p_job_id uuid,
  p_success boolean,
  p_result_payload jsonb default '{}'::jsonb,
  p_output_quantity numeric default 0,
  p_actual_cost_tnd numeric default null,
  p_provider text default null,
  p_model text default null,
  p_unit text default 'request',
  p_quantity numeric default 1,
  p_provider_cost_usd numeric default null,
  p_fx_rate_tnd_per_usd numeric default null,
  p_provider_cost_tnd numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job public.ai_jobs%rowtype;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'AI job settlement is server-only' using errcode = '42501';
  end if;

  select * into v_job from public.ai_jobs where id = p_job_id for update;
  if not found then
    raise exception 'AI job not found';
  end if;

  if v_job.status in ('succeeded','failed','cancelled') then
    return v_job.id;
  end if;

  if p_unit not in ('request','image','megapixel','second','character','token','minute') then
    raise exception 'Unsupported AI usage unit';
  end if;

  update public.ai_jobs
  set status = case when p_success then 'succeeded' else 'failed' end,
      result_payload = coalesce(p_result_payload,'{}'::jsonb),
      output_quantity = case when p_success then greatest(coalesce(p_output_quantity,0),0) else 0 end,
      actual_cost_tnd = p_actual_cost_tnd,
      provider = coalesce(p_provider,provider),
      model = coalesce(p_model,model),
      error_code = case when p_success then null else 'provider_failed' end,
      completed_at = now()
  where id = p_job_id;

  if p_provider_cost_tnd is not null then
    insert into public.ai_usage_ledger (
      business_id, ai_job_id, provider, model, unit, quantity,
      provider_cost_usd, fx_rate_tnd_per_usd, provider_cost_tnd,
      customer_credits, settlement_status, idempotency_key, metadata
    ) values (
      v_job.business_id, v_job.id, coalesce(p_provider,v_job.provider,'unknown'),
      coalesce(p_model,v_job.model,'unknown'), p_unit,
      greatest(coalesce(p_quantity,0),0), p_provider_cost_usd,
      p_fx_rate_tnd_per_usd, greatest(p_provider_cost_tnd,0),
      0, case when p_success then 'settled' else 'adjusted' end,
      v_job.id::text || ':settlement',
      jsonb_build_object('job_status',case when p_success then 'succeeded' else 'failed' end)
    )
    on conflict (business_id,idempotency_key) where idempotency_key is not null do nothing;
  end if;

  return p_job_id;
end;
$function$;

revoke all on function public.reserve_ai_job(uuid,uuid,text,text,numeric,text,text,text,numeric,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.reserve_ai_job(uuid,uuid,text,text,numeric,text,text,text,numeric,jsonb,boolean) to service_role;
revoke all on function public.finish_ai_job(uuid,boolean,jsonb,numeric,numeric,text,text,text,numeric,numeric,numeric,numeric) from public, anon, authenticated;
grant execute on function public.finish_ai_job(uuid,boolean,jsonb,numeric,numeric,text,text,text,numeric,numeric,numeric,numeric) to service_role;

-- Private generated-asset bucket; object paths are <business UUID>/<asset UUID>.png.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'workspace-assets','workspace-assets',false,52428800,
  array['image/png','image/jpeg','image/webp','video/mp4','audio/mpeg','audio/wav','application/pdf']
)
on conflict (id) do update
set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "1click workspace assets read" on storage.objects;
create policy "1click workspace assets read" on storage.objects
for select to authenticated
using (
  bucket_id='workspace-assets'
  and private.is_business_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "1click workspace assets upload" on storage.objects;
create policy "1click workspace assets upload" on storage.objects
for insert to authenticated
with check (
  bucket_id='workspace-assets'
  and private.is_business_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "1click workspace assets update" on storage.objects;
create policy "1click workspace assets update" on storage.objects
for update to authenticated
using (
  bucket_id='workspace-assets'
  and private.is_business_admin(((storage.foldername(name))[1])::uuid)
)
with check (
  bucket_id='workspace-assets'
  and private.is_business_admin(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "1click workspace assets delete" on storage.objects;
create policy "1click workspace assets delete" on storage.objects
for delete to authenticated
using (
  bucket_id='workspace-assets'
  and private.is_business_admin(((storage.foldername(name))[1])::uuid)
);

comment on column public.ai_jobs.quota_key is 'Plan quota key reserved atomically; failed jobs do not consume successful-output quota.';
comment on column public.ai_jobs.output_quantity is 'Successful output quantity charged to the plan quota only after completion.';
comment on bucket storage.buckets is 'Private workspace-scoped storage for 1click generated assets.';
