-- Remove invitations created before the secured invitation flow.
-- Accepted invitations and their users are not affected.
DELETE FROM public.invitations
WHERE accepted_at IS NULL;
