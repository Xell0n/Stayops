import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useMembership, hasRole } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/departments")({
  component: DepartmentsPage,
});

interface Department {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

const schema = z.object({
  name: z.string().trim().min(1, "Name required").max(100),
  description: z.string().trim().max(500).optional(),
});

function DepartmentsPage() {
  const { data: membership, isLoading: mLoading } = useMembership();
  const qc = useQueryClient();
  const companyId = membership?.company?.id;

  const canManage = hasRole(membership?.roles ?? [], "platform_admin", "company_admin", "manager");

  const canDelete = hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const { data: departments = [], isLoading } = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name, description, created_at")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const upsert = useMutation({
    mutationFn: async (input: { id?: string; name: string; description?: string }) => {
      if (!companyId) throw new Error("No company");

      if (input.id) {
        const existing = departments.find((department) => department.id === input.id);

        const { error } = await supabase
          .from("departments")
          .update({
            name: input.name,
            description: input.description ?? null,
          })
          .eq("id", input.id);

        if (error) throw error;

        await logMutationEvent({
          companyId,
          action: "department_updated",
          resourceType: "department",
          resourceId: input.id,
          resourceLabel: input.name,
          metadata: {
            oldName: existing?.name ?? null,
            newName: input.name,
            descriptionChanged: (existing?.description ?? "") !== (input.description ?? ""),
          },
        });
      } else {
        const { data: createdDepartment, error } = await supabase
          .from("departments")
          .insert({
            company_id: companyId,
            name: input.name,
            description: input.description ?? null,
          })
          .select("id")
          .single();

        if (error) throw error;

        await logMutationEvent({
          companyId,
          action: "department_created",
          resourceType: "department",
          resourceId: createdDepartment.id,
          resourceLabel: input.name,
          metadata: {
            hasDescription: Boolean(input.description),
          },
        });
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["departments", companyId] });
      toast.success("Department saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (department: Department) => {
      const confirmed = window.confirm(
        `Delete "${department.name}"?\n\nOnly delete this if it is no longer used by staff or forms.`,
      );

      if (!confirmed) return;

      const { error } = await supabase.from("departments").delete().eq("id", department.id);

      if (error) throw error;

      await logMutationEvent({
        companyId: companyId!,
        action: "department_deleted",
        resourceType: "department",
        resourceId: department.id,
        resourceLabel: department.name,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["departments", companyId] });
      toast.success("Department deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (mLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Departments</h1>
          <p className="text-sm text-muted-foreground">
            Organise staff, forms and operational areas for {membership.company.name}.
          </p>
        </div>

        {canManage && (
          <DepartmentDialog
            trigger={
              <Button size="sm">
                <Plus className="mr-1 h-4 w-4" />
                New department
              </Button>
            }
            onSubmit={(d) => upsert.mutateAsync(d)}
          />
        )}
      </div>

      {!canManage && (
        <Card>
          <CardHeader>
            <CardTitle>View only</CardTitle>
            <CardDescription>
              Only managers and admins can create or edit departments.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Departments" value={departments.length} description="Operational areas" />

        <StatCard
          title="Can edit"
          value={canManage ? "Yes" : "No"}
          description="Based on your role"
        />

        <StatCard
          title="Can delete"
          value={canDelete ? "Yes" : "No"}
          description="Admin permission"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Department list</CardTitle>
          <CardDescription>
            Departments can be used to group staff and control access later.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading departments...</p>
          ) : departments.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No departments yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {canManage
                  ? "Create your first department to organise your team."
                  : "No departments have been created yet."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {departments.map((department) => (
                <div
                  key={department.id}
                  className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                      <Building2 className="h-5 w-5" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{department.name}</p>
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          Department
                        </span>
                      </div>

                      {department.description ? (
                        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                          {department.description}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-muted-foreground">No description added.</p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 justify-end gap-2">
                    {canManage && (
                      <DepartmentDialog
                        initial={department}
                        trigger={
                          <Button size="sm" variant="outline">
                            <Pencil className="mr-1 h-4 w-4" />
                            Edit
                          </Button>
                        }
                        onSubmit={(input) =>
                          upsert.mutateAsync({
                            ...input,
                            id: department.id,
                          })
                        }
                      />
                    )}

                    {canDelete && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => remove.mutate(department)}
                      >
                        <Trash2 className="mr-1 h-4 w-4" />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DepartmentDialog({
  trigger,
  initial,
  onSubmit,
}: {
  trigger: React.ReactNode;
  initial?: Department;
  onSubmit: (input: { name: string; description?: string }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();

    const parsed = schema.safeParse({ name, description });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setBusy(true);

    try {
      await onSubmit({
        name: parsed.data.name,
        description: parsed.data.description,
      });

      setOpen(false);

      if (!initial) {
        setName("");
        setDescription("");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial ? "Edit department" : "New department"}</DialogTitle>
          <DialogDescription>
            Departments help organise staff, forms and operational areas.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="dep-name">Department name</Label>
            <Input
              id="dep-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Housekeeping, Maintenance, Reception..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="dep-desc">Description</Label>
            <Textarea
              id="dep-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this department is responsible for..."
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save department"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StatCard({
  title,
  value,
  description,
}: {
  title: string;
  value: number | string;
  description: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>

      <CardContent>
        <p className="text-3xl font-semibold">{value}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}
