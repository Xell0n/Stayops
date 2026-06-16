import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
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

export const Route = createFileRoute("/_authenticated/shift-notes")({
  component: ShiftNotesPage,
});

interface Department {
  id: string;
  name: string;
}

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
  created_by: string | null;
  archived_at: string | null;
  shift_note_departments: ShiftNoteDepartment[];
}

function ShiftNotesPage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;
  const userDepartmentId = membership?.profile?.department_id ?? null;
  const qc = useQueryClient();

  const canCreateNotes =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin", "manager");

  const canViewAllNotes =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "manager");

  const canManageNotes =
    Boolean(membership?.isPlatformAdmin) ||
    Boolean(membership?.isCompanyAdmin) ||
    hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState("normal");
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["shift-note-departments", companyId],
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

  const { data: notes = [], isLoading } = useQuery<ShiftNote[]>({
    queryKey: ["shift-notes", companyId, canViewAllNotes, userDepartmentId],
    enabled: !!companyId && (canViewAllNotes || Boolean(userDepartmentId)),
    queryFn: async () => {
      let query = supabase
        .from("shift_notes")
        .select(
          canViewAllNotes
            ? `
          id,
          title,
          note,
          priority,
          created_at,
          created_by,
          archived_at,
          shift_note_departments (
            department_id,
            departments (
              id,
              name
            )
          )
        `
            : `
          id,
          title,
          note,
          priority,
          created_at,
          created_by,
          archived_at,
          shift_note_departments!inner (
            department_id,
            departments (
              id,
              name
            )
          )
        `,
        )
        .eq("company_id", companyId!)
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (!canViewAllNotes && userDepartmentId) {
        query = query.eq("shift_note_departments.department_id", userDepartmentId);
      }

      const { data, error } = await query;

      if (error) throw error;
      return data ?? [];
    },
  });

  const visibleNotes = useMemo(() => {
    const q = search.trim().toLowerCase();

    return notes.filter((item) => {
      const noteDepartmentIds = item.shift_note_departments.map((row) => row.department_id);

      const canSeeNote =
        canViewAllNotes ||
        (Boolean(userDepartmentId) && noteDepartmentIds.includes(userDepartmentId!));

      if (!canSeeNote) return false;

      const departmentText = item.shift_note_departments
        .map((row) => row.departments?.name ?? "")
        .join(" ");

      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.priority.toLowerCase().includes(q) ||
        departmentText.toLowerCase().includes(q);

      return matchesSearch;
    });
  }, [notes, search, canViewAllNotes, userDepartmentId]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  const toggleDepartment = (departmentId: string) => {
    setDepartmentIds((current) =>
      current.includes(departmentId)
        ? current.filter((id) => id !== departmentId)
        : [...current, departmentId],
    );
  };

  const resetForm = () => {
    setTitle("");
    setNote("");
    setPriority("normal");
    setDepartmentIds([]);
  };

  const createShiftNote = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    if (!canCreateNotes) {
      toast.error("You do not have permission to create shift notes");
      return;
    }

    if (title.trim().length < 2) {
      toast.error("Title is too short");
      return;
    }

    if (note.trim().length < 3) {
      toast.error("Note is too short");
      return;
    }

    if (departmentIds.length === 0) {
      toast.error("Select at least one department");
      return;
    }

    setBusy(true);

    try {
      const { data: createdNote, error: noteError } = await supabase
        .from("shift_notes")
        .insert({
          company_id: companyId,
          title: title.trim(),
          note: note.trim(),
          priority,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (noteError) throw noteError;

      const departmentRows = departmentIds.map((departmentId) => ({
        shift_note_id: createdNote.id,
        department_id: departmentId,
      }));

      const { error: departmentError } = await supabase
        .from("shift_note_departments")
        .insert(departmentRows);

      if (departmentError) throw departmentError;

      await logMutationEvent({
        companyId,
        action: "shift_note_created",
        resourceType: "shift_note",
        resourceId: createdNote.id,
        resourceLabel: title.trim(),
        metadata: {
          priority,
          departmentCount: departmentIds.length,
          departmentNames: departments
            .filter((department) => departmentIds.includes(department.id))
            .map((department) => department.name),
        },
      });

      resetForm();
      await qc.invalidateQueries({ queryKey: ["shift-notes", companyId] });

      toast.success("Shift note created");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const archiveNote = async (item: ShiftNote) => {
    if (!canManageNotes || !user) {
      toast.error("Only admins can archive notes");
      return;
    }

    const confirmed = window.confirm("Archive this shift note?");
    if (!confirmed) return;

    const { error } = await supabase
      .from("shift_notes")
      .update({
        archived_at: new Date().toISOString(),
        archived_by: user.id,
      })
      .eq("id", item.id)
      .eq("company_id", companyId!);

    if (error) {
      toast.error(error.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "shift_note_archived",
      resourceType: "shift_note",
      resourceId: item.id,
      resourceLabel: item.title,
      metadata: {
        priority: item.priority,
      },
    });

    await qc.invalidateQueries({ queryKey: ["shift-notes", companyId] });
    await qc.invalidateQueries({
      queryKey: ["archived-shift-notes", companyId],
    });

    toast.success("Shift note archived");
  };

  const deleteNote = async (item: ShiftNote) => {
    if (!canManageNotes) {
      toast.error("Only admins can delete notes");
      return;
    }

    const confirmed = window.confirm("Permanently delete this shift note? This cannot be undone.");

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
        priority: item.priority,
      },
    });

    await qc.invalidateQueries({ queryKey: ["shift-notes", companyId] });

    toast.success("Shift note deleted");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Shift Notes</h1>

          <p className="text-sm text-muted-foreground">
            Department-specific notes for daily operations.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes..."
          />

          {canManageNotes && (
            <Button asChild variant="outline">
              <Link to="/shift-notes/archived">Archived</Link>
            </Button>
          )}
        </div>
      </div>

      {canCreateNotes && (
        <Card>
          <CardHeader>
            <CardTitle>New shift note</CardTitle>
            <CardDescription>Create a note for one or multiple departments.</CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={createShiftNote} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Title</Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Example: Late checkout rooms"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Priority</Label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Departments</Label>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {departments.map((department) => (
                    <label
                      key={department.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={departmentIds.includes(department.id)}
                        onChange={() => toggleDepartment(department.id)}
                      />
                      {department.name}
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Note</Label>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Write the shift note here..."
                  rows={5}
                />
              </div>

              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Create note"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Current notes</CardTitle>
          <CardDescription>Staff only see notes for their own department.</CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading shift notes...</p>
          ) : visibleNotes.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No shift notes</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Relevant shift notes will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleNotes.map((item) => (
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
                        Created: {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>

                    {canManageNotes && (
                      <div className="flex shrink-0 gap-2">
                        <Button size="sm" variant="outline" onClick={() => archiveNote(item)}>
                          Archive
                        </Button>

                        <Button size="sm" variant="destructive" onClick={() => deleteNote(item)}>
                          Delete
                        </Button>
                      </div>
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
