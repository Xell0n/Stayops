import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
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
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/forms/")({
  component: FormsPage,
});

interface FormRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  created_at: string;
  department_id: string | null;
  departments?: {
    name: string;
  } | null;
}

interface Department {
  id: string;
  name: string;
}

function FormsPage() {
  const { data: membership } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canManageForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
    "manager",
  );

  const canDeleteForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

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

  const { data: forms = [], isLoading } = useQuery<FormRow[]>({
    queryKey: ["forms", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("forms")
        .select(`
          id,
          title,
          description,
          status,
          created_at,
          department_id,
          departments (
            name
          )
        `)
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
  });

  const filteredForms = useMemo(() => {
    const q = search.trim().toLowerCase();

    return forms.filter((form) => {
      const matchesSearch =
        !q ||
        form.title.toLowerCase().includes(q) ||
        form.description?.toLowerCase().includes(q) ||
        form.departments?.name?.toLowerCase().includes(q);

      const matchesDepartment =
        departmentFilter === "all" ||
        (departmentFilter === "none" && !form.department_id) ||
        form.department_id === departmentFilter;

      const matchesStatus =
        statusFilter === "all" || form.status === statusFilter;

      return matchesSearch && matchesDepartment && matchesStatus;
    });
  }, [forms, search, departmentFilter, statusFilter]);

  const updateFormStatus = async (
    form: FormRow,
    status: string,
  ) => {
    if (!companyId) {
      toast.error("Missing company");
      return;
    }

    const oldStatus = form.status;

    const { error } = await supabase
      .from("forms")
      .update({ status })
      .eq("id", form.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    await createCompanyAuditLog({
      companyId,
      action:
        status === "archived"
          ? "form_archived"
          : status === "published"
            ? "form_published"
            : "form_restored",
      targetType: "form",
      targetId: form.id,
      targetName: form.title,
      details: {
        oldStatus,
        newStatus: status,
      },
    });

    await qc.invalidateQueries({
      queryKey: ["forms", companyId],
    });

    await qc.invalidateQueries({
      queryKey: ["company-audit-logs", companyId],
    });

    toast.success(
      status === "archived"
        ? "Form archived"
        : status === "published"
          ? "Form published"
          : "Form restored",
    );
  };

  const deleteForm = async (form: FormRow) => {
    if (!companyId) {
      toast.error("Missing company");
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete "${form.title}"?\n\nThis only works if the form has no submissions.\n\nArchived forms with submissions should not be deleted.`,
    );

    if (!confirmed) return;

    try {
      const { data, error } = await supabase.functions.invoke(
        "delete-form",
        {
          body: {
            formId: form.id,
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
        action: "form_deleted",
        targetType: "form",
        targetId: form.id,
        targetName: form.title,
      });

      await qc.invalidateQueries({
        queryKey: ["forms", companyId],
      });

      await qc.invalidateQueries({
        queryKey: ["company-audit-logs", companyId],
      });

      toast.success("Form permanently deleted");
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to delete form";

      toast.error(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Forms & Checklists
          </h1>

          <p className="text-sm text-muted-foreground">
            Create, filter and manage operational forms and checklists.
          </p>
        </div>

        {canManageForms && (
          <Button asChild>
            <Link to="/forms/new">Create Form</Link>
          </Button>
        )}
      </div>

      {!canManageForms && (
        <Card>
          <CardHeader>
            <CardTitle>View only</CardTitle>

            <CardDescription>
              Only managers and admins can create or edit forms.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>

          <CardDescription>
            Filter checklists by department, status or keyword.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="grid gap-3 md:grid-cols-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search forms..."
            />

            <select
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="all">All departments</option>

              <option value="none">No department</option>

              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>

            <select
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">
          Loading forms...
        </p>
      ) : forms.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No forms yet</CardTitle>

            <CardDescription>
              Create your first checklist or operational form.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : filteredForms.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No matching forms</CardTitle>

            <CardDescription>
              Try changing the filters or search term.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3">Form</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredForms.map((form) => (
                <tr
                  key={form.id}
                  className="border-b last:border-0"
                >
                  <td className="px-4 py-4">
                    <p className="font-medium">{form.title}</p>

                    {form.description && (
                      <p className="text-sm text-muted-foreground">
                        {form.description}
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-4">
                    {form.departments?.name ?? "No department"}
                  </td>

                  <td className="px-4 py-4">
                    <StatusBadge status={form.status} />
                  </td>

                  <td className="px-4 py-4 text-muted-foreground">
                    {new Date(form.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canManageForms && (
                        <Button asChild variant="outline" size="sm">
                          <Link
                            to="/forms/$formId/edit"
                            params={{ formId: form.id }}
                          >
                            Edit
                          </Link>
                        </Button>
                      )}

                      {form.status === "published" && (
                        <Button asChild size="sm">
                          <Link
                            to="/forms/$formId/complete"
                            params={{ formId: form.id }}
                          >
                            Complete
                          </Link>
                        </Button>
                      )}

                      {canManageForms && form.status === "draft" && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            updateFormStatus(form, "published")
                          }
                        >
                          Publish
                        </Button>
                      )}

                      {canDeleteForms &&
                        form.status !== "archived" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateFormStatus(form, "archived")
                            }
                          >
                            Archive
                          </Button>
                        )}

                      {canDeleteForms &&
                        form.status === "archived" && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                updateFormStatus(form, "draft")
                              }
                            >
                              Restore
                            </Button>

                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={() => deleteForm(form)}
                            >
                              Delete
                            </Button>
                          </>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const className =
    status === "published"
      ? "bg-emerald-100 text-emerald-800"
      : status === "archived"
        ? "bg-slate-100 text-slate-700"
        : "bg-amber-100 text-amber-800";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {status}
    </span>
  );
}
