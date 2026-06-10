ALTER TABLE public.in_house_daily
  ADD COLUMN IF NOT EXISTS adults INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS children INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pets INTEGER NOT NULL DEFAULT 0;

UPDATE public.in_house_daily
SET
  adults = GREATEST(COALESCE(adults, 1), 0),
  children = GREATEST(COALESCE(children, 0), 0),
  pets = GREATEST(COALESCE(pets, 0), 0)
WHERE adults IS NULL
   OR children IS NULL
   OR pets IS NULL
   OR adults < 0
   OR children < 0
   OR pets < 0;

ALTER TABLE public.in_house_daily
  ALTER COLUMN adults SET DEFAULT 1,
  ALTER COLUMN adults SET NOT NULL,
  ALTER COLUMN children SET DEFAULT 0,
  ALTER COLUMN children SET NOT NULL,
  ALTER COLUMN pets SET DEFAULT 0,
  ALTER COLUMN pets SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.in_house_daily'::regclass
      AND conname = 'in_house_daily_adults_non_negative'
  ) THEN
    ALTER TABLE public.in_house_daily
      ADD CONSTRAINT in_house_daily_adults_non_negative CHECK (adults >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.in_house_daily'::regclass
      AND conname = 'in_house_daily_children_non_negative'
  ) THEN
    ALTER TABLE public.in_house_daily
      ADD CONSTRAINT in_house_daily_children_non_negative CHECK (children >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.in_house_daily'::regclass
      AND conname = 'in_house_daily_pets_non_negative'
  ) THEN
    ALTER TABLE public.in_house_daily
      ADD CONSTRAINT in_house_daily_pets_non_negative CHECK (pets >= 0);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.in_house_daily_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  report_date DATE NOT NULL DEFAULT CURRENT_DATE,
  breakfast_seats INTEGER,
  lunch_seats INTEGER,
  dinner_seats INTEGER,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT in_house_daily_summary_breakfast_non_negative
    CHECK (breakfast_seats IS NULL OR breakfast_seats >= 0),
  CONSTRAINT in_house_daily_summary_lunch_non_negative
    CHECK (lunch_seats IS NULL OR lunch_seats >= 0),
  CONSTRAINT in_house_daily_summary_dinner_non_negative
    CHECK (dinner_seats IS NULL OR dinner_seats >= 0),
  CONSTRAINT in_house_daily_summary_company_date_key
    UNIQUE (company_id, report_date)
);

ALTER TABLE public.in_house_daily_summary ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "in_house_summary_select_company_member"
  ON public.in_house_daily_summary;

CREATE POLICY "in_house_summary_select_company_member"
ON public.in_house_daily_summary
FOR SELECT
TO authenticated
USING (
  public.is_platform_admin(auth.uid())
  OR public.is_company_member(auth.uid(), company_id)
);

DROP POLICY IF EXISTS "in_house_summary_insert_manager_or_admin"
  ON public.in_house_daily_summary;

CREATE POLICY "in_house_summary_insert_manager_or_admin"
ON public.in_house_daily_summary
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

DROP POLICY IF EXISTS "in_house_summary_update_manager_or_admin"
  ON public.in_house_daily_summary;

CREATE POLICY "in_house_summary_update_manager_or_admin"
ON public.in_house_daily_summary
FOR UPDATE
TO authenticated
USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
)
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

DROP POLICY IF EXISTS "in_house_summary_delete_manager_or_admin"
  ON public.in_house_daily_summary;

CREATE POLICY "in_house_summary_delete_manager_or_admin"
ON public.in_house_daily_summary
FOR DELETE
TO authenticated
USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);
