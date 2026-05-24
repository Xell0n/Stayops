import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMembership, hasRole, type AppRole } from "@/hooks/use-membership";
import { createCompanyAuditLog } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/team")({
  component: TeamPage,
});

interface Member {
  id: string;
  full_name: string | null;
  email: string | null;
  job_title: string | null;
  employment_status: string;
  department_id: string | null;
  role: AppRole | null;
}

interface Department {
  id: string;
  name: string;
}

const roleLabels: Record<string, string> = {
  company_admin: "Admin",
  manager: "Manager",
  staff: "Staff member",
};

function TeamPage() {
  const { data: membership, isLoading: mLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const isAdmin = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AppRole>("staff");
  const [inviteDepartmentId, setInviteDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    enabled: !!companyId,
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

  const { data: members = [], isLoading } = useQuery<Member[]>({
    queryKey: ["team", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data: profiles, error: pError } = await supabase
        .from("profiles")
        .select(
          "id, full_name, email, job_title, employment_status, department_id",
        )
        .eq("company_id", companyId!)
        .eq("employment_status", "active")
        .order("full_name");

      if (pError) throw pError;

      const { data: roles, error: rError } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .eq("company_id", companyId!);

      if (rError) throw rError;

      return (profiles ?? []).map((profile) => {
        const roleRow = roles?.find((r) => r.user_id === profile.id);

        return {
          ...profile,
          role: (roleRow?.role as AppRole | undefined) ?? "staff",
        };
      });
    },
  });

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return members;

    return members.filter((member) => {
      return (
        member.full_name?.toLowerCase().includes(q) ||
        member.email?.toLowerCase().includes(q) ||
        member.job_title?.toLowerCase().includes(q)
      );
    });
  }, [members, search]);

  if (mLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  const inviteStaff = async (e: FormEvent) => {
    e.preventDefault();

    if (!companyId) {
      toast.error("Missing company");
      return;
    }

    if (!inviteEmail.trim()) {
      toast.error("Email is required");
      return;
    }

    const cleanEmail = inviteEmail.trim().toLowerCase();

    setBusy(true);

    try {
      const { data: invite, error: inviteError } = await supabase
        .from("invitations")
        .insert({
          company_id: companyId,
          email: cleanEmail,
          role: inviteRole,
          department_id: inviteDepartmentId || null,
        })
        .select("id, token")
        .single();

      if (inviteError) throw inviteError;

      const inviteUrl = `${window.location.origin}/invite/${invite.token}`;

      const { error: emailError } = await supabase.functions.invoke(
        "send-invite-email",
        {
          body: {
            email: cleanEmail,
            role: inviteRole,
            companyId,
            companyName: membership.company.name,
            departmentId: inviteDepartmentId || null,
            inviteId: invite.id,
            inviteToken: invite.token,
            inviteUrl,
          },
        },
      );

      if (emailError) throw emailError;

      await createCompanyAuditLog({
        companyId,
        action: "invite_sent",
        targetType: "user",
        targetName: cleanEmail,
        details: {
          role: inviteRole,
          departmentId: inviteDepartmentId || null,
        },
      });

      setInviteEmail("");
      setInviteRole("staff");
      setInviteDepartmentId("");

      toast.success("Invite email sent");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const updateMemberRole = async (member: Member, role: AppRole) => {
    if (!companyId) return;

    const oldRole = member.role ?? "staff";

    if (oldRole === role) return;

    const { error } = await supabase.from("user_roles").upsert(
      {
        user_id: member.id,
        company_id: companyId,
        role,
      },
      {
        onConflict: "user_id,company_id",
      },
    );

    if (error) {
      toast.error(error.message);
      return;
    }

    await createCompanyAuditLog({
      companyId,
      action: "role_changed",
      targetType: "user",
      targetId: member.id,
      targetName: member.full_name ?? member.email,
      details: {
        oldRole,
        newRole: role,
      },
    });

    await qc.invalidateQueries({ queryKey: ["team", companyId] });
    await qc.invalidateQueries({ queryKey: ["company-audit-logs", companyId] });

    toast.success("Role updated");
  };

  const updateMemberDepartment = async (
    member: Member,
    departmentId: string,
  ) => {
    if (!companyId) return;

    const oldDepartmentId = member.department_id ?? null;
    const newDepartmentId = departmentId || null;

    if (oldDepartmentId === newDepartmentId) return;

    const { error } = await supabase
      .from("profiles")
      .update({
        department_id: newDepartmentId,
      })
      .eq("id", member.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    const oldDepartmentName =
      departments.find((department) => department.id === oldDepartmentId)
        ?.name ?? null;

    const newDepartmentName =
      departments.find((department) => department.id === newDepartmentId)
        ?.name ?? null;

    await createCompanyAuditLog({
      companyId,
      action: "department_changed",
      targetType: "user",
      targetId: member.id,
      targetName: member.full_name ?? member.email,
      details: {
        oldDepartmentId,
        oldDepartmentName,
        newDepartmentId,
        newDepartmentName,
      },
    });

    await qc.invalidateQueries({ queryKey: ["team", companyId] });
    await qc.invalidateQueries({ queryKey: ["company-audit-logs", companyId] });

    toast.success("Department updated");
  };

  const deactivateMember = async (member: Member) => {
    if (!companyId) return;

    const adminMembers = members.filter((m) => m.role === "company_admin");

    if (member.role === "company_admin" && adminMembers.length <= 1) {
      toast.error("You cannot deactivate the last admin from the company.");
      return;
    }

    const confirmed = window.confirm(
      `Deactivate ${member.full_name ?? member.email}? They will be moved to the deactivated users page.`,
    );

    if (!confirmed) return;

    try {
      const { data, error } = await supabase.functions.invoke(
        "deactivate-staff-member",
        {
          body: {
            targetUserId: member.id,
            companyId,
          },
        },
      );

      if (error) throw error;

      if (data?.error) {
        throw new Error(data.error);
      }

      await createCompanyAuditLog({
        companyId,
        action: "user_deactivated",
        targetType: "user",
        targetId: member.id,
        targetName: member.full_name ?? member.email,
        details: {
          role: member.role,
          departmentId: member.department_id,
        },
      });

      await qc.invalidateQueries({ queryKey: ["team", companyId] });
      await qc.invalidateQueries({ queryKey: ["deactivated-team", companyId] });
      await qc.invalidateQueries({ queryKey: ["company-audit-logs", companyId] });

      toast.success("Staff member deactivated");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
          <p className="text-sm text-muted-foreground">
            Manage staff, roles and departments for {membership.company.name}.
          </p>
        </div>

        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>
            {members.length} active team member
            {members.length === 1 ? "" : "s"}
          </span>

          {isAdmin && (
            <Button asChild variant="outline" size="sm">
              <Link to="/team/deactivated">Deactivated users</Link>
            </Button>
          )}
        </div>
      </div>

      {!isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>View only</CardTitle>
            <CardDescription>
              Only company admins can invite staff, change roles, departments,
              or deactivate staff.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>Invite staff member</CardTitle>
            <CardDescription>
              Send an invite so staff can join this company workspace.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={inviteStaff} className="space-y-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@example.com"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Role</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as AppRole)}
                  >
                    <option value="staff">Staff member</option>
                    <option value="manager">Manager</option>
                    <option value="company_admin">Admin</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label>Department</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={inviteDepartmentId}
                    onChange={(e) => setInviteDepartmentId(e.target.value)}
                  >
                    <option value="">No department</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Button type="submit" disabled={busy}>
                {busy ? "Sending..." : "Send invite email"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Staff directory</CardTitle>
              <CardDescription>
                Search and manage active staff members.
              </CardDescription>
            </div>

            <Input
              className="sm:max-w-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff..."
            />
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading team...</p>
          ) : filteredMembers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No active staff found</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try changing your search or invite a staff member.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMembers.map((member) => (
                <div
                  key={member.id}
                  className="rounded-xl border bg-card p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <Avatar name={member.full_name ?? member.email ?? "User"} />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold">
                            {member.full_name ?? "Unnamed staff member"}
                          </p>

                          <RoleBadge role={member.role ?? "staff"} />
                          <StatusBadge status={member.employment_status} />
                        </div>

                        <p className="mt-1 text-sm text-muted-foreground">
                          {member.email ?? "No email"}
                        </p>

                        <p className="mt-1 text-xs text-muted-foreground">
                          {member.job_title}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-3 lg:w-[520px] lg:grid-cols-2">
                      <div className="space-y-1">
                        <Label>Role</Label>
                        <select
                          disabled={!isAdmin}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                          value={member.role ?? "staff"}
                          onChange={(e) =>
                            updateMemberRole(
                              member,
                              e.target.value as AppRole,
                            )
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
                          disabled={!isAdmin}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                          value={member.department_id ?? ""}
                          onChange={(e) =>
                            updateMemberDepartment(member, e.target.value)
                          }
                        >
                          <option value="">No department</option>
                          {departments.map((department) => (
                            <option key={department.id} value={department.id}>
                              {department.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="mt-4 flex justify-end">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => deactivateMember(member)}
                      >
                        Deactivate staff member
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
      {initials || "U"}
    </div>
  );
}

function RoleBadge({ role }: { role: AppRole }) {
  return (
    <span className="inline-flex rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-800">
      {roleLabels[role] ?? role}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const active = status === "active";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
        active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
      }`}
    >
      {active ? "Active" : status}
    </span>
  );
}