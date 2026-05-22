import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./use-auth";
import { getSubdomain } from "@/lib/get-subdomain";

export type AppRole =
  | "platform_admin"
  | "company_admin"
  | "manager"
  | "staff";

export interface Membership {
  profile: {
    id: string;
    full_name: string | null;
    email: string | null;
    company_id: string | null;
    department_id: string | null;
    job_title: string | null;
    profile_photo_url: string | null;
  } | null;
  company: { id: string; name: string; slug: string } | null;
  roles: AppRole[];
}

export function useMembership() {
  const { user } = useAuth();

  return useQuery<Membership>({
    queryKey: ["membership", user?.id, getSubdomain()],
    enabled: !!user,
    queryFn: async () => {
      if (!user) throw new Error("Not authenticated");

      const subdomain = getSubdomain();

      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select(
          "id, full_name, email, company_id, department_id, job_title, profile_photo_url",
        )
        .eq("id", user.id)
        .maybeSingle();

      if (pErr) throw pErr;

      const { data: roleRows, error: rErr } = await supabase
        .from("user_roles")
        .select("role, company_id")
        .eq("user_id", user.id);

      if (rErr) throw rErr;

      let company = null;

      if (subdomain) {
        const { data: subdomainCompany, error: cErr } = await supabase
          .from("companies")
          .select("id, name, slug")
          .eq("slug", subdomain)
          .maybeSingle();

        if (cErr) throw cErr;

        const userBelongsToSubdomainCompany =
          profile?.company_id === subdomainCompany?.id ||
          roleRows?.some((role) => role.company_id === subdomainCompany?.id);

        company =
          subdomainCompany && userBelongsToSubdomainCompany
            ? subdomainCompany
            : null;
      } else if (profile?.company_id) {
        const { data: profileCompany, error: cErr } = await supabase
          .from("companies")
          .select("id, name, slug")
          .eq("id", profile.company_id)
          .maybeSingle();

        if (cErr) throw cErr;

        company = profileCompany;
      }

      const companyRoles =
        company && roleRows
          ? roleRows
              .filter((role) => role.company_id === company.id)
              .map((role) => role.role as AppRole)
          : [];

      return {
        profile,
        company,
        roles: companyRoles,
      };
    },
  });
}

export function hasRole(roles: AppRole[], ...allowed: AppRole[]) {
  return roles.some((r) => allowed.includes(r));
}