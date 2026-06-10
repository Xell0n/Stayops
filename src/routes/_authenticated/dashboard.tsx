import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ClipboardCheck,
  ClipboardList,
  FileText,
  Hotel,
  Star,
  UserPlus,
  Wrench,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
});

interface InHouseRow {
  id: string;
  guest_name: string;
  new_guest: "No" | "Yes" | "VIP";
  status: string;
  rooms?: { name: string } | null;
}

interface HandoverRow {
  id: string;
  shift_date: string | null;
  shift_type: string | null;
  duty_manager: string | null;
  created_at: string;
}

interface SubmissionRow {
  id: string;
  submitted_at: string;
  forms?: { title: string } | null;
  rooms?: { name: string } | null;
}

interface MaintenanceReport {
  id: string;
  title: string;
  location: string | null;
  priority: string;
  status: string;
  assigned_to: string | null;
  created_at: string;
}

interface ShiftNote {
  id: string;
  title: string;
  note: string;
  priority: string;
  created_at: string;
  shift_note_departments: {
    department_id: string;
  }[];
}

function DashboardPage() {
  const { data, isLoading } = useMembership();
  const companyId = data?.company?.id;
  const userDepartmentId = data?.profile?.department_id ?? null;

  const canViewHandovers =
    Boolean(data?.isPlatformAdmin) ||
    Boolean(data?.isCompanyAdmin) ||
    hasRole(data?.roles ?? [], "platform_admin", "company_admin", "manager");

  const canManage =
    Boolean(data?.isPlatformAdmin) ||
    Boolean(data?.isCompanyAdmin) ||
    hasRole(data?.roles ?? [], "platform_admin", "company_admin", "manager");

  const canViewAllShiftNotes =
    Boolean(data?.isPlatformAdmin) ||
    Boolean(data?.isCompanyAdmin) ||
    hasRole(data?.roles ?? [], "manager");

  const { data: inHouseRows = [] } = useQuery<InHouseRow[]>({
    queryKey: ["dashboard-in-house", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("in_house_daily")
        .select("id, guest_name, new_guest, status, rooms(name)")
        .eq("company_id", companyId!)
        .eq("status", "active");

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: handovers = [] } = useQuery<HandoverRow[]>({
    queryKey: ["dashboard-handovers", companyId],
    enabled: !!companyId && canViewHandovers,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("handover_notes")
        .select("id, shift_date, shift_type, duty_manager, created_at")
        .eq("company_id", companyId!)
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(4);

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: submissions = [] } = useQuery<SubmissionRow[]>({
    queryKey: ["dashboard-submissions", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("form_submissions")
        .select("id, submitted_at, forms(title), rooms(name)")
        .eq("company_id", companyId!)
        .order("submitted_at", { ascending: false })
        .limit(5);

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: maintenanceReports = [] } = useQuery<MaintenanceReport[]>({
    queryKey: ["dashboard-maintenance", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_reports")
        .select("id, title, location, priority, status, assigned_to, created_at")
        .eq("company_id", companyId!)
        .neq("status", "resolved")
        .order("created_at", { ascending: false })
        .limit(6);

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: allShiftNotes = [] } = useQuery<ShiftNote[]>({
    queryKey: [
      "dashboard-shift-notes",
      companyId,
      canViewAllShiftNotes,
      userDepartmentId,
    ],
    enabled:
      !!companyId &&
      (canViewAllShiftNotes || Boolean(userDepartmentId)),
    queryFn: async () => {
      let query = supabase
        .from("shift_notes")
        .select(
          canViewAllShiftNotes
            ? `
          id,
          title,
          note,
          priority,
          created_at,
          shift_note_departments (
            department_id
          )
        `
            : `
          id,
          title,
          note,
          priority,
          created_at,
          shift_note_departments!inner (
            department_id
          )
        `,
        )
        .eq("company_id", companyId!)
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (!canViewAllShiftNotes && userDepartmentId) {
        query = query.eq(
          "shift_note_departments.department_id",
          userDepartmentId,
        );
      }

      const { data, error } = await query;

      if (error) throw error;
      return data ?? [];
    },
  });

  const shiftNotes = useMemo(() => {
    if (canViewAllShiftNotes) {
      return allShiftNotes.slice(0, 4);
    }

    if (!userDepartmentId) {
      return [];
    }

    return allShiftNotes
      .filter((note) =>
        note.shift_note_departments.some(
          (row) => row.department_id === userDepartmentId,
        ),
      )
      .slice(0, 4);
  }, [allShiftNotes, canViewAllShiftNotes, userDepartmentId]);

  const vipGuests = inHouseRows.filter((row) => row.new_guest === "VIP").length;
  const newGuests = inHouseRows.filter((row) => row.new_guest === "Yes").length;

  const urgentMaintenance = maintenanceReports.filter(
    (report) => report.priority === "urgent",
  ).length;

  const openMaintenance = maintenanceReports.filter(
    (report) => report.status === "open",
  ).length;

  const importantShiftNotes = shiftNotes.filter(
    (note) => note.priority === "urgent" || note.priority === "important",
  ).length;

  const roleText = useMemo(() => {
    if (!data?.roles?.length) return "No role";
    return data.roles.map(formatLabel).join(", ");
  }, [data?.roles]);

  if (isLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (data?.isPlatformAdmin && !data.profile?.company_id) {
    return <Navigate to="/platform/companies" />;
  }

  if (!data?.company) {
    return <Navigate to="/onboarding" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-6 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Welcome back</p>

          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            {data.profile?.full_name ?? "there"}
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            {data.company.name} · {roleText}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/maintenance-reports">Report Maintenance</Link>
          </Button>

          <Button asChild variant="outline">
            <Link to="/shift-notes">View Shift Notes</Link>
          </Button>

          <Button asChild>
            <Link to="/forms">Complete Checklist</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Hotel className="h-5 w-5" />}
          title="In-house guests"
          value={inHouseRows.length}
          description={`${newGuests} new · ${vipGuests} VIP`}
        />

        <StatCard
          icon={<Wrench className="h-5 w-5" />}
          title="Open maintenance"
          value={openMaintenance}
          description={`${urgentMaintenance} urgent issue(s)`}
        />

        <StatCard
          icon={<FileText className="h-5 w-5" />}
          title="Shift notes"
          value={shiftNotes.length}
          description={`${importantShiftNotes} important note(s)`}
        />

        <StatCard
          icon={<ClipboardList className="h-5 w-5" />}
          title="Recent submissions"
          value={submissions.length}
          description="Latest completed forms"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle>Maintenance requiring attention</CardTitle>
              <CardDescription>
                Open and in-progress maintenance reports.
              </CardDescription>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link to="/maintenance-reports">Open</Link>
            </Button>
          </CardHeader>

          <CardContent>
            {maintenanceReports.length === 0 ? (
              <EmptyState
                title="No active maintenance issues"
                description="New maintenance reports will appear here."
              />
            ) : (
              <div className="space-y-3">
                {maintenanceReports.map((report) => (
                  <div
                    key={report.id}
                    className="rounded-xl border p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{report.title}</p>
                      <PriorityBadge priority={report.priority} />
                      <StatusBadge status={report.status} />
                    </div>

                    <p className="mt-1 text-muted-foreground">
                      {report.location || "No location specified"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle>Recent Shift Notes</CardTitle>
              <CardDescription>Latest operational notes.</CardDescription>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link to="/shift-notes">Open</Link>
            </Button>
          </CardHeader>

          <CardContent>
            {shiftNotes.length === 0 ? (
              <EmptyState
                title="No shift notes"
                description="Department notes will appear here."
              />
            ) : (
              <div className="space-y-3">
                {shiftNotes.map((note) => (
                  <div key={note.id} className="rounded-xl border p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{note.title}</p>
                      <PriorityBadge priority={note.priority} />
                    </div>

                    <p className="mt-1 line-clamp-2 text-muted-foreground">
                      {note.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle>Today’s In-House</CardTitle>
              <CardDescription>
                Active occupied rooms and current guests.
              </CardDescription>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link to="/in-house">Open</Link>
            </Button>
          </CardHeader>

          <CardContent>
            {inHouseRows.length === 0 ? (
              <EmptyState
                title="No active guests"
                description="Add guests to the In-House Daily to see them here."
              />
            ) : (
              <div className="space-y-3">
                {inHouseRows.slice(0, 6).map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-4 rounded-xl border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {row.rooms?.name ?? "No room"} · {row.guest_name}
                      </p>
                      <p className="text-muted-foreground">
                        Guest type: {formatGuestType(row.new_guest)}
                      </p>
                    </div>

                    <GuestBadge type={row.new_guest} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {canViewHandovers && (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between">
              <div>
                <CardTitle>Recent Handovers</CardTitle>
                <CardDescription>Latest duty manager updates.</CardDescription>
              </div>

              <Button asChild variant="outline" size="sm">
                <Link to="/handovers">Open</Link>
              </Button>
            </CardHeader>

            <CardContent>
              {handovers.length === 0 ? (
                <EmptyState
                  title="No handovers yet"
                  description="Saved shift handovers will appear here."
                />
              ) : (
                <div className="space-y-3">
                  {handovers.map((handover) => (
                    <div
                      key={handover.id}
                      className="rounded-xl border p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium">
                          {handover.shift_date ?? "No date"} ·{" "}
                          {handover.shift_type ?? "Shift"}
                        </p>

                        <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
                      </div>

                      <p className="mt-1 text-muted-foreground">
                        Duty manager: {handover.duty_manager ?? "Unknown"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between">
          <div>
            <CardTitle>Recent Completed Checklists</CardTitle>
            <CardDescription>
              Latest submitted forms, room checks and operational records.
            </CardDescription>
          </div>

          <Button asChild variant="outline" size="sm">
            <Link to="/submissions">Open</Link>
          </Button>
        </CardHeader>

        <CardContent>
          {submissions.length === 0 ? (
            <EmptyState
              title="No completed checklists"
              description="Completed forms will appear here once staff submit them."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border">
              <table className="w-full min-w-[700px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Checklist</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Submitted</th>
                  </tr>
                </thead>

                <tbody>
                  {submissions.map((submission) => (
                    <tr key={submission.id} className="border-b last:border-0">
                      <td className="px-4 py-4">
                        <p className="font-medium">
                          {submission.forms?.title ?? "Untitled checklist"}
                        </p>
                      </td>

                      <td className="px-4 py-4">
                        {submission.rooms?.name ?? "No room"}
                      </td>

                      <td className="px-4 py-4 text-muted-foreground">
                        {new Date(submission.submitted_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  icon,
  title,
  value,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  value: number;
  description: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="mt-3 text-3xl font-semibold">{value}</p>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>

          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-dashed p-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function GuestBadge({ type }: { type: "No" | "Yes" | "VIP" }) {
  const className =
    type === "VIP"
      ? "bg-purple-100 text-purple-800"
      : type === "Yes"
        ? "bg-blue-100 text-blue-800"
        : "bg-slate-100 text-slate-700";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {formatGuestType(type)}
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
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {formatLabel(priority)}
    </span>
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
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {formatLabel(status)}
    </span>
  );
}

function formatGuestType(type: "No" | "Yes" | "VIP") {
  if (type === "VIP") return "VIP";
  if (type === "Yes") return "New guest";
  return "Returning";
}

function formatLabel(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
