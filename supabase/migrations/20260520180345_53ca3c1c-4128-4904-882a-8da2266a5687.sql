
-- =========================================================
-- Enums
-- =========================================================
CREATE TYPE public.app_role AS ENUM ('platform_admin', 'company_admin', 'manager', 'staff');
CREATE TYPE public.employment_status AS ENUM ('active', 'inactive', 'suspended');

-- =========================================================
-- companies
-- =========================================================
CREATE TABLE public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================
-- departments
-- =========================================================
CREATE TABLE public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);

-- =========================================================
-- profiles
-- =========================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  job_title TEXT,
  profile_photo_url TEXT,
  employment_status public.employment_status NOT NULL DEFAULT 'active',
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================
-- user_roles  (separate table — never store roles on profiles)
-- =========================================================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, company_id, role)
);

CREATE INDEX idx_user_roles_user ON public.user_roles(user_id);
CREATE INDEX idx_user_roles_company ON public.user_roles(company_id);
CREATE INDEX idx_profiles_company ON public.profiles(company_id);
CREATE INDEX idx_departments_company ON public.departments(company_id);

-- =========================================================
-- Security definer helpers (avoid RLS recursion)
-- =========================================================
CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'platform_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_company_role(_user_id UUID, _company_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND company_id = _company_id
      AND role = _role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_company_member(_user_id UUID, _company_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND company_id = _company_id
  );
$$;

CREATE OR REPLACE FUNCTION public.get_user_company(_user_id UUID)
RETURNS UUID
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT company_id FROM public.profiles WHERE id = _user_id;
$$;

-- =========================================================
-- Auto-create profile on signup
-- =========================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- updated_at touchers
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER touch_companies   BEFORE UPDATE ON public.companies   FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER touch_departments BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER touch_profiles    BEFORE UPDATE ON public.profiles    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- =========================================================
-- RLS
-- =========================================================
ALTER TABLE public.companies   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles  ENABLE ROW LEVEL SECURITY;

-- companies
CREATE POLICY "companies_select_member_or_admin" ON public.companies FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid()) OR public.is_company_member(auth.uid(), id)
);

CREATE POLICY "companies_insert_any_authenticated" ON public.companies FOR INSERT
TO authenticated WITH CHECK (created_by = auth.uid());

CREATE POLICY "companies_update_company_admin" ON public.companies FOR UPDATE
TO authenticated USING (
  public.is_platform_admin(auth.uid()) OR public.has_company_role(auth.uid(), id, 'company_admin')
);

CREATE POLICY "companies_delete_platform_admin" ON public.companies FOR DELETE
TO authenticated USING (public.is_platform_admin(auth.uid()));

-- departments
CREATE POLICY "departments_select_company_member" ON public.departments FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid()) OR public.is_company_member(auth.uid(), company_id)
);

CREATE POLICY "departments_insert_admin_or_manager" ON public.departments FOR INSERT
TO authenticated WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

CREATE POLICY "departments_update_admin_or_manager" ON public.departments FOR UPDATE
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

CREATE POLICY "departments_delete_admin" ON public.departments FOR DELETE
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
);

-- profiles
CREATE POLICY "profiles_select_self_or_company" ON public.profiles FOR SELECT
TO authenticated USING (
  id = auth.uid()
  OR public.is_platform_admin(auth.uid())
  OR (company_id IS NOT NULL AND public.is_company_member(auth.uid(), company_id))
);

CREATE POLICY "profiles_update_self_or_admin" ON public.profiles FOR UPDATE
TO authenticated USING (
  id = auth.uid()
  OR public.is_platform_admin(auth.uid())
  OR (company_id IS NOT NULL AND public.has_company_role(auth.uid(), company_id, 'company_admin'))
);

-- profiles inserts handled by trigger (no INSERT policy needed for users)

-- user_roles
CREATE POLICY "user_roles_select_self_or_admin" ON public.user_roles FOR SELECT
TO authenticated USING (
  user_id = auth.uid()
  OR public.is_platform_admin(auth.uid())
  OR (company_id IS NOT NULL AND public.has_company_role(auth.uid(), company_id, 'company_admin'))
);

CREATE POLICY "user_roles_insert_admin" ON public.user_roles FOR INSERT
TO authenticated WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR (company_id IS NOT NULL AND public.has_company_role(auth.uid(), company_id, 'company_admin'))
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

CREATE POLICY "user_roles_delete_admin" ON public.user_roles FOR DELETE
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR (company_id IS NOT NULL AND public.has_company_role(auth.uid(), company_id, 'company_admin'))
);

-- =========================================================
-- Storage: profile photos bucket
-- =========================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-photos', 'profile-photos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "profile_photos_public_read" ON storage.objects FOR SELECT
USING (bucket_id = 'profile-photos');

CREATE POLICY "profile_photos_user_upload" ON storage.objects FOR INSERT
TO authenticated WITH CHECK (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "profile_photos_user_update" ON storage.objects FOR UPDATE
TO authenticated USING (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "profile_photos_user_delete" ON storage.objects FOR DELETE
TO authenticated USING (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
