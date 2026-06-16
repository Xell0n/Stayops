import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type StorageMode = "stayops_db" | "sharepoint_only" | "both";

type SharePointLocation = {
  id: string;
  display_name: string;
  folder_path: string | null;
};

export const Route = createFileRoute("/_authenticated/forms/new")({
  component: NewFormPage,
});

function NewFormPage() {
  const { user } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const companyId = membership?.company?.id;

  const canManageForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
    "manager",
  );

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [includeRoom, setIncludeRoom] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>("stayops_db");
  const [sharePointLocationId, setSharePointLocationId] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: departments = [] } = useQuery({
    queryKey: ["departments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const { data: sharePointLocations = [] } = useQuery({
    queryKey: ["sharepoint-locations", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sharepoint_locations")
        .select("id, display_name, folder_path")
        .eq("company_id", companyId!)
        .eq("active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data as SharePointLocation[];
    },
  });

  useEffect(() => {
    if (!sharePointLocationId && sharePointLocations.length > 0) {
      setSharePointLocationId(sharePointLocations[0].id);
    }
  }, [sharePointLocationId, sharePointLocations]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!canManageForms) {
    return <Navigate to="/forms" />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !companyId) {
      toast.error("Missing user or company");
      return;
    }

    if (title.trim().length < 2) {
      toast.error("Form title is too short");
      return;
    }

    const selectedSharePointLocationId =
      storageMode === "stayops_db" ? null : sharePointLocationId || null;

    if (storageMode !== "stayops_db" && !selectedSharePointLocationId) {
      toast.error("Choose a SharePoint save location before saving this storage mode.");
      return;
    }

    setBusy(true);

    try {
      const { data: createdForm, error } = await supabase
        .from("forms")
        .insert({
          company_id: companyId,
          department_id: departmentId || null,
          title: title.trim(),
          description: description.trim() || null,
          include_room: includeRoom,
          status: "draft",
          created_by: user.id,
        })
        .select("id")
        .single();

      if (error) throw error;

      const { error: storageError } = await (supabase as any)
        .from("form_storage_settings")
        .insert({
          form_id: createdForm.id,
          company_id: companyId,
          storage_mode: storageMode,
          sharepoint_location_id: selectedSharePointLocationId,
        });

      if (storageError) throw storageError;

      await logMutationEvent({
        companyId,
        action: "form_created",
        resourceType: "form",
        resourceId: createdForm.id,
        resourceLabel: title.trim(),
        metadata: {
          departmentId: departmentId || null,
          includeRoom,
          storageMode,
          status: "draft",
        },
      });

      await qc.invalidateQueries({ queryKey: ["forms", companyId] });

      toast.success("Form created");
      navigate({ to: "/forms" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>Create Form</CardTitle>
          <CardDescription>
            Start with the basic form details. Fields/checklist questions will come next.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={onSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="title">Form title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Room inspection checklist"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Used by housekeeping to inspect rooms before guest arrival."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="department">Department</Label>
              <select
                id="department"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">No department</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={includeRoom}
                onChange={(e) => setIncludeRoom(e.target.checked)}
              />

              <span>
                <span className="block text-sm font-medium">Include room selection</span>
                <span className="block text-sm text-muted-foreground">
                  Show a room dropdown when staff complete this form. Use this for room inspections,
                  housekeeping checks and room-based tasks.
                </span>
              </span>
            </label>

            <div className="space-y-2">
              <Label htmlFor="storageMode">Completed form storage</Label>
              <select
                id="storageMode"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={storageMode}
                onChange={(e) => setStorageMode(e.target.value as StorageMode)}
              >
                <option value="stayops_db">StayOps database</option>
                <option value="sharepoint_only">SharePoint only</option>
                <option value="both">StayOps database and SharePoint</option>
              </select>

              {storageMode !== "stayops_db" && (
                <div className="space-y-2">
                  {sharePointLocations.length > 0 ? (
                    <>
                      <Label htmlFor="sharePointLocation">SharePoint save location</Label>
                      <select
                        id="sharePointLocation"
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        value={sharePointLocationId}
                        onChange={(e) => setSharePointLocationId(e.target.value)}
                        required
                      >
                        {sharePointLocations.map((location) => (
                          <option key={location.id} value={location.id}>
                            {location.display_name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      SharePoint location: Not Connected. Add an active SharePoint location in
                      Company Integrations before saving this storage mode.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create Form"}
              </Button>

              <Button type="button" variant="outline" onClick={() => navigate({ to: "/forms" })}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
