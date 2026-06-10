-- Keep the most recently created role for each user/company pair.
WITH ranked_roles AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, company_id
      ORDER BY created_at DESC, id DESC
    ) AS row_number
  FROM public.user_roles
)
DELETE FROM public.user_roles
USING ranked_roles
WHERE public.user_roles.id = ranked_roles.id
  AND ranked_roles.row_number > 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.user_roles'::regclass
      AND conname = 'user_roles_user_id_company_id_key'
  ) THEN
    ALTER TABLE public.user_roles
      ADD CONSTRAINT user_roles_user_id_company_id_key
      UNIQUE NULLS NOT DISTINCT (user_id, company_id);
  END IF;
END
$$;
