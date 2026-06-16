-- Phase 1 SharePoint storage configuration.
-- Adds schema only; Microsoft connection and submission upload flows are not implemented here.

CREATE TABLE IF NOT EXISTS public.microsoft_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tenant_id TEXT,
  status TEXT NOT NULL DEFAULT 'not_connected',
  connected_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT microsoft_connections_status_check
    CHECK (status IN ('not_connected', 'connected', 'disabled', 'error'))
);

CREATE TABLE IF NOT EXISTS public.sharepoint_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  connection_id UUID REFERENCES public.microsoft_connections(id) ON DELETE CASCADE,
  site_id TEXT,
  drive_id TEXT,
  folder_item_id TEXT,
  folder_path TEXT,
  display_name TEXT NOT NULL,
  web_url TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.form_storage_settings (
  form_id UUID PRIMARY KEY REFERENCES public.forms(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  storage_mode TEXT NOT NULL DEFAULT 'stayops_db',
  sharepoint_location_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT form_storage_settings_storage_mode_check
    CHECK (storage_mode IN ('stayops_db', 'sharepoint_only', 'both')),
  CONSTRAINT form_storage_settings_sharepoint_location_check
    CHECK (storage_mode = 'stayops_db' OR sharepoint_location_id IS NOT NULL),
  CONSTRAINT form_storage_settings_company_location_fkey
    FOREIGN KEY (company_id, sharepoint_location_id)
    REFERENCES public.sharepoint_locations(company_id, id)
);

CREATE INDEX IF NOT EXISTS idx_microsoft_connections_company
  ON public.microsoft_connections(company_id);

CREATE INDEX IF NOT EXISTS idx_sharepoint_locations_company
  ON public.sharepoint_locations(company_id);

CREATE INDEX IF NOT EXISTS idx_sharepoint_locations_connection
  ON public.sharepoint_locations(connection_id);

CREATE INDEX IF NOT EXISTS idx_form_storage_settings_company
  ON public.form_storage_settings(company_id);

CREATE INDEX IF NOT EXISTS idx_form_storage_settings_location
  ON public.form_storage_settings(sharepoint_location_id);

INSERT INTO public.form_storage_settings (form_id, company_id, storage_mode)
SELECT f.id, f.company_id, 'stayops_db'
FROM public.forms f
ON CONFLICT (form_id) DO NOTHING;

DROP TRIGGER IF EXISTS touch_microsoft_connections ON public.microsoft_connections;
CREATE TRIGGER touch_microsoft_connections
BEFORE UPDATE ON public.microsoft_connections
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS touch_sharepoint_locations ON public.sharepoint_locations;
CREATE TRIGGER touch_sharepoint_locations
BEFORE UPDATE ON public.sharepoint_locations
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS touch_form_storage_settings ON public.form_storage_settings;
CREATE TRIGGER touch_form_storage_settings
BEFORE UPDATE ON public.form_storage_settings
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.microsoft_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sharepoint_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_storage_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "microsoft_connections_select_admin" ON public.microsoft_connections;
CREATE POLICY "microsoft_connections_select_admin" ON public.microsoft_connections FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
);

DROP POLICY IF EXISTS "microsoft_connections_manage_admin" ON public.microsoft_connections;
CREATE POLICY "microsoft_connections_manage_admin" ON public.microsoft_connections FOR ALL
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
)
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
);

DROP POLICY IF EXISTS "sharepoint_locations_select_form_managers" ON public.sharepoint_locations;
CREATE POLICY "sharepoint_locations_select_form_managers" ON public.sharepoint_locations FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

DROP POLICY IF EXISTS "sharepoint_locations_manage_admin" ON public.sharepoint_locations;
CREATE POLICY "sharepoint_locations_manage_admin" ON public.sharepoint_locations FOR ALL
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
)
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
);

DROP POLICY IF EXISTS "form_storage_settings_select_company_member" ON public.form_storage_settings;
CREATE POLICY "form_storage_settings_select_company_member" ON public.form_storage_settings FOR SELECT
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.is_company_member(auth.uid(), company_id)
);

DROP POLICY IF EXISTS "form_storage_settings_insert_form_managers" ON public.form_storage_settings;
CREATE POLICY "form_storage_settings_insert_form_managers" ON public.form_storage_settings FOR INSERT
TO authenticated WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);

DROP POLICY IF EXISTS "form_storage_settings_update_form_managers" ON public.form_storage_settings;
CREATE POLICY "form_storage_settings_update_form_managers" ON public.form_storage_settings FOR UPDATE
TO authenticated USING (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
)
WITH CHECK (
  public.is_platform_admin(auth.uid())
  OR public.has_company_role(auth.uid(), company_id, 'company_admin')
  OR public.has_company_role(auth.uid(), company_id, 'manager')
);
