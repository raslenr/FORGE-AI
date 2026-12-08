-- 1click AI generation, credit accounting, assets and approval foundation.
-- Review-only until tested against a non-production Supabase database.
-- Existing workspace, billing and usage tables are reused; no existing data is dropped.

create table if not exists public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  job_type text not null check (job_type in ('text','research','image','video','voice','audio','campaign','report')),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  provider text,
  model text,
  request_payload jsonb not null default '{}'::jsonb,
  result_payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  estimated_cost_tnd numeric(12,6) not null default 0 check (estimated_cost_tnd >= 0),
  actual_cost_tnd numeric(12,6) check (actual_cost_tnd is null or actual_cost_tnd >= 0),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  unique (business_id, idempotency_key)
);

create index if not exists ai_jobs_business_created_idx
  on public.ai_jobs (business_id, created_at desc);
create index if not exists ai_jobs_status_created_idx
  on public.ai_jobs (status, created_at)
  where status in ('queued','running');

create table if not exists public.ai_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  ai_job_id uuid references public.ai_jobs(id) on delete set null,
  provider text not null,
  model text not null,
  unit text not null check (unit in ('request','image','megapixel','second','character','token','minute')),
  quantity numeric(14,6) not null check (quantity >= 0),
  provider_cost_usd numeric(14,6) check (provider_cost_usd is null or provider_cost_usd >= 0),
  fx_rate_tnd_per_usd numeric(12,6) check (fx_rate_tnd_per_usd is null or fx_rate_tnd_per_usd > 0),
  provider_cost_tnd numeric(14,6) not null check (provider_cost_tnd >= 0),
  customer_credits integer not null default 0 check (customer_credits >= 0),
  settlement_status text not null default 'estimated' check (settlement_status in ('estimated','settled','released','adjusted')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_ledger_business_created_idx
  on public.ai_usage_ledger (business_id, created_at desc);
create index if not exists ai_usage_ledger_job_idx
  on public.ai_usage_ledger (ai_job_id);

create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('grant','purchase','reserve','capture','release','refund','adjustment')),
  credits integer not null check (credits > 0),
  reference_type text,
  reference_id uuid,
  idempotency_key text not null,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (business_id, idempotency_key)
);

create index if not exists credit_transactions_business_created_idx
  on public.credit_transactions (business_id, created_at desc);

create table if not exists public.generated_assets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  ai_job_id uuid references public.ai_jobs(id) on delete set null,
  asset_type text not null check (asset_type in ('image','video','audio','document')),
  storage_bucket text not null default 'workspace-assets',
  storage_path text not null,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  prompt text,
  provider text,
  model text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);

create index if not exists generated_assets_business_created_idx
  on public.generated_assets (business_id, created_at desc);

create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  decision_by uuid references auth.users(id) on delete set null,
  subject_type text not null check (subject_type in ('content','calendar_item','campaign','generation','website_change')),
  subject_id uuid,
  action_type text not null check (action_type in ('publish','schedule','ad_spend','campaign_launch','premium_generation','account_change')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled','expired')),
  requested_payload jsonb not null default '{}'::jsonb,
  decision_note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz
);

create index if not exists approval_requests_business_status_idx
  on public.approval_requests (business_id, status, requested_at desc);

create table if not exists public.publishing_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  approval_request_id uuid not null references public.approval_requests(id) on delete restrict,
  channel text not null,
  status text not null default 'draft' check (status in ('draft','queued','scheduled','publishing','published','failed','cancelled')),
  payload jsonb not null default '{}'::jsonb,
  scheduled_at timestamptz,
  published_at timestamptz,
  external_reference text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists publishing_jobs_business_schedule_idx
  on public.publishing_jobs (business_id, scheduled_at)
  where status in ('queued','scheduled');

-- A publishing job cannot enter an executable state unless the linked approval
-- is approved for a publish/schedule/campaign-launch action in the same workspace.
create or replace function private.enforce_1click_publishing_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  approval_status text;
  approval_action text;
  approval_business_id uuid;
