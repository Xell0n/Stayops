-- Phase 1 Microsoft 365 connection support.
-- Tokens are stored encrypted by the Edge Function and are not readable by browser clients.

ALTER TABLE public.microsoft_connections
  ADD COLUMN IF NOT EXISTS microsoft_user_id TEXT,
  ADD COLUMN IF NOT EXISTS microsoft_user_email TEXT,
  ADD COLUMN IF NOT EXISTS microsoft_user_name TEXT,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS last_error_at TIMESTAMPTZ;

DROP POLICY IF EXISTS "microsoft_connections_manage_admin" ON public.microsoft_connections;

WITH ranked_connections AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY company_id
      ORDER BY connected_at DESC NULLS LAST, updated_at DESC, created_at DESC, id
    ) AS row_number
  FROM public.microsoft_connections
)
DELETE FROM public.microsoft_connections mc
USING ranked_connections ranked
WHERE mc.id = ranked.id
  AND ranked.row_number > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_microsoft_connections_one_per_company
  ON public.microsoft_connections(company_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_microsoft_connections_id_company
  ON public.microsoft_connections(id, company_id);

CREATE TABLE IF NOT EXISTS public.microsoft_connection_tokens (
  connection_id UUID PRIMARY KEY REFERENCES public.microsoft_connections(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  access_token_ciphertext TEXT,
  refresh_token_ciphertext TEXT NOT NULL,
  token_type TEXT,
  scope TEXT,
  expires_at TIMESTAMPTZ,
  encryption_key_id TEXT NOT NULL DEFAULT 'microsoft-token-key-v1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT microsoft_connection_tokens_connection_company_fkey
    FOREIGN KEY (connection_id, company_id)
    REFERENCES public.microsoft_connections(id, company_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_microsoft_connection_tokens_company
  ON public.microsoft_connection_tokens(company_id);

DROP TRIGGER IF EXISTS touch_microsoft_connection_tokens ON public.microsoft_connection_tokens;
CREATE TRIGGER touch_microsoft_connection_tokens
BEFORE UPDATE ON public.microsoft_connection_tokens
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.microsoft_connection_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "microsoft_connection_tokens_no_browser_access" ON public.microsoft_connection_tokens;
CREATE POLICY "microsoft_connection_tokens_no_browser_access" ON public.microsoft_connection_tokens
FOR ALL TO authenticated
USING (false)
WITH CHECK (false);
