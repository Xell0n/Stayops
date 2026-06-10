-- Invitations must only be created by the authenticated send-invite-email
-- Edge Function after it verifies the caller's company privileges.
REVOKE INSERT ON TABLE public.invitations FROM anon, authenticated;
