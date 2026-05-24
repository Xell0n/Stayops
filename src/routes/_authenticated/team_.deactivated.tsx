import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership, type AppRole } from "@/hooks/use-membership";
import { createCompanyAuditLog } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/team_/deactivated")({
  component: DeactivatedUsersPage,
});

interface DeactivatedUser {
  id: string;
  full_name: string | null;
  email: string | null;
  job_title: string | null;
  employment_status: string;
  department_id: string | null;
}

interface Department {
  id: string;
  name: string;
}

const roleLabels: Record<AppRole, string> = {
  platform_admin: "Platform Admin",
  company_admin: "Admin",
  manager: "Manager",
  staff: "Staff member",
};

function DeactivatedUsersPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const [reactivatingId, setReactivatingId] = useState<string | null>(null);
  const [roles, setRoles] = useState<Record<string, AppRole>>({});
  const [departments, setDepartments] = useState<Record<string, string>>({});

  const isAdmin = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const { data: departmentOptions = [] } = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    enabled: !!companyId && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const { data: users = [], isLoading } = useQuery<DeactivatedUser[]>({
    queryKey: ["deactivated-team", companyId],
    enabled: !!companyId && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "id, full_name, email, job_title, employment_status, department_id",
        )
        .eq("company_id", companyId!)
        .eq("employment_status", "inactive")
        .order("full_name");

      if (error) throw error;
      return data;
    },
  });

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!isAdmin) {
    return <Navigate to="/team" />;
  }

  const reactivateUser = async (user: DeactivatedUser) => {
    if (!companyId) return;

    const role = roles[user.id] ?? "staff";
    const departmentId = departments[user.id] ?? "";

    const selectedDepartmentName =
      departmentOptions.find((department) => department.id === departmentId)
        ?.name ?? null;

    const confirmed = window.confirm(
      `Reactivate ${
        user.full_name ?? user.email ?? "this user"
      } as ${roleLabels[role]}?`,
    );

    if (!confirmed) return;

    setReactivatingId(user.id);

    try {
      const { data, error } = await supabase.functions.invoke(
        "reactivate-staff-member",
        {
          body: {
            targetUserId: user.id,
            companyId,
            role,
            departmentId: departmentId || null,
          },
        },
      );

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      await createCompanyAuditLog({
        companyId,
        action: "user_reactivated",
        targetType: "user",
        targetId: user.id,
        targetName: user.full_name ?? user.email,
        details: {
          role,
          departmentId: departmentId || null,
          departmentName: selectedDepartmentName,
        },
      });

      await qc.invalidateQueries({ queryKey: ["team", companyId] });
      await qc.invalidateQueries({ queryKey: ["deactivated-team", companyId] });
      await qc.invalidateQueries({ queryKey: ["company-audit-logs", companyId] });

      toast.success("User reactivated");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setReactivatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Deactivated users
          </h1>
          <p className="text-sm text-muted-foreground">
            View and reactivate inactive users for {membership.company.name}.
          </p>
        </div>

        <Button asChild variant="outline">
          <Link to="/team">Back to Team</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Inactive users</CardTitle>
          <CardDescription>
            Reactivated users will return to the active team list.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">
              Loading deactivated users...
            </p>
          ) : users.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No deactivated users</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Deactivated staff will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {users.map((user) => {
                const selectedRole = roles[user.id] ?? "staff";
                const selectedDepartment = departments[user.id] ?? "";

                return (
                  <div
                    key={user.id}
                    className="rounded-xl border bg-card p-4 shadow-sm"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <p className="font-semibold">
                          {user.full_name ?? "Unnamed user"}
                        </p>

                        <p className="text-sm text-muted-foreground">
                          {user.email ?? "No email"}
                        </p>

                        <p className="text-xs text-muted-foreground">
                          {user.job_title ?? "No job title"}
                        </p>

                        <p className="mt-2 text-xs font-medium text-slate-600">
                          Status: {user.employment_status}
                        </p>
                      </div>

                      <div className="grid gap-3 lg:w-[520px] lg:grid-cols-2">
                        <div className="space-y-1">
                          <Label>Role on reactivation</Label>

                          <select
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            value={selectedRole}
                            onChange={(e) =>
                              setRoles((prev) => ({
                                ...prev,
                                [user.id]: e.target.value as AppRole,
                              }))
                            }
                          >
                            <option value="staff">Staff member</option>
                            <option value="manager">Manager</option>
                            <option value="company_admin">Admin</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label>Department</Label>

                          <select
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            value={selectedDepartment}
                            onChange={(e) =>
                              setDepartments((prev) => ({
                                ...prev,
                                [user.id]: e.target.value,
                              }))
                            }
                          >
                            <option value="">No department</option>

                            {departmentOptions.map((department) => (
                              <option key={department.id} value={department.id}>
                                {department.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex justify-end">
                      <Button
                        type="button"
                        onClick={() => reactivateUser(user)}
                        disabled={reactivatingId === user.id}
                      >
                        {reactivatingId === user.id
                          ? "Reactivating..."
                          : "Reactivate user"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}