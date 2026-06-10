CREATE OR REPLACE FUNCTION public.prevent_last_company_admin_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removes_company_admin BOOLEAN := false;
BEGIN
  IF OLD.role = 'company_admin' AND OLD.company_id IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      removes_company_admin := true;
    ELSE
      removes_company_admin :=
        NEW.role <> 'company_admin'
        OR NEW.company_id IS DISTINCT FROM OLD.company_id;
    END IF;

    IF removes_company_admin THEN
      PERFORM 1
      FROM public.companies
      WHERE id = OLD.company_id
      FOR UPDATE;

      IF NOT EXISTS (
          SELECT 1
          FROM public.user_roles
          WHERE company_id = OLD.company_id
            AND role = 'company_admin'
            AND id <> OLD.id
        )
      THEN
        RAISE EXCEPTION 'A company must always have at least one company admin.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_last_company_admin_update
  ON public.user_roles;

CREATE TRIGGER prevent_last_company_admin_update
BEFORE UPDATE OF role, company_id ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_last_company_admin_removal();

DROP TRIGGER IF EXISTS prevent_last_company_admin_delete
  ON public.user_roles;

CREATE TRIGGER prevent_last_company_admin_delete
BEFORE DELETE ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_last_company_admin_removal();
