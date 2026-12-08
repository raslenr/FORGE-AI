CREATE TABLE IF NOT EXISTS public.workspace_profiles (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  brand jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN ('missions','content','calendar','campaigns','analytics','reports','approvals')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_records_business_type_created_idx
  ON public.workspace_records (business_id, record_type, created_at DESC);

ALTER TABLE public.workspace_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.workspace_profiles, public.workspace_records FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_profiles, public.workspace_records TO authenticated;
GRANT ALL ON public.workspace_profiles, public.workspace_records TO service_role;

DROP POLICY IF EXISTS "workspace members read profiles" ON public.workspace_profiles;
CREATE POLICY "workspace members read profiles" ON public.workspace_profiles
FOR SELECT TO authenticated USING (private.is_business_member(business_id));

DROP POLICY IF EXISTS "workspace admins manage profiles" ON public.workspace_profiles;
CREATE POLICY "workspace admins manage profiles" ON public.workspace_profiles
FOR ALL TO authenticated USING (private.is_business_admin(business_id))
WITH CHECK (private.is_business_admin(business_id));

DROP POLICY IF EXISTS "workspace members read records" ON public.workspace_records;
CREATE POLICY "workspace members read records" ON public.workspace_records
FOR SELECT TO authenticated USING (private.is_business_member(business_id));

DROP POLICY IF EXISTS "workspace members create records" ON public.workspace_records;
CREATE POLICY "workspace members create records" ON public.workspace_records
FOR INSERT TO authenticated WITH CHECK (private.is_business_member(business_id));

DROP POLICY IF EXISTS "workspace members update records" ON public.workspace_records;
CREATE POLICY "workspace members update records" ON public.workspace_records
FOR UPDATE TO authenticated USING (private.is_business_member(business_id))
WITH CHECK (private.is_business_member(business_id));

DROP POLICY IF EXISTS "workspace admins delete records" ON public.workspace_records;
CREATE POLICY "workspace admins delete records" ON public.workspace_records
FOR DELETE TO authenticated USING (private.is_business_admin(business_id));
