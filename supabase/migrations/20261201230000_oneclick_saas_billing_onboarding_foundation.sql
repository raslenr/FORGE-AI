-- 1click SaaS billing and onboarding foundation.
-- Existing businesses, subscriptions, payments, and plan prices are preserved.

create unique index if not exists business_memberships_business_user_uidx
  on public.business_memberships (business_id, user_id);

create or replace function private.provision_business_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is not null
     and new.owner_user_id <> (select auth.uid()) then
    raise exception 'Business owner must be the authenticated user'
      using errcode = '42501';
  end if;

  insert into public.business_memberships (business_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner')
  on conflict (business_id, user_id) do nothing;

  insert into public.workspace_profiles (business_id, profile, brand)
  values (new.id, '{}'::jsonb, '{}'::jsonb)
  on conflict (business_id) do nothing;

  return new;
end;
$function$;

revoke all on function private.provision_business_workspace() from public, anon, authenticated;
drop trigger if exists provision_business_workspace_after_insert on public.businesses;
create trigger provision_business_workspace_after_insert
  after insert on public.businesses
  for each row execute function private.provision_business_workspace();

alter table public.subscription_plans
  add column if not exists entitlements jsonb not null default '{}'::jsonb;

alter table public.subscriptions
  add column if not exists provider text,
  add column if not exists provider_subscription_id text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create unique index if not exists subscriptions_provider_reference_uidx
  on public.subscriptions (provider, provider_subscription_id)
  where provider is not null and provider_subscription_id is not null;

alter table public.payments
  add column if not exists provider_event_id text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create unique index if not exists payments_provider_event_uidx
  on public.payments (provider, provider_event_id)
  where provider is not null and provider_event_id is not null;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  payment_id uuid references public.payments(id) on delete set null,
  invoice_number text not null unique,
  status text not null default 'open'
    check (status in ('draft','open','paid','void','uncollectible')),
  currency text not null default 'TND' check (currency = 'TND'),
  subtotal_tnd numeric(12,3) not null default 0 check (subtotal_tnd >= 0),
  tax_tnd numeric(12,3) not null default 0 check (tax_tnd >= 0),
  total_tnd numeric(12,3) not null default 0 check (total_tnd >= 0),
  provider text,
  provider_invoice_id text,
  hosted_invoice_url text,
  pdf_url text,
  issued_at timestamptz not null default now(),
  due_at timestamptz,
  paid_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists invoices_provider_reference_uidx
  on public.invoices (provider, provider_invoice_id)
  where provider is not null and provider_invoice_id is not null;
create index if not exists invoices_business_created_idx
  on public.invoices (business_id, created_at desc);

alter table public.invoices enable row level security;
drop policy if exists "business members read invoices" on public.invoices;
create policy "business members read invoices"
  on public.invoices for select to authenticated
  using (private.is_platform_admin() or private.is_business_member(business_id));

revoke all on public.invoices from anon, authenticated;
grant select on public.invoices to authenticated;
grant all on public.invoices to service_role;

create table if not exists public.billing_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'received'
    check (status in ('received','processing','processed','failed','ignored')),
  attempts integer not null default 0 check (attempts >= 0),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  last_error text,
  unique (provider, provider_event_id)
);

alter table public.billing_webhook_events enable row level security;
revoke all on public.billing_webhook_events from public, anon, authenticated;
grant all on public.billing_webhook_events to service_role;

revoke insert, update, delete on public.subscriptions from anon, authenticated;
revoke insert, update, delete on public.payments from anon, authenticated;
revoke insert, update, delete on public.usage_events from anon, authenticated;
grant select on public.subscriptions, public.payments, public.usage_events to authenticated;
grant all on public.subscriptions, public.payments, public.usage_events to service_role;

grant usage on schema public to authenticated, service_role;
