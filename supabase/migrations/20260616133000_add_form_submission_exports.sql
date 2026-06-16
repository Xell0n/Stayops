CREATE TABLE IF NOT EXISTS public.form_submission_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.form_submissions(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'sharepoint',
  status TEXT NOT NULL,
  file_id TEXT,
  file_name TEXT,
  web_url TEXT,
  error_code TEXT,
  error_message TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT form_submission_exports_provider_check
    CHECK (provider IN ('sharepoint')),
  CONSTRAINT form_submission_exports_status_check
    CHECK (status IN ('pending', 'uploaded', 'failed')),
  CONSTRAINT form_submission_exports_attempt_count_check
    CHECK (attempt_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_form_submission_exports_submission
  ON public.form_submission_exports(submission_id);

CREATE INDEX IF NOT EXISTS idx_form_submission_exports_company
  ON public.form_submission_exports(company_id);

CREATE INDEX IF NOT EXISTS idx_form_submission_exports_status
  ON public.form_submission_exports(status);

CREATE INDEX IF NOT EXISTS idx_form_submission_exports_created_at
  ON public.form_submission_exports(created_at DESC);

DROP TRIGGER IF EXISTS touch_form_submission_exports ON public.form_submission_exports;
CREATE TRIGGER touch_form_submission_exports
BEFORE UPDATE ON public.form_submission_exports
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.form_submission_exports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "form_submission_exports_select_company_scope"
  ON public.form_submission_exports;

CREATE POLICY "form_submission_exports_select_company_scope"
ON public.form_submission_exports
FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
  OR EXISTS (
    SELECT 1
    FROM public.form_submissions fs
    WHERE fs.id = form_submission_exports.submission_id
      AND fs.company_id = form_submission_exports.company_id
      AND fs.submitted_by = auth.uid()
  )
);

DROP POLICY IF EXISTS "form_submission_exports_no_client_insert"
  ON public.form_submission_exports;

CREATE POLICY "form_submission_exports_no_client_insert"
ON public.form_submission_exports
FOR INSERT
TO authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "form_submission_exports_no_client_update"
  ON public.form_submission_exports;

CREATE POLICY "form_submission_exports_no_client_update"
ON public.form_submission_exports
FOR UPDATE
TO authenticated USING (false)
WITH CHECK (false);

DROP POLICY IF EXISTS "form_submission_exports_no_client_delete"
  ON public.form_submission_exports;

CREATE POLICY "form_submission_exports_no_client_delete"
ON public.form_submission_exports
FOR DELETE
TO authenticated USING (false);
