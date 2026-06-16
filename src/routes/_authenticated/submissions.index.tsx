import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/submissions/")({
  component: SubmissionsPage,
});

interface SubmissionRow {
  id: string;
  submitted_at: string;
  staff_member_name: string | null;
  forms?: {
    title: string;
  } | null;
  rooms?: {
    name: string;
  } | null;
  form_submission_exports?: Array<{
    status: string;
    file_name: string | null;
    web_url: string | null;
  }>;
}

function SubmissionsPage() {
  const { data: membership } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canDeleteSubmissions = hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const [search, setSearch] = useState("");

  const { data: submissions = [], isLoading } = useQuery<SubmissionRow[]>({
    queryKey: ["submissions", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("form_submissions")
        .select(
          `
          id,
          submitted_at,
          staff_member_name,
          forms (
            title
          ),
          rooms (
            name
          ),
          form_submission_exports (
            status,
            file_name,
            web_url
          )
        `,
        )
        .eq("company_id", companyId!)
        .order("submitted_at", { ascending: false });

      if (error) throw error;
      return data as SubmissionRow[];
    },
  });

  const filteredSubmissions = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return submissions;

    return submissions.filter((submission) => {
      return (
        submission.forms?.title?.toLowerCase().includes(q) ||
        submission.rooms?.name?.toLowerCase().includes(q) ||
        submission.staff_member_name?.toLowerCase().includes(q)
      );
    });
  }, [submissions, search]);

  const deleteSubmission = async (submission: SubmissionRow) => {
    const confirmed = window.confirm(
      `Delete this completed checklist?\n\nChecklist: ${
        submission.forms?.title ?? "Untitled checklist"
      }\nRoom: ${
        submission.rooms?.name ?? "No room selected"
      }\n\nThis will permanently delete the submitted record and its answers.`,
    );

    if (!confirmed) return;

    const secondConfirm = window.confirm("Final warning: this action cannot be undone. Continue?");

    if (!secondConfirm) return;

    const { error: responsesError } = await supabase
      .from("form_responses")
      .delete()
      .eq("submission_id", submission.id);

    if (responsesError) {
      toast.error(responsesError.message);
      return;
    }

    const { error: submissionError } = await supabase
      .from("form_submissions")
      .delete()
      .eq("id", submission.id);

    if (submissionError) {
      toast.error(submissionError.message);
      return;
    }

    await logMutationEvent({
      companyId: companyId!,
      action: "form_submission_deleted",
      resourceType: "form_submission",
      resourceId: submission.id,
      resourceLabel: submission.forms?.title ?? "Completed checklist",
      metadata: {
        roomName: submission.rooms?.name ?? null,
        submittedAt: submission.submitted_at,
      },
    });

    await qc.invalidateQueries({ queryKey: ["submissions", companyId] });
    toast.success("Completed checklist deleted");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Completed Checklists</h1>

          <p className="text-sm text-muted-foreground">
            View submitted forms, room checks and operational records.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search submissions..."
          />
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading submissions...</p>
      ) : submissions.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No submissions yet</CardTitle>
            <CardDescription>Completed forms will appear here.</CardDescription>
          </CardHeader>
        </Card>
      ) : filteredSubmissions.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No matching submissions</CardTitle>
            <CardDescription>
              Try searching by checklist name, room or staff member.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3">Checklist</th>
                <th className="px-4 py-3">Room</th>
                <th className="px-4 py-3">Staff member</th>
                <th className="px-4 py-3">SharePoint</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredSubmissions.map((submission) => (
                <tr key={submission.id} className="border-b last:border-0">
                  <td className="px-4 py-4">
                    <p className="font-medium">{submission.forms?.title ?? "Untitled checklist"}</p>
                    <p className="text-xs text-muted-foreground">ID: {submission.id}</p>
                  </td>

                  <td className="px-4 py-4">{submission.rooms?.name ?? "No room selected"}</td>

                  <td className="px-4 py-4">{submission.staff_member_name ?? "Unknown"}</td>

                  <td className="px-4 py-4">
                    {submission.form_submission_exports?.[0]?.status === "uploaded" &&
                    submission.form_submission_exports[0].web_url ? (
                      <a
                        href={submission.form_submission_exports[0].web_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                      >
                        Open in SharePoint
                      </a>
                    ) : submission.form_submission_exports?.[0]?.status === "uploaded" ? (
                      <span className="text-sm text-muted-foreground">Uploaded</span>
                    ) : submission.form_submission_exports?.[0]?.status === "failed" ? (
                      <span className="text-sm text-amber-700">Upload failed</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Not used</span>
                    )}
                  </td>

                  <td className="px-4 py-4 text-muted-foreground">
                    {new Date(submission.submitted_at).toLocaleString()}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to="/submissions/$submissionId"
                          params={{ submissionId: submission.id }}
                        >
                          View
                        </Link>
                      </Button>

                      {canDeleteSubmissions && (
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => deleteSubmission(submission)}
                        >
                          Delete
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
    </div>
  );
}
