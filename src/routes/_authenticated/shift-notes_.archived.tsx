import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/shift-notes_/archived")({
  component: ArchivedShiftNotesPage,
});

interface ShiftNoteDepartment {
  department_id: string;
  departments: {
    id: string;
    name: string;
  } | null;
}

interface ShiftNote {
  id: string;
  title: string;
  note: string;
  priority: string;
  created_at: string;
  archived_at: string | null;
  shift_note_departments: ShiftNoteDepartment[];
}

function ArchivedShiftNotesPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canManageNotes =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const [search, setSearch] = useState("");

  const { data: notes = [], isLoading } = useQuery<ShiftNote[]>({
    queryKey: ["archived-shift-notes", companyId],
    enabled: !!companyId && canManageNotes,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shift_notes")
        .select(
          `
          id,
          title,
          note,
          priority,
          created_at,
          archived_at,
          shift_note_departments (
            department_id,
            departments (
              id,
              name
            )
          )
        `,
        )
        .eq("company_id", companyId!)
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return notes;

    return notes.filter((item) => {
      const departmentText = item.shift_note_departments
        .map((row) => row.departments?.name ?? "")
        .join(" ");

      return (
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.priority.toLowerCase().includes(q) ||
        departmentText.toLowerCase().includes(q)
      );
    });
  }, [notes, search]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!canManageNotes) {
    return <Navigate to="/dashboard" />;
  }

  const restoreNote = async (item: ShiftNote) => {
    const { error } = await supabase
      .from("shift_notes")
      .update({
        archived_at: null,
        archived_by: null,
      })
      .eq("id", item.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "shift_note_restored",
      resourceType: "shift_note",
      resourceId: item.id,
      resourceLabel: item.title,
      metadata: {
        priority: item.priority,
      },
    });

    await qc.invalidateQueries({ queryKey: ["archived-shift-notes", companyId] });
    await qc.invalidateQueries({ queryKey: ["shift-notes", companyId] });

    toast.success("Shift note restored");
  };

  const deleteNote = async (item: ShiftNote) => {
    const confirmed = window.confirm(
      "Permanently delete this archived shift note? This cannot be undone.",
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("shift_notes")
      .delete()
      .eq("id", item.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "shift_note_deleted",
      resourceType: "shift_note",
      resourceId: item.id,
      resourceLabel: item.title,
      metadata: {
        archived: true,
        priority: item.priority,
      },
    });

    await qc.invalidateQueries({ queryKey: ["archived-shift-notes", companyId] });

    toast.success("Shift note permanently deleted");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Archived Shift Notes</h1>

          <p className="text-sm text-muted-foreground">
            Restore or permanently delete archived notes.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archived notes..."
          />

          <Button asChild variant="outline">
            <Link to="/shift-notes">Back to notes</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Archived notes</CardTitle>
          <CardDescription>These notes are hidden from the main shift notes page.</CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading archived notes...</p>
          ) : filteredNotes.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No archived shift notes</p>
              <p className="mt-1 text-sm text-muted-foreground">Archived notes will appear here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotes.map((item) => (
                <div key={item.id} className="rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{item.title}</p>
                        <PriorityBadge priority={item.priority} />
                      </div>

                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                        {item.note}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {item.shift_note_departments.map((row) => (
                          <span
                            key={row.department_id}
                            className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium"
                          >
                            {row.departments?.name ?? "Department"}
                          </span>
                        ))}
                      </div>

                      <p className="mt-3 text-xs text-muted-foreground">
                        Archived:{" "}
                        {item.archived_at ? new Date(item.archived_at).toLocaleString() : "Unknown"}
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="outline" onClick={() => restoreNote(item)}>
                        Restore
                      </Button>

                      <Button size="sm" variant="destructive" onClick={() => deleteNote(item)}>
                        Delete
                      </Button>
                    </div>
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

function PriorityBadge({ priority }: { priority: string }) {
  const className =
    priority === "urgent"
      ? "bg-red-100 text-red-800"
      : priority === "important"
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-100 text-slate-700";

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{priority}</span>
  );
}
