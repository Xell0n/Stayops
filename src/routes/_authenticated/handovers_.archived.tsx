import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMembership } from "@/hooks/use-membership";
import { logMutationEvent, logPrintEvent, logViewEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/handovers_/archived")({
  component: ArchivedHandoversPage,
});

type ShiftType = "Day" | "Evening" | "Night";

interface ArchivedHandover {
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
  archived_at: string | null;
}

function ArchivedHandoversPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const isAdmin = Boolean(membership?.isPlatformAdmin) || Boolean(membership?.isCompanyAdmin);

  const [search, setSearch] = useState("");
  const [selectedHandover, setSelectedHandover] = useState<ArchivedHandover | null>(null);

  const { data: handovers = [], isLoading } = useQuery<ArchivedHandover[]>({
    queryKey: ["archived-handovers", companyId],
    enabled: !!companyId && isAdmin,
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
          created_at,
          archived_at
        `,
        )
        .eq("company_id", companyId!)
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const filteredHandovers = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return handovers;

    return handovers.filter((handover) => {
      return (
        handover.shift_date?.toLowerCase().includes(q) ||
        handover.shift_type?.toLowerCase().includes(q) ||
        handover.duty_manager?.toLowerCase().includes(q) ||
        handover.overall_shift_summary?.toLowerCase().includes(q) ||
        handover.guest_issues?.toLowerCase().includes(q) ||
        handover.maintenance_issues?.toLowerCase().includes(q) ||
        handover.staffing_issues?.toLowerCase().includes(q) ||
        handover.incidents_accidents?.toLowerCase().includes(q) ||
        handover.tasks_outstanding?.toLowerCase().includes(q) ||
        handover.notes_for_next_manager?.toLowerCase().includes(q)
      );
    });
  }, [handovers, search]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" />;
  }

  const restoreHandover = async (handover: ArchivedHandover) => {
    const { error } = await supabase
      .from("handover_notes")
      .update({
        archived_at: null,
        archived_by: null,
      })
      .eq("id", handover.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "handover_restored",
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

    await qc.invalidateQueries({ queryKey: ["archived-handovers", companyId] });
    await qc.invalidateQueries({ queryKey: ["handovers", companyId] });

    toast.success("Handover restored");
  };

  const deleteHandover = async (handover: ArchivedHandover) => {
    const confirmed = window.confirm(
      "Permanently delete this archived handover? This cannot be undone.",
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("handover_notes")
      .delete()
      .eq("id", handover.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "handover_deleted",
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

    await qc.invalidateQueries({ queryKey: ["archived-handovers", companyId] });

    toast.success("Handover permanently deleted");
  };

  const viewHandover = async (handover: ArchivedHandover) => {
    setSelectedHandover(handover);
    await logViewEvent({
      companyId: companyId!,
      resourceType: "handover",
      resourceId: handover.id,
      resourceLabel: `${handover.shift_date} ${handover.shift_type} Shift Handover`,
      metadata: { archived: true },
    });
  };

  const printHandover = async (handover: ArchivedHandover) => {
    await logPrintEvent({
      companyId: companyId!,
      resourceType: "handover",
      resourceId: handover.id,
      resourceLabel: `${handover.shift_date} ${handover.shift_type} Shift Handover`,
      metadata: { archived: true },
    });
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Archived Handovers</h1>

            <p className="text-sm text-muted-foreground">
              View, restore or permanently delete archived duty manager handovers.
            </p>
          </div>

          <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search archived handovers..."
            />

            <Button asChild variant="outline">
              <Link to="/handovers">Back to handovers</Link>
            </Button>
          </div>
        </div>
      </div>

      <Card className="print:hidden">
        <CardHeader>
          <CardTitle>Archived handovers</CardTitle>
          <CardDescription>These are hidden from the main handovers page.</CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading archived handovers...</p>
          ) : handovers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No archived handovers</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Archived handovers will appear here.
              </p>
            </div>
          ) : filteredHandovers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No matching archived handovers</p>
              <p className="mt-1 text-sm text-muted-foreground">Try changing your search.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Duty manager</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="px-4 py-3">Archived</th>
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
                        {handover.archived_at
                          ? new Date(handover.archived_at).toLocaleString()
                          : "Unknown"}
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

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => restoreHandover(handover)}
                          >
                            Restore
                          </Button>

                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => deleteHandover(handover)}
                          >
                            Delete
                          </Button>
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
  handover: ArchivedHandover;
  onClose: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:static print:block print:bg-white print:p-0">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border bg-background p-6 shadow-xl print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
        <div className="mb-4 flex items-start justify-between gap-4 print:hidden">
          <div>
            <h2 className="text-xl font-semibold">Archived handover details</h2>
            <p className="text-sm text-muted-foreground">
              Review or print this archived shift handover.
            </p>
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
          <h1 className="text-2xl font-bold">Archived Duty Manager Handover</h1>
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
            <p className="text-sm text-muted-foreground">
              Archived:{" "}
              {handover.archived_at ? new Date(handover.archived_at).toLocaleString() : "Unknown"}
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