begin
  if new.status in ('queued','scheduled','publishing','published') then
    select a.status, a.action_type, a.business_id
      into approval_status, approval_action, approval_business_id
      from public.approval_requests a
      where a.id = new.approval_request_id;

    if approval_status is distinct from 'approved'
       or approval_action is null
       or approval_action not in ('publish','schedule','campaign_launch')
       or approval_business_id is distinct from new.business_id then
      raise exception 'Publishing requires an approved matching customer approval request'
        using errcode = '42501';
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$function$;

revoke all on function private.enforce_1click_publishing_approval() from public, anon, authenticated;
drop trigger if exists enforce_1click_publishing_approval on public.publishing_jobs;
create trigger enforce_1click_publishing_approval
before insert or update of status, approval_request_id, business_id
on public.publishing_jobs
for each row execute function private.enforce_1click_publishing_approval();

-- Tenant read policies. All writes are server-side after authentication and
-- workspace-membership checks; the service role is never exposed to clients.
do $policies$
declare
  table_name text;
begin
  foreach table_name in array array[
    'ai_jobs','ai_usage_ledger','credit_transactions',
    'generated_assets','approval_requests','publishing_jobs'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || ' workspace read', table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.is_platform_admin() or private.is_business_member(business_id))',
      table_name || ' workspace read', table_name
    );
  end loop;
end;
$policies$;

comment on table public.ai_jobs is 'Server-managed AI job queue; idempotent per business workspace.';
comment on table public.ai_usage_ledger is 'Append-oriented ledger of provider costs and customer credit consumption.';
comment on table public.credit_transactions is 'Idempotent credit ledger; balance is derived from transactions.';
comment on table public.generated_assets is 'Private workspace asset metadata; file access must verify workspace membership.';
comment on table public.approval_requests is 'Customer approval decisions for publishing, spending and premium actions.';
comment on table public.publishing_jobs is 'Publishing queue guarded by an approved matching approval request.';


-- Configure the user's approved Tunisia master-plan catalog.
-- Preserve existing identifiers: starter -> Basic, growth -> Pro, pro -> Ultra.
-- Annual price is stored at 12x monthly because no annual discount is specified for launch.
update public.subscription_plans
set name = 'Basic',
    monthly_price_tnd = 249,
    annual_price_tnd = 2988,
    entitlements = jsonb_build_object(
      'tier','basic','workspaces',1,'social_channels',1,'social_accounts',1,
      'posts_monthly',12,'content_drafts_monthly',12,'scheduled_posts',12,
      'video_seconds_monthly',10,'all_eight_agents',true,
      'monthly_direct_cost_target_tnd',35,
      'included_video_tier','economy','premium_video_requires_confirmation',true
    ),
    active = true
where id = 'starter';

update public.subscription_plans
set name = 'Pro',
    monthly_price_tnd = 499,
    annual_price_tnd = 5988,
    entitlements = jsonb_build_object(
      'tier','pro','workspaces',1,'social_channels',2,'social_accounts',2,
      'posts_monthly',20,'content_drafts_monthly',20,'scheduled_posts',20,
      'video_seconds_monthly',24,'all_eight_agents',true,
      'monthly_direct_cost_target_tnd',70,
      'competitor_research',true,'brand_consistency',true,'campaign_planning',true,
      'included_video_tier','economy','premium_video_requires_confirmation',true
    ),
    active = true
where id = 'growth';

update public.subscription_plans
set name = 'Ultra',
    monthly_price_tnd = 899,
    annual_price_tnd = 10788,
    entitlements = jsonb_build_object(
      'tier','ultra','workspaces',1,'social_channels',3,'social_accounts',3,
      'posts_monthly',30,'content_drafts_monthly',30,'scheduled_posts',30,
      'video_seconds_monthly',48,'all_eight_agents',true,
      'monthly_direct_cost_target_tnd',140,
      'seo_content_planning',true,'advanced_analytics',true,
      'priority_generation',true,'advanced_campaign_drafts',true,
      'included_video_tier','economy','premium_video_requires_confirmation',true
    ),
    active = true
where id = 'pro';
