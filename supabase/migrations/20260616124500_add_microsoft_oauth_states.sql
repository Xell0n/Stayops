-- Server-side, single-use OAuth state for Microsoft 365 connections.

CREATE TABLE IF NOT EXISTS public.microsoft_oauth_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_hash TEXT NOT NULL UNIQUE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_microsoft_oauth_states_company
  ON public.microsoft_oauth_states(company_id);

CREATE INDEX IF NOT EXISTS idx_microsoft_oauth_states_user
  ON public.microsoft_oauth_states(user_id);

CREATE INDEX IF NOT EXISTS idx_microsoft_oauth_states_expires_at
  ON public.microsoft_oauth_states(expires_at);

ALTER TABLE public.microsoft_oauth_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "microsoft_oauth_states_no_browser_access" ON public.microsoft_oauth_states;
CREATE POLICY "microsoft_oauth_states_no_browser_access" ON public.microsoft_oauth_states
FOR ALL TO authenticated
USING (false)
WITH CHECK (false);
