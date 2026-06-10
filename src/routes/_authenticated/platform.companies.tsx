import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useMembership, type AppRole } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/platform/companies")({
  component: PlatformCompaniesPage,
});

interface Company {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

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

const roleLabels: Record<AppRole, string> = {
  platform_admin: "Platform Admin",
  company_admin: "Admin",
  manager: "Manager",
  staff: "Staff member",
};

function PlatformCompaniesPage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);

  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editBusy, setEditBusy] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AppRole>("staff");
  const [inviteDepartmentId, setInviteDepartmentId] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");

  const isPlatformAdmin = Boolean(membership?.isPlatformAdmin);

  const { data: companies = [], isLoading } = useQuery<Company[]>({
    queryKey: ["platform-companies"],
    enabled: isPlatformAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("id, name, slug, created_at")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const selectedCompany = companies.find(
    (company) => company.id === selectedCompanyId,
  );

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["platform-company-departments", selectedCompanyId],
    enabled: isPlatformAdmin && !!selectedCompanyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", selectedCompanyId)
        .order("name");

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: members = [], isLoading: membersLoading } = useQuery<Member[]>({
    queryKey: ["platform-company-members", selectedCompanyId],
    enabled: isPlatformAdmin && !!selectedCompanyId,
    queryFn: async () => {
      const { data: profiles, error: pError } = await supabase
        .from("profiles")
        .select(
          "id, full_name, email, job_title, employment_status, department_id",
        )
        .eq("company_id", selectedCompanyId)
        .order("full_name");

      if (pError) throw pError;

      const { data: roles, error: rError } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .eq("company_id", selectedCompanyId);

      if (rError) throw rError;

      return (profiles ?? []).map((profile) => {
        const roleRow = roles?.find((role) => role.user_id === profile.id);

        return {
          ...profile,
          role: (roleRow?.role as AppRole | undefined) ?? "staff",
        };
      });
    },
  });

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();

    if (!q) return members;

    return members.filter((member) => {
      return (
        member.full_name?.toLowerCase().includes(q) ||
        member.email?.toLowerCase().includes(q) ||
        member.job_title?.toLowerCase().includes(q) ||
        member.role?.toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!isPlatformAdmin) {
    return <Navigate to="/dashboard" />;
  }

  const createCompany = async (e: FormEvent) => {
    e.preventDefault();

    if (!user) {
      toast.error("Missing authenticated user");
      return;
    }

    if (name.trim().length < 2) {
      toast.error("Company name is too short");
      return;
    }

    if (slug.trim().length < 2) {
      toast.error("Company slug is too short");
      return;
    }

    setBusy(true);

    try {
      const cleanSlug = cleanCompanySlug(slug);

      const { error } = await supabase.from("companies").insert({
        name: name.trim(),
        slug: cleanSlug,
        created_by: user.id,
      });

      if (error) throw error;

      setName("");
      setSlug("");

      await qc.invalidateQueries({ queryKey: ["platform-companies"] });

      toast.success("Company created");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const startEditingCompany = (company: Company) => {
    setEditingCompanyId(company.id);
    setEditName(company.name);
    setEditSlug(company.slug);
  };

  const cancelEditingCompany = () => {
    setEditingCompanyId(null);
    setEditName("");
    setEditSlug("");
  };

  const updateCompany = async (companyId: string) => {
    if (editName.trim().length < 2) {
      toast.error("Company name is too short");
      return;
    }

    if (editSlug.trim().length < 2) {
      toast.error("Company slug is too short");
      return;
    }

    setEditBusy(true);

    try {
      const { error } = await supabase
        .from("companies")
        .update({
          name: editName.trim(),
          slug: cleanCompanySlug(editSlug),
        })
        .eq("id", companyId);

      if (error) throw error;

      cancelEditingCompany();

      await qc.invalidateQueries({ queryKey: ["platform-companies"] });

      toast.success("Company updated");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setEditBusy(false);
    }
  };

  const inviteUserToSelectedCompany = async (e: FormEvent) => {
    e.preventDefault();

    if (!selectedCompany) {
      toast.error("Select a company first");
      return;
    }

    if (!inviteEmail.trim()) {
      toast.error("Email is required");
      return;
    }

    setInviteBusy(true);

    try {
      const email = inviteEmail.trim().toLowerCase();

      const { data, error } = await supabase.functions.invoke(
        "send-invite-email",
        {
          body: {
            email,
            role: inviteRole,
            companyId: selectedCompany.id,
            departmentId: inviteDepartmentId || null,
          },
        },
      );

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setInviteEmail("");
      setInviteRole("staff");
      setInviteDepartmentId("");

      toast.success("Invite email sent");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setInviteBusy(false);
    }
  };

  const updateMemberRole = async (member: Member, role: AppRole) => {
    if (!selectedCompanyId) return;

    const oldRole = member.role ?? "staff";

    if (oldRole === role) return;

    const adminMembers = members.filter(
      (companyMember) => companyMember.role === "company_admin",
    );

    if (
      oldRole === "company_admin" &&
      role !== "company_admin" &&
      adminMembers.length <= 1
    ) {
      toast.error("A company must always have at least one admin.");
      return;
    }

    const { error } = await supabase.from("user_roles").upsert(
      {
        user_id: member.id,
        company_id: selectedCompanyId,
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

    await qc.invalidateQueries({
      queryKey: ["platform-company-members", selectedCompanyId],
    });

    toast.success("Role updated");
  };

  const updateMemberDepartment = async (
    memberId: string,
    departmentId: string,
  ) => {
    const { error } = await supabase
      .from("profiles")
      .update({
        department_id: departmentId || null,
      })
      .eq("id", memberId)
      .eq("company_id", selectedCompanyId);

    if (error) {
      toast.error(error.message);
      return;
    }

    await qc.invalidateQueries({
      queryKey: ["platform-company-members", selectedCompanyId],
    });

    toast.success("Department updated");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Platform Companies
        </h1>

        <p className="text-sm text-muted-foreground">
          Create, edit and manage StayOps customer workspaces.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Create company</CardTitle>
          <CardDescription>
            Create a new customer workspace.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={createCompany} className="space-y-4">
            <div className="space-y-2">
              <Label>Company name</Label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);

                  if (!slug) {
                    setSlug(createSlugFromName(e.target.value));
                  }
                }}
                placeholder="Louma Farm and Retreat"
              />
            </div>

            <div className="space-y-2">
              <Label>Company slug</Label>
              <Input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="louma"
              />

              <p className="text-xs text-muted-foreground">
                Used later for URLs like louma.stayops.co.uk.
              </p>
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Creating..." : "Create company"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader>
            <CardTitle>Companies</CardTitle>
            <CardDescription>
              Select a company to manage users and workspace settings.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">
                Loading companies...
              </p>
            ) : companies.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center">
                <p className="font-medium">No companies yet</p>

                <p className="mt-1 text-sm text-muted-foreground">
                  Create your first company workspace above.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {companies.map((company) => {
                  const isSelected = selectedCompanyId === company.id;
                  const isEditing = editingCompanyId === company.id;

                  return (
                    <div
                      key={company.id}
                      className={`rounded-xl border bg-card p-4 shadow-sm ${
                        isSelected ? "border-primary" : ""
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <Label>Company name</Label>
                            <Input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          </div>

                          <div className="space-y-2">
                            <Label>Company slug</Label>
                            <Input
                              value={editSlug}
                              onChange={(e) => setEditSlug(e.target.value)}
                            />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={editBusy}
                              onClick={() => updateCompany(company.id)}
                            >
                              {editBusy ? "Saving..." : "Save changes"}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={cancelEditingCompany}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <p className="font-semibold">{company.name}</p>

                            <p className="text-sm text-muted-foreground">
                              Slug: {company.slug}
                            </p>

                            <p className="text-xs text-muted-foreground">
                              Created:{" "}
                              {new Date(company.created_at).toLocaleString()}
                            </p>

                            <p className="mt-1 text-xs text-muted-foreground">
                              {company.slug}.stayops.co.uk
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant={isSelected ? "default" : "outline"}
                              onClick={() => setSelectedCompanyId(company.id)}
                            >
                              {isSelected ? "Selected" : "Manage"}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEditingCompany(company)}
                            >
                              Edit
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Manage selected company</CardTitle>
              <CardDescription>
                Invite users and manage roles for the selected workspace.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {!selectedCompany ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                  <p className="font-medium">No company selected</p>

                  <p className="mt-1 text-sm text-muted-foreground">
                    Choose a company from the list to manage its users.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="rounded-lg border bg-muted/40 p-4">
                    <p className="font-semibold">{selectedCompany.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {selectedCompany.slug}.stayops.co.uk
                    </p>
                  </div>

                  <form
                    onSubmit={inviteUserToSelectedCompany}
                    className="space-y-4"
                  >
                    <div className="space-y-2">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="manager@example.com"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Role</Label>
                        <select
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(e.target.value as AppRole)
                          }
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
                          onChange={(e) =>
                            setInviteDepartmentId(e.target.value)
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

                    <Button type="submit" disabled={inviteBusy}>
                      {inviteBusy ? "Sending..." : "Invite user"}
                    </Button>
                  </form>
                </div>
              )}
            </CardContent>
          </Card>

          {selectedCompany && (
            <Card>
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle>Company users</CardTitle>
                    <CardDescription>
                      View and manage users inside {selectedCompany.name}.
                    </CardDescription>
                  </div>

                  <Input
                    className="sm:max-w-xs"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search users..."
                  />
                </div>
              </CardHeader>

              <CardContent>
                {membersLoading ? (
                  <p className="text-sm text-muted-foreground">
                    Loading users...
                  </p>
                ) : filteredMembers.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="font-medium">No users found</p>

                    <p className="mt-1 text-sm text-muted-foreground">
                      Invite a user above or change your search.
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
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate font-semibold">
                                {member.full_name ?? "Unnamed user"}
                              </p>

                              <RoleBadge role={member.role ?? "staff"} />

                              <StatusBadge
                                status={member.employment_status}
                              />
                            </div>

                            <p className="mt-1 text-sm text-muted-foreground">
                              {member.email ?? "No email"}
                            </p>

                            {member.job_title && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {member.job_title}
                              </p>
                            )}
                          </div>

                          <div className="grid gap-3 lg:w-[520px] lg:grid-cols-2">
                            <div className="space-y-1">
                              <Label>Role</Label>
                              <select
                                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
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
                                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                value={member.department_id ?? ""}
                                onChange={(e) =>
                                  updateMemberDepartment(
                                    member.id,
                                    e.target.value,
                                  )
                                }
                              >
                                <option value="">No department</option>

                                {departments.map((department) => (
                                  <option
                                    key={department.id}
                                    value={department.id}
                                  >
                                    {department.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function cleanCompanySlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function createSlugFromName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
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
        active
          ? "bg-emerald-100 text-emerald-800"
          : "bg-slate-100 text-slate-700"
      }`}
    >
      {active ? "Active" : status}
    </span>
  );
}
