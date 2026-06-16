import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/maintenance-reports")({
  component: MaintenanceReportsPage,
});

interface Department {
  id: string;
  name: string;
}

interface StaffMember {
  id: string;
  full_name: string | null;
  email: string | null;
  job_title: string | null;
  department_id: string | null;
}

interface MaintenanceReport {
  id: string;
  title: string;
  location: string | null;
  description: string;
  priority: string;
  status: string;
  manager_notes: string | null;
  department_id: string | null;
  reported_by: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

function MaintenanceReportsPage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canManageReports =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin", "manager");

  const canDeleteReports =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [priority, setPriority] = useState("normal");
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["maintenance-departments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: staff = [] } = useQuery<StaffMember[]>({
    queryKey: ["maintenance-staff", companyId],
    enabled: !!companyId && canManageReports,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, job_title, department_id")
        .eq("company_id", companyId!)
        .eq("employment_status", "active")
        .order("full_name");

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: reports = [], isLoading } = useQuery<MaintenanceReport[]>({
    queryKey: ["maintenance-reports", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_reports")
        .select(
          "id, title, location, description, priority, status, manager_notes, department_id, reported_by, assigned_to, created_at, updated_at",
        )
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();

    return reports.filter((report) => {
      const departmentName =
        departments.find((department) => department.id === report.department_id)?.name ?? "";

      const assignedName =
        staff.find((member) => member.id === report.assigned_to)?.full_name ??
        staff.find((member) => member.id === report.assigned_to)?.email ??
        "";

      const matchesSearch =
        !q ||
        report.title.toLowerCase().includes(q) ||
        report.description.toLowerCase().includes(q) ||
        report.location?.toLowerCase().includes(q) ||
        report.status.toLowerCase().includes(q) ||
        report.priority.toLowerCase().includes(q) ||
        departmentName.toLowerCase().includes(q) ||
        assignedName.toLowerCase().includes(q);

      const matchesStatus = statusFilter === "all" || report.status === statusFilter;

      const matchesPriority = priorityFilter === "all" || report.priority === priorityFilter;

      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [reports, search, statusFilter, priorityFilter, departments, staff]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  const resetForm = () => {
    setTitle("");
    setLocation("");
    setDescription("");
    setDepartmentId("");
    setPriority("normal");
  };

  const createReport = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    if (title.trim().length < 2) {
      toast.error("Title is too short");
      return;
    }

    if (description.trim().length < 5) {
      toast.error("Description is too short");
      return;
    }

    setBusy(true);

    try {
      const { error } = await supabase.from("maintenance_reports").insert({
        company_id: companyId,
        department_id: departmentId || membership.profile?.department_id || null,
        reported_by: user.id,
        title: title.trim(),
        location: location.trim() || null,
        description: description.trim(),
        priority,
        status: "open",
      });

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "maintenance_report_created",
        resourceType: "maintenance_report",
        resourceLabel: title.trim(),
        metadata: {
          location: location.trim() || null,
          priority,
          departmentId: departmentId || membership.profile?.department_id || null,
        },
      });

      resetForm();
      await qc.invalidateQueries({
        queryKey: ["maintenance-reports", companyId],
      });

      toast.success("Maintenance report submitted");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const updateReport = async (reportId: string, updates: Partial<MaintenanceReport>) => {
    if (!canManageReports) {
      toast.error("Only managers and admins can update reports");
      return;
    }

    const { error } = await supabase
      .from("maintenance_reports")
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reportId)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    const report = reports.find((item) => item.id === reportId);
    await logMutationEvent({
      companyId: companyId!,
      action: "maintenance_report_updated",
      resourceType: "maintenance_report",
      resourceId: reportId,
      resourceLabel: report?.title ?? "Maintenance report",
      metadata: {
        updatedFields: Object.keys(updates),
        status: updates.status,
        priority: updates.priority,
        departmentId: updates.department_id,
        assignedTo: updates.assigned_to,
        managerNotesChanged: Object.prototype.hasOwnProperty.call(updates, "manager_notes"),
      },
    });

    await qc.invalidateQueries({
      queryKey: ["maintenance-reports", companyId],
    });

    toast.success("Report updated");
  };

  const deleteReport = async (reportId: string) => {
    if (!canDeleteReports) {
      toast.error("Only admins can delete reports");
      return;
    }

    const confirmed = window.confirm("Permanently delete this report? This cannot be undone.");

    if (!confirmed) return;

    const { error } = await supabase
      .from("maintenance_reports")
      .delete()
      .eq("id", reportId)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    const report = reports.find((item) => item.id === reportId);
    await logMutationEvent({
      companyId: companyId!,
      action: "maintenance_report_deleted",
      resourceType: "maintenance_report",
      resourceId: reportId,
      resourceLabel: report?.title ?? "Maintenance report",
      metadata: {
        status: report?.status,
        priority: report?.priority,
      },
    });

    await qc.invalidateQueries({
      queryKey: ["maintenance-reports", companyId],
    });

    toast.success("Report deleted");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Maintenance Reports</h1>

        <p className="text-sm text-muted-foreground">
          Report maintenance issues and assign follow-up tasks to staff.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report an issue</CardTitle>
          <CardDescription>
            Staff can report problems for managers to review and assign.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={createReport} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Issue title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Example: Broken shower in Room 4"
                />
              </div>

              <div className="space-y-2">
                <Label>Location</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Room 4, Spa, Kitchen, Reception..."
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Department</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                >
                  <option value="">Use my department / no department</option>

                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label>Priority</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={5}
                placeholder="Describe the issue clearly..."
              />
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit report"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Reported issues</CardTitle>
              <CardDescription>
                Managers and admins can edit, assign and update reports.
              </CardDescription>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reports..."
              />

              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All status</option>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
              </select>

              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">All priorities</option>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading maintenance reports...</p>
          ) : filteredReports.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No reports found</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Maintenance reports will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => (
                <ReportCard
                  key={report.id}
                  report={report}
                  departments={departments}
                  staff={staff}
                  canManageReports={canManageReports}
                  canDeleteReports={canDeleteReports}
                  onUpdate={updateReport}
                  onDelete={deleteReport}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ReportCard({
  report,
  departments,
  staff,
  canManageReports,
  canDeleteReports,
  onUpdate,
  onDelete,
}: {
  report: MaintenanceReport;
  departments: Department[];
  staff: StaffMember[];
  canManageReports: boolean;
  canDeleteReports: boolean;
  onUpdate: (reportId: string, updates: Partial<MaintenanceReport>) => Promise<void>;
  onDelete: (reportId: string) => Promise<void>;
}) {
  const assignedUser = staff.find((member) => member.id === report.assigned_to);
  const department = departments.find((item) => item.id === report.department_id);

  const [managerNotes, setManagerNotes] = useState(report.manager_notes ?? "");

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{report.title}</p>
            <StatusBadge status={report.status} />
            <PriorityBadge priority={report.priority} />
          </div>

          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
            {report.description}
          </p>

          <div className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
            <p>
              <span className="font-medium text-foreground">Location:</span>{" "}
              {report.location || "Not specified"}
            </p>

            <p>
              <span className="font-medium text-foreground">Department:</span>{" "}
              {department?.name || "Not set"}
            </p>

            <p>
              <span className="font-medium text-foreground">Assigned:</span>{" "}
              {assignedUser?.full_name || assignedUser?.email || "Unassigned"}
            </p>

            <p>
              <span className="font-medium text-foreground">Created:</span>{" "}
              {new Date(report.created_at).toLocaleString()}
            </p>
          </div>
        </div>

        {canDeleteReports && (
          <Button size="sm" variant="destructive" onClick={() => onDelete(report.id)}>
            Delete
          </Button>
        )}
      </div>

      {canManageReports && (
        <div className="mt-4 rounded-lg bg-muted/50 p-4">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="space-y-2">
              <Label>Status</Label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={report.status}
                onChange={(e) => onUpdate(report.id, { status: e.target.value })}
              >
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label>Priority</Label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={report.priority}
                onChange={(e) => onUpdate(report.id, { priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label>Department</Label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={report.department_id ?? ""}
                onChange={(e) =>
                  onUpdate(report.id, {
                    department_id: e.target.value || null,
                  })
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

            <div className="space-y-2">
              <Label>Assign to staff</Label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={report.assigned_to ?? ""}
                onChange={(e) =>
                  onUpdate(report.id, {
                    assigned_to: e.target.value || null,
                  })
                }
              >
                <option value="">Unassigned</option>

                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name || member.email || "Unnamed user"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Label>Manager notes</Label>
            <Textarea
              value={managerNotes}
              onChange={(e) => setManagerNotes(e.target.value)}
              rows={3}
              placeholder="Add internal manager notes..."
            />

            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onUpdate(report.id, {
                  manager_notes: managerNotes.trim() || null,
                })
              }
            >
              Save manager notes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const className =
    status === "resolved"
      ? "bg-emerald-100 text-emerald-800"
      : status === "in_progress"
        ? "bg-blue-100 text-blue-800"
        : "bg-slate-100 text-slate-700";

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {formatLabel(status)}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const className =
    priority === "urgent"
      ? "bg-red-100 text-red-800"
      : priority === "important"
        ? "bg-amber-100 text-amber-800"
        : priority === "low"
          ? "bg-slate-100 text-slate-700"
          : "bg-blue-100 text-blue-800";

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {formatLabel(priority)}
    </span>
  );
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}
