-- Exact platform metrics for the Admin Command Center; server-only execution.
create or replace function public.admin_metrics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Platform metrics are server-only' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'customers',(select count(*) from public.businesses),
    'missions',(select count(*) from public.workspace_records where record_type='missions'),
    'contentAssets',(select count(*) from public.workspace_records where record_type='content'),
    'reports',(select count(*) from public.workspace_records where record_type='reports'),
    'activeSubscriptions',(
      select count(*) from public.subscriptions s
      where s.status='active' and (s.current_period_end is null or s.current_period_end>now())
    ),
    'mrrTnd',coalesce((
      select sum(case when s.billing_interval='annual' then sp.annual_price_tnd/12 else sp.monthly_price_tnd end)
      from public.subscriptions s
      join public.subscription_plans sp on sp.id=s.plan_id
      where s.status='active' and (s.current_period_end is null or s.current_period_end>now())
    ),0),
    'revenueTnd',coalesce((
      select sum(p.amount_tnd) from public.payments p where p.status='succeeded'
    ),0)
  );
end;
$function$;

revoke all on function public.admin_metrics() from public, anon, authenticated;
grant execute on function public.admin_metrics() to service_role;
