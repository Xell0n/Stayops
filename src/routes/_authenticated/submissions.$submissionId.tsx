import { createFileRoute, useParams } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logPrintEvent, logViewEvent } from "@/lib/audit-log";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/submissions/$submissionId")({
  component: SubmissionDetailPage,
});

function formatAnswer(value: string | null, fieldType?: string) {
  if (fieldType === "checkbox") {
    return value === "true" ? "Completed" : "Not completed";
  }

  if (fieldType === "yes_no") {
    if (value === "yes") return "Yes";
    if (value === "no") return "No";
    return "No answer";
  }

  return value || "No answer";
}

function SubmissionDetailPage() {
  const { submissionId } = useParams({
    from: "/_authenticated/submissions/$submissionId",
  });

  const {
    data: submission,
    isLoading: submissionLoading,
    error: submissionError,
  } = useQuery({
    queryKey: ["submission", submissionId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("form_submissions")
        .select(
          `
          id,
          company_id,
          form_id,
          submitted_at,
          staff_member_name,
          forms (
            title,
            description
          ),
          rooms (
            name
          ),
          form_submission_exports (
            status,
            file_name,
            web_url,
            error_message
          )
        `,
        )
        .eq("id", submissionId)
        .single();

      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!submission?.company_id) return;

    void logViewEvent({
      companyId: submission.company_id,
      resourceType: "form_submission",
      resourceId: submission.id,
      resourceLabel: submission.forms?.title ?? "Form submission",
      metadata: {
        formId: submission.form_id,
        roomName: submission.rooms?.name ?? null,
        staffMemberName: submission.staff_member_name ?? null,
      },
    });
  }, [submission]);

  const printSubmission = async () => {
    if (submission?.company_id) {
      await logPrintEvent({
        companyId: submission.company_id,
        resourceType: "form_submission",
        resourceId: submission.id,
        resourceLabel: submission.forms?.title ?? "Form submission",
        metadata: {
          formId: submission.form_id,
          roomName: submission.rooms?.name ?? null,
        },
      });
    }

    window.print();
  };

  const {
    data: responses = [],
    isLoading: responsesLoading,
    error: responsesError,
  } = useQuery({
    queryKey: ["submission-responses", submissionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("form_responses")
        .select(
          `
          id,
          value,
          form_fields (
            label,
            field_type,
            sort_order
          )
        `,
        )
        .eq("submission_id", submissionId);

      if (error) throw error;

      return (data ?? []).sort(
        (a, b) => (a.form_fields?.sort_order ?? 0) - (b.form_fields?.sort_order ?? 0),
      );
    },
  });

  if (submissionLoading || responsesLoading) {
    return <p className="text-sm text-muted-foreground">Loading submission...</p>;
  }

  if (submissionError) {
    return <p className="text-sm text-red-500">Submission error: {submissionError.message}</p>;
  }

  if (responsesError) {
    return <p className="text-sm text-red-500">Responses error: {responsesError.message}</p>;
  }

  if (!submission) {
    return <p className="text-sm text-muted-foreground">Submission not found.</p>;
  }

  const sharePointExport = submission.form_submission_exports?.[0] ?? null;
  const isSharePointOnly = responses.length === 0 && sharePointExport?.status === "uploaded";

  return (
    <div className="space-y-6">
      {/* Screen view */}
      <div className="space-y-6 print:hidden">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {submission.forms?.title ?? "Submission Details"}
            </h1>

            <p className="text-sm text-muted-foreground">
              {submission.forms?.description ?? "Completed checklist record."}
            </p>
          </div>

          <Button variant="outline" onClick={printSubmission}>
            Print / Save PDF
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{submission.forms?.title ?? "Submission Info"}</CardTitle>
            <CardDescription>Completed checklist details.</CardDescription>
          </CardHeader>

          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Staff member:</span>{" "}
              {submission.staff_member_name ?? "Unknown staff member"}
            </p>

            <p>
              <span className="font-medium">Room:</span>{" "}
              {submission.rooms?.name ?? "No room selected"}
            </p>

            <p>
              <span className="font-medium">Submitted at:</span>{" "}
              {new Date(submission.submitted_at).toLocaleString()}
            </p>

            {sharePointExport && (
              <p>
                <span className="font-medium">SharePoint:</span>{" "}
                {sharePointExport.status === "uploaded" && sharePointExport.web_url ? (
                  <a
                    href={sharePointExport.web_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Open {sharePointExport.file_name ?? "PDF"} in SharePoint
                  </a>
                ) : sharePointExport.status === "failed" ? (
                  <span className="text-amber-700">
                    Upload failed{sharePointExport.error_message ? `: ${sharePointExport.error_message}` : ""}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{sharePointExport.status}</span>
                )}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Responses</CardTitle>
            <CardDescription>Saved answers for this checklist.</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {isSharePointOnly ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                This form was stored in SharePoint only. StayOps saved submission metadata and the
                SharePoint PDF link, but did not store answer content.
              </div>
            ) : responses.length === 0 ? (
              <p className="text-sm text-muted-foreground">No responses found.</p>
            ) : (
              responses.map((response) => (
                <div key={response.id} className="rounded-lg border p-4">
                  <p className="font-medium">{response.form_fields?.label ?? "Unknown field"}</p>

                  <p className="mt-2 text-sm text-muted-foreground">
                    {formatAnswer(response.value, response.form_fields?.field_type)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Print/PDF view */}
      <div className="hidden print:block">
        <div className="mb-6 border-b pb-4">
          <h1 className="text-2xl font-bold">StayOps</h1>
          <p className="text-sm">Completed Checklist Report</p>
        </div>

        <div className="mb-6">
          <h2 className="text-xl font-semibold">{submission.forms?.title ?? "Completed Form"}</h2>

          {submission.forms?.description && (
            <p className="mt-1 text-sm">{submission.forms.description}</p>
          )}
        </div>

        <table className="mb-6 w-full border-collapse text-sm">
          <tbody>
            <tr>
              <td className="w-40 border p-2 font-semibold">Staff member</td>
              <td className="border p-2">
                {submission.staff_member_name ?? "Unknown staff member"}
              </td>
            </tr>

            <tr>
              <td className="border p-2 font-semibold">Room</td>
              <td className="border p-2">{submission.rooms?.name ?? "No room selected"}</td>
            </tr>

            <tr>
              <td className="border p-2 font-semibold">Submitted at</td>
              <td className="border p-2">{new Date(submission.submitted_at).toLocaleString()}</td>
            </tr>

            {sharePointExport && (
              <tr>
                <td className="border p-2 font-semibold">SharePoint</td>
                <td className="border p-2">
                  {sharePointExport.status === "uploaded"
                    ? sharePointExport.web_url ?? sharePointExport.file_name ?? "Uploaded"
                    : `Upload ${sharePointExport.status}`}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <h3 className="mb-3 text-lg font-semibold">Responses</h3>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-1/2 border p-2 text-left">Question</th>
              <th className="border p-2 text-left">Answer</th>
            </tr>
          </thead>

          <tbody>
            {isSharePointOnly ? (
              <tr>
                <td className="border p-2" colSpan={2}>
                  Stored in SharePoint only. Answer content is not stored in StayOps.
                </td>
              </tr>
            ) : responses.length === 0 ? (
              <tr>
                <td className="border p-2" colSpan={2}>
                  No responses found.
                </td>
              </tr>
            ) : (
              responses.map((response) => (
                <tr key={response.id}>
                  <td className="border p-2 align-top">
                    {response.form_fields?.label ?? "Unknown field"}
                  </td>

                  <td className="border p-2 align-top">
                    {formatAnswer(response.value, response.form_fields?.field_type)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="mt-8 border-t pt-3 text-xs text-muted-foreground">
          Generated by StayOps on {new Date().toLocaleString()}
        </div>
      </div>
    </div>
  );
}
