-- Company admins may manage non-platform roles in their own company.
-- Platform admins may manage roles globally.
DROP POLICY IF EXISTS "user_roles_insert_admin" ON public.user_roles;

CREATE POLICY "user_roles_insert_admin" ON public.user_roles FOR INSERT
TO authenticated WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR (
    company_id IS NOT NULL
    AND role <> 'platform_admin'
    AND public.has_company_role(auth.uid(), company_id, 'company_admin')
  )
  -- Bootstrap: a user creating a brand-new company can grant themselves company_admin
  OR (
    user_id = auth.uid()
    AND role = 'company_admin'
    AND company_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.companies c
      WHERE c.id = user_roles.company_id AND c.created_by = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.company_id = user_roles.company_id
    )
  )
);

DROP POLICY IF EXISTS "user_roles_update_admin" ON public.user_roles;

CREATE POLICY "user_roles_update_admin" ON public.user_roles FOR UPDATE
TO authenticated
USING (
  public.is_platform_admin(auth.uid())
  OR (
    company_id IS NOT NULL
    AND role <> 'platform_admin'
    AND public.has_company_role(auth.uid(), company_id, 'company_admin')
  )
)
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR (
    company_id IS NOT NULL
    AND role <> 'platform_admin'
    AND public.has_company_role(auth.uid(), company_id, 'company_admin')
  )
);
