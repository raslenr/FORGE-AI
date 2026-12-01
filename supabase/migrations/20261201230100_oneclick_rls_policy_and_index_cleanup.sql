drop index if exists public.business_memberships_business_user_uidx;

drop policy if exists "workspace admins manage profiles" on public.workspace_profiles;
drop policy if exists "workspace members read profiles" on public.workspace_profiles;

create policy "workspace members read profiles"
  on public.workspace_profiles for select to authenticated
  using (private.is_business_member(business_id));

create policy "workspace admins insert profiles"
  on public.workspace_profiles for insert to authenticated
  with check (private.is_business_admin(business_id));

create policy "workspace admins update profiles"
  on public.workspace_profiles for update to authenticated
  using (private.is_business_admin(business_id))
  with check (private.is_business_admin(business_id));

create policy "workspace admins delete profiles"
  on public.workspace_profiles for delete to authenticated
  using (private.is_business_admin(business_id));
