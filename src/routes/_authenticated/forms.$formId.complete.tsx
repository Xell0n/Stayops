import { createFileRoute, Navigate, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/forms/$formId/complete")({
  component: CompleteFormPage,
});

function CompleteFormPage() {
  const { formId } = useParams({
    from: "/_authenticated/forms/$formId/complete",
  });
  const navigate = useNavigate();

  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;

  const [busy, setBusy] = useState(false);
  const [roomId, setRoomId] = useState("");
  const [staffMemberName, setStaffMemberName] = useState("");
  const [responses, setResponses] = useState<Record<string, string>>({});

  useEffect(() => {
    if (membership?.profile?.full_name && !staffMemberName) {
      setStaffMemberName(membership.profile.full_name);
    }
  }, [membership?.profile?.full_name, staffMemberName]);

  const {
    data: form,
    isLoading: formLoading,
    error: formError,
  } = useQuery({
    queryKey: ["form", formId, companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("forms")
        .select("*")
        .eq("id", formId)
        .eq("company_id", companyId!)
        .single();

      if (error) throw error;
      return data;
    },
  });

  const { data: fields = [] } = useQuery({
    queryKey: ["form-fields", formId],
    enabled: form?.status === "published",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("form_fields")
        .select("*")
        .eq("form_id", formId)
        .order("sort_order");

      if (error) throw error;
      return data;
    },
  });

  const { data: rooms = [] } = useQuery({
    queryKey: ["rooms", companyId],
    enabled: !!companyId && form?.status === "published" && !!form.include_room,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("*")
        .eq("company_id", companyId!)
        .eq("status", "active")
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const updateResponse = (fieldId: string, value: string) => {
    setResponses((prev) => ({ ...prev, [fieldId]: value }));
  };

  const submitForm = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    setBusy(true);

    try {
      const { data: currentForm, error: formStatusError } = await supabase
        .from("forms")
        .select("status")
        .eq("id", formId)
        .eq("company_id", companyId)
        .single();

      if (formStatusError) throw formStatusError;

      if (currentForm.status !== "published") {
        toast.error("This form is not available for completion.");
        navigate({ to: "/forms" });
        return;
      }

      const { data: submission, error: submissionError } = await supabase
        .from("form_submissions")
        .insert({
          company_id: companyId,
          form_id: formId,
          room_id: form?.include_room ? roomId || null : null,
          submitted_by: user.id,
          staff_member_name: staffMemberName.trim() || null,
        })
        .select()
        .single();

      if (submissionError) throw submissionError;

      const responseRows = fields.map((field) => ({
        submission_id: submission.id,
        field_id: field.id,
        value: responses[field.id] || "",
      }));

      const { error: responseError } = await supabase.from("form_responses").insert(responseRows);

      if (responseError) throw responseError;

      await logMutationEvent({
        companyId,
        action: "form_submission_created",
        resourceType: "form_submission",
        resourceId: submission.id,
        resourceLabel: form?.title ?? "Completed form",
        metadata: {
          formId,
          roomId: form?.include_room ? roomId || null : null,
          responseCount: responseRows.length,
          staffMemberName: staffMemberName.trim() || null,
        },
      });

      toast.success("Form completed");
      navigate({ to: "/submissions" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  if (membershipLoading || formLoading) {
    return <p className="text-sm text-muted-foreground">Loading form...</p>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (formError || !form || form.status !== "published") {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardHeader>
            <CardTitle>Form unavailable</CardTitle>
            <CardDescription>
              This form is not published or is no longer available for completion.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <Button onClick={() => navigate({ to: "/forms" })}>Back to forms</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{form?.title || "Complete Form"}</h1>
        <p className="text-sm text-muted-foreground">Complete the checklist below.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Checklist</CardTitle>
          <CardDescription>Fill in all required checklist items.</CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={submitForm} className="space-y-6">
            <div className="space-y-2">
              <Label>Staff member</Label>
              <Input
                value={staffMemberName}
                onChange={(e) => setStaffMemberName(e.target.value)}
                placeholder="Staff member name"
              />
            </div>

            {form?.include_room && (
              <div className="space-y-2">
                <Label>Room</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                >
                  <option value="">No room selected</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {fields.map((field) => (
              <div key={field.id} className="space-y-2">
                {field.field_type === "checkbox" ? (
                  <label className="flex items-center gap-3 font-medium">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={responses[field.id] === "true"}
                      onChange={(e) =>
                        updateResponse(field.id, e.target.checked ? "true" : "false")
                      }
                    />
                    {field.label}
                  </label>
                ) : (
                  <>
                    <Label>{field.label}</Label>

                    {field.field_type === "text" && (
                      <Input
                        value={responses[field.id] || ""}
                        onChange={(e) => updateResponse(field.id, e.target.value)}
                      />
                    )}

                    {field.field_type === "textarea" && (
                      <Textarea
                        value={responses[field.id] || ""}
                        onChange={(e) => updateResponse(field.id, e.target.value)}
                      />
                    )}

                    {field.field_type === "yes_no" && (
                      <select
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        value={responses[field.id] || ""}
                        onChange={(e) => updateResponse(field.id, e.target.value)}
                      >
                        <option value="">Select</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    )}

                    {field.field_type === "number" && (
                      <Input
                        type="number"
                        value={responses[field.id] || ""}
                        onChange={(e) => updateResponse(field.id, e.target.value)}
                      />
                    )}
                  </>
                )}
              </div>
            ))}

            <Button type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit Form"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
