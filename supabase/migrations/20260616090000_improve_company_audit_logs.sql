CREATE TABLE IF NOT EXISTS public.company_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_email TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  target_name TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.company_audit_logs
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS user_email TEXT,
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS resource_type TEXT,
  ADD COLUMN IF NOT EXISTS resource_id TEXT,
  ADD COLUMN IF NOT EXISTS resource_label TEXT,
  ADD COLUMN IF NOT EXISTS route TEXT,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.company_audit_logs
  ALTER COLUMN resource_id TYPE TEXT USING resource_id::text;

UPDATE public.company_audit_logs
SET
  user_id = COALESCE(user_id, actor_user_id::uuid),
  user_email = COALESCE(user_email, actor_email),
  user_name = COALESCE(user_name, actor_name),
  resource_type = COALESCE(resource_type, target_type),
  resource_id = COALESCE(resource_id::text, target_id::text),
  resource_label = COALESCE(resource_label, target_name),
  metadata = CASE
    WHEN metadata IS NULL OR metadata = '{}'::jsonb THEN COALESCE(details, '{}'::jsonb)
    ELSE metadata
  END
WHERE user_id IS NULL
   OR user_email IS NULL
   OR user_name IS NULL
   OR resource_type IS NULL
   OR resource_id IS NULL
   OR resource_label IS NULL
   OR metadata IS NULL
   OR metadata = '{}'::jsonb;

ALTER TABLE public.company_audit_logs
  ALTER COLUMN details SET DEFAULT '{}'::jsonb,
  ALTER COLUMN details SET NOT NULL,
  ALTER COLUMN metadata SET DEFAULT '{}'::jsonb,
  ALTER COLUMN metadata SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_company_audit_logs_company_id
  ON public.company_audit_logs(company_id);

CREATE INDEX IF NOT EXISTS idx_company_audit_logs_user_id
  ON public.company_audit_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_company_audit_logs_action
  ON public.company_audit_logs(action);

CREATE INDEX IF NOT EXISTS idx_company_audit_logs_resource_type
  ON public.company_audit_logs(resource_type);

CREATE INDEX IF NOT EXISTS idx_company_audit_logs_created_at
  ON public.company_audit_logs(created_at DESC);

ALTER TABLE public.company_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_audit_logs_select_admins"
  ON public.company_audit_logs;

CREATE POLICY "company_audit_logs_select_admins"
ON public.company_audit_logs
FOR SELECT
TO authenticated
USING (
  public.is_platform_admin(auth.uid())
  OR (
    company_id IS NOT NULL
    AND public.has_company_role(auth.uid(), company_id, 'company_admin')
  )
);

DROP POLICY IF EXISTS "company_audit_logs_insert_company_member"
  ON public.company_audit_logs;

CREATE POLICY "company_audit_logs_insert_company_member"
ON public.company_audit_logs
FOR INSERT
TO authenticated
WITH CHECK (
  COALESCE(user_id, actor_user_id::uuid) = auth.uid()
  AND company_id IS NOT NULL
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_company_member(auth.uid(), company_id)
  )
);

DROP POLICY IF EXISTS "company_audit_logs_no_client_update"
  ON public.company_audit_logs;

CREATE POLICY "company_audit_logs_no_client_update"
ON public.company_audit_logs
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

DROP POLICY IF EXISTS "company_audit_logs_no_client_delete"
  ON public.company_audit_logs;

CREATE POLICY "company_audit_logs_no_client_delete"
ON public.company_audit_logs
FOR DELETE
TO authenticated
USING (false);
