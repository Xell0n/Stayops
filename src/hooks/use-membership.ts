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
    employment_status: string | null;
  } | null;

  company: {
    id: string;
    name: string;
    slug: string;
  } | null;

  roles: AppRole[];
  allRoles: {
    role: AppRole;
    company_id: string | null;
  }[];

  isPlatformAdmin: boolean;
  isCompanyAdmin: boolean;
  isManager: boolean;
  isStaff: boolean;
}

export function useMembership() {
  const { user } = useAuth();
  const subdomain = getSubdomain();

  return useQuery<Membership>({
    queryKey: ["membership", user?.id, subdomain],
    enabled: !!user,
    queryFn: async () => {
      if (!user) throw new Error("Not authenticated");

      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select(
          "id, full_name, email, company_id, department_id, job_title, profile_photo_url, employment_status",
        )
        .eq("id", user.id)
        .maybeSingle();

      if (pErr) throw pErr;

      const { data: roleRows = [], error: rErr } = await supabase
        .from("user_roles")
        .select("role, company_id")
        .eq("user_id", user.id);

      if (rErr) throw rErr;

      const allRoles = roleRows.map((role) => ({
        role: role.role as AppRole,
        company_id: role.company_id,
      }));

      const isPlatformAdmin = allRoles.some(
        (role) => role.role === "platform_admin",
      );

      let company: Membership["company"] = null;

      if (subdomain) {
        const { data: subdomainCompany, error: cErr } = await supabase
          .from("companies")
          .select("id, name, slug")
          .eq("slug", subdomain)
          .maybeSingle();

        if (cErr) throw cErr;

        const userBelongsToSubdomainCompany =
          isPlatformAdmin ||
          profile?.company_id === subdomainCompany?.id ||
          allRoles.some((role) => role.company_id === subdomainCompany?.id);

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

      const companyRoles = company
        ? allRoles
            .filter(
              (role) =>
                role.company_id === company.id ||
                role.role === "platform_admin",
            )
            .map((role) => role.role)
        : isPlatformAdmin
          ? (["platform_admin"] as AppRole[])
          : [];

      return {
        profile,
        company,
        roles: companyRoles,
        allRoles,
        isPlatformAdmin,
        isCompanyAdmin: companyRoles.includes("company_admin"),
        isManager: companyRoles.includes("manager"),
        isStaff: companyRoles.includes("staff"),
      };
    },
  });
}

export function hasRole(roles: AppRole[], ...allowed: AppRole[]) {
  return roles.some((role) => allowed.includes(role));
}