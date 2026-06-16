import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent, logPrintEvent, logViewEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/handovers")({
  component: HandoversPage,
});

type ShiftType = "Day" | "Evening" | "Night";

interface Handover {
  id: string;
  shift_date: string;
  shift_type: ShiftType;
  duty_manager: string | null;
  overall_shift_summary: string | null;
  guest_issues: string | null;
  maintenance_issues: string | null;
  staffing_issues: string | null;
  incidents_accidents: string | null;
  tasks_outstanding: string | null;
  notes_for_next_manager: string | null;
  created_at: string;
}

function HandoversPage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canViewHandovers =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "manager");

  const canManageHandovers =
    Boolean(membership?.isPlatformAdmin) || Boolean(membership?.isCompanyAdmin);

  const [shiftDate, setShiftDate] = useState("");
  const [shiftType, setShiftType] = useState<ShiftType>("Day");
  const [dutyManager, setDutyManager] = useState("");
  const [overallShiftSummary, setOverallShiftSummary] = useState("");
  const [guestIssues, setGuestIssues] = useState("");
  const [maintenanceIssues, setMaintenanceIssues] = useState("");
  const [staffingIssues, setStaffingIssues] = useState("");
  const [incidentsAccidents, setIncidentsAccidents] = useState("");
  const [tasksOutstanding, setTasksOutstanding] = useState("");
  const [notesForNextManager, setNotesForNextManager] = useState("");
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [shiftFilter, setShiftFilter] = useState<"all" | ShiftType>("all");
  const [selectedHandover, setSelectedHandover] = useState<Handover | null>(null);

  const { data: handovers = [], isLoading } = useQuery<Handover[]>({
    queryKey: ["handovers", companyId],
    enabled: !!companyId && canViewHandovers,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("handover_notes")
        .select(
          `
          id,
          shift_date,
          shift_type,
          duty_manager,
          overall_shift_summary,
          guest_issues,
          maintenance_issues,
          staffing_issues,
          incidents_accidents,
          tasks_outstanding,
          notes_for_next_manager,
          created_at
        `,
        )
        .eq("company_id", companyId!)
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const filteredHandovers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return handovers.filter((handover) => {
      const matchesSearch =
        !q ||
        handover.shift_date?.toLowerCase().includes(q) ||
        handover.shift_type?.toLowerCase().includes(q) ||
        handover.duty_manager?.toLowerCase().includes(q) ||
        handover.overall_shift_summary?.toLowerCase().includes(q) ||
        handover.guest_issues?.toLowerCase().includes(q) ||
        handover.maintenance_issues?.toLowerCase().includes(q) ||
        handover.staffing_issues?.toLowerCase().includes(q) ||
        handover.incidents_accidents?.toLowerCase().includes(q) ||
        handover.tasks_outstanding?.toLowerCase().includes(q) ||
        handover.notes_for_next_manager?.toLowerCase().includes(q);

      const matchesShift = shiftFilter === "all" || handover.shift_type === shiftFilter;

      return matchesSearch && matchesShift;
    });
  }, [handovers, search, shiftFilter]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!canViewHandovers) {
    return <Navigate to="/dashboard" />;
  }

  const resetForm = () => {
    setShiftDate("");
    setShiftType("Day");
    setDutyManager("");
    setOverallShiftSummary("");
    setGuestIssues("");
    setMaintenanceIssues("");
    setStaffingIssues("");
    setIncidentsAccidents("");
    setTasksOutstanding("");
    setNotesForNextManager("");
  };

  const createHandover = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    if (!shiftDate) {
      toast.error("Shift date is required");
      return;
    }

    if (!dutyManager.trim()) {
      toast.error("Duty manager is required");
      return;
    }

    setBusy(true);

    try {
      const { error } = await supabase.from("handover_notes").insert({
        company_id: companyId,
        title: `${shiftDate} ${shiftType} Shift Handover`,
        note: overallShiftSummary.trim() || "Shift handover",
        shift_date: shiftDate,
        shift_type: shiftType,
        duty_manager: dutyManager.trim(),
        overall_shift_summary: overallShiftSummary.trim() || null,
        guest_issues: guestIssues.trim() || null,
        maintenance_issues: maintenanceIssues.trim() || null,
        staffing_issues: staffingIssues.trim() || null,
        incidents_accidents: incidentsAccidents.trim() || null,
        tasks_outstanding: tasksOutstanding.trim() || null,
        notes_for_next_manager: notesForNextManager.trim() || null,
        priority: "normal",
        created_by: user.id,
      });

      if (error) throw error;

      await logMutationEvent({
        companyId,
        action: "handover_created",
        resourceType: "handover",
        resourceLabel: `${shiftDate} ${shiftType} Shift Handover`,
        metadata: {
          shiftDate,
          shiftType,
          dutyManager: dutyManager.trim(),
        },
      });

      resetForm();
      await qc.invalidateQueries({ queryKey: ["handovers", companyId] });

      toast.success("Shift handover saved");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const archiveHandover = async (handover: Handover) => {
    if (!canManageHandovers || !user) {
      toast.error("Only admins can archive handovers");
      return;
    }

    const confirmed = window.confirm("Archive this handover?");
    if (!confirmed) return;

    const { error } = await supabase
      .from("handover_notes")
      .update({
        archived_at: new Date().toISOString(),
        archived_by: user.id,
      })
      .eq("id", handover.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "handover_archived",
      resourceType: "handover",
      resourceId: handover.id,
      resourceLabel: `${handover.shift_date} ${handover.shift_type} Shift Handover`,
      metadata: {
        shiftDate: handover.shift_date,
        shiftType: handover.shift_type,
      },
    });

    if (selectedHandover?.id === handover.id) {
      setSelectedHandover(null);
    }

    await qc.invalidateQueries({ queryKey: ["handovers", companyId] });
    await qc.invalidateQueries({
      queryKey: ["archived-handovers", companyId],
    });

    toast.success("Handover archived");
  };

  const viewHandover = async (handover: Handover) => {
    setSelectedHandover(handover);
    await logViewEvent({
      companyId: companyId!,
      resourceType: "handover",
      resourceId: handover.id,
      resourceLabel: `${handover.shift_date} ${handover.shift_type} Shift Handover`,
    });
  };

  const printHandover = async (handover: Handover) => {
    await logPrintEvent({
      companyId: companyId!,
      resourceType: "handover",
      resourceId: handover.id,
      resourceLabel: `${handover.shift_date} ${handover.shift_type} Shift Handover`,
    });
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Duty Manager Handovers</h1>

            <p className="text-sm text-muted-foreground">
              Record shift information and pass important updates to the next duty manager.
            </p>
          </div>

          <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search handovers..."
            />

            <select
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value as "all" | ShiftType)}
            >
              <option value="all">All shifts</option>
              <option value="Day">Day</option>
              <option value="Evening">Evening</option>
              <option value="Night">Night</option>
            </select>

            {canManageHandovers && (
              <Button asChild variant="outline">
                <Link to="/handovers/archived">Archived</Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>New shift handover</CardTitle>
          <CardDescription>Complete this at the end of your shift.</CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={createHandover} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Shift date">
                <Input
                  type="date"
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                />
              </Field>

              <Field label="Shift type">
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as ShiftType)}
                >
                  <option value="Day">Day</option>
                  <option value="Evening">Evening</option>
                  <option value="Night">Night</option>
                </select>
              </Field>

              <Field label="Duty manager">
                <Input
                  value={dutyManager}
                  onChange={(e) => setDutyManager(e.target.value)}
                  placeholder="Manager name"
                />
              </Field>
            </div>

            <TextAreaField
              label="Overall shift summary"
              value={overallShiftSummary}
              onChange={setOverallShiftSummary}
              placeholder="Briefly summarise how the shift went..."
            />

            <TextAreaField
              label="Guest issues"
              value={guestIssues}
              onChange={setGuestIssues}
              placeholder="Guest complaints, requests, late arrivals, special requirements..."
            />

            <TextAreaField
              label="Maintenance issues"
              value={maintenanceIssues}
              onChange={setMaintenanceIssues}
              placeholder="Broken items, room issues, urgent maintenance..."
            />

            <TextAreaField
              label="Staffing issues"
              value={staffingIssues}
              onChange={setStaffingIssues}
              placeholder="Sickness, lateness, cover issues, staffing concerns..."
            />

            <TextAreaField
              label="Incidents / accidents"
              value={incidentsAccidents}
              onChange={setIncidentsAccidents}
              placeholder="Any incidents, accidents, security concerns, safeguarding concerns..."
            />

            <TextAreaField
              label="Tasks still outstanding"
              value={tasksOutstanding}
              onChange={setTasksOutstanding}
              placeholder="Tasks that still need completing by the next shift..."
            />

            <TextAreaField
              label="Important notes for next duty manager"
              value={notesForNextManager}
              onChange={setNotesForNextManager}
              placeholder="Anything important the next duty manager must know..."
            />

            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save Handover"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Saved handovers</CardTitle>
          <CardDescription>View, print or archive previous duty manager handovers.</CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading handovers...</p>
          ) : handovers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No handovers yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Shift handovers will appear here.
              </p>
            </div>
          ) : filteredHandovers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No matching handovers</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try changing the search or shift filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Duty manager</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredHandovers.map((handover) => (
                    <tr key={handover.id} className="border-b last:border-0">
                      <td className="px-4 py-4">
                        <p className="font-medium">{handover.shift_date}</p>
                        <ShiftBadge shift={handover.shift_type} />
                      </td>

                      <td className="px-4 py-4">{handover.duty_manager ?? "Unknown"}</td>

                      <td className="max-w-[360px] px-4 py-4 text-muted-foreground">
                        <p className="truncate">{handover.overall_shift_summary || "No summary"}</p>
                      </td>

                      <td className="px-4 py-4 text-muted-foreground">
                        {new Date(handover.created_at).toLocaleString()}
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => viewHandover(handover)}
                          >
                            View / Print
                          </Button>

                          {canManageHandovers && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => archiveHandover(handover)}
                            >
                              Archive
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedHandover && (
        <HandoverModal
          handover={selectedHandover}
          onClose={() => setSelectedHandover(null)}
          onPrint={() => printHandover(selectedHandover)}
        />
      )}
    </div>
  );
}

