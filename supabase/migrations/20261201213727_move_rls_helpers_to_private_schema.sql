CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_business_admin(target_business uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.business_memberships
    WHERE business_id = target_business
      AND user_id = (SELECT auth.uid())
      AND role IN ('owner', 'admin')
  );
$function$;

CREATE OR REPLACE FUNCTION private.is_business_member(target_business uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.business_memberships
    WHERE business_id = target_business
      AND user_id = (SELECT auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_admins
    WHERE user_id = (SELECT auth.uid())
  );
$function$;

REVOKE ALL ON FUNCTION private.is_business_admin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_business_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_business_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_business_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated, service_role;

ALTER POLICY "members and platform admin read memberships" ON public.business_memberships
USING (private.is_platform_admin() OR user_id = (SELECT auth.uid()) OR private.is_business_admin(business_id));
ALTER POLICY "business admins update business" ON public.businesses
USING (private.is_platform_admin() OR private.is_business_admin(id))
WITH CHECK (private.is_platform_admin() OR private.is_business_admin(id));
ALTER POLICY "members and platform admin read businesses" ON public.businesses
USING (private.is_platform_admin() OR private.is_business_member(id));
ALTER POLICY "platform admin manages expenses" ON public.expenses
USING (private.is_platform_admin()) WITH CHECK (private.is_platform_admin());
ALTER POLICY "business members read payments" ON public.payments
USING (private.is_platform_admin() OR private.is_business_member(business_id));
ALTER POLICY "read active plans" ON public.subscription_plans
USING ((active = true) OR private.is_platform_admin());
ALTER POLICY "business members read subscriptions" ON public.subscriptions
USING (private.is_platform_admin() OR private.is_business_member(business_id));
ALTER POLICY "business members read usage" ON public.usage_events
USING (private.is_platform_admin() OR private.is_business_member(business_id));

DROP FUNCTION public.is_business_admin(uuid);
DROP FUNCTION public.is_business_member(uuid);
DROP FUNCTION public.is_platform_admin();