function HandoverModal({
  handover,
  onClose,
  onPrint,
}: {
  handover: Handover;
  onClose: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:static print:block print:bg-white print:p-0">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border bg-background p-6 shadow-xl print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
        <div className="mb-4 flex items-start justify-between gap-4 print:hidden">
          <div>
            <h2 className="text-xl font-semibold">Handover details</h2>
            <p className="text-sm text-muted-foreground">Review or print this shift handover.</p>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" onClick={onPrint}>
              Print
            </Button>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>

        <div className="hidden print:block">
          <h1 className="text-2xl font-bold">Duty Manager Handover</h1>
          <p className="mb-6 text-sm">Generated by StayOps on {new Date().toLocaleString()}</p>
        </div>

        <div className="space-y-5">
          <div className="rounded-lg border p-4 print:rounded-none print:border">
            <h3 className="text-lg font-semibold">
              {handover.shift_date} · {handover.shift_type} Shift
            </h3>
            <p className="text-sm text-muted-foreground">
              Duty manager: {handover.duty_manager ?? "Unknown"} · Created{" "}
              {new Date(handover.created_at).toLocaleString()}
            </p>
          </div>

          <PrintRow title="Overall shift summary" value={handover.overall_shift_summary} />
          <PrintRow title="Guest issues" value={handover.guest_issues} />
          <PrintRow title="Maintenance issues" value={handover.maintenance_issues} />
          <PrintRow title="Staffing issues" value={handover.staffing_issues} />
          <PrintRow title="Incidents / accidents" value={handover.incidents_accidents} />
          <PrintRow title="Tasks still outstanding" value={handover.tasks_outstanding} />
          <PrintRow
            title="Important notes for next duty manager"
            value={handover.notes_for_next_manager}
          />
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function PrintRow({ title, value }: { title: string; value: string | null }) {
  return (
    <div className="rounded-lg border p-4 print:rounded-none">
      <p className="mb-1 font-medium">{title}</p>
      <p className="whitespace-pre-wrap text-sm text-muted-foreground print:text-black">
        {value || "No notes recorded."}
      </p>
    </div>
  );
}

function ShiftBadge({ shift }: { shift: ShiftType }) {
  const className =
    shift === "Day"
      ? "bg-blue-100 text-blue-800"
      : shift === "Evening"
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-100 text-slate-700";

  return (
    <span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {shift}
    </span>
  );
}
