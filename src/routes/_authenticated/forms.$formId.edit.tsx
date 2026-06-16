import { createFileRoute, Navigate, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logMutationEvent } from "@/lib/audit-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type StorageMode = "stayops_db" | "sharepoint_only" | "both";

type SharePointLocation = {
  id: string;
  display_name: string;
  folder_path: string | null;
};

export const Route = createFileRoute("/_authenticated/forms/$formId/edit")({
  component: EditFormPage,
});

function EditFormPage() {
  const { formId } = useParams({ from: "/_authenticated/forms/$formId/edit" });
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const qc = useQueryClient();

  const canManageForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
    "manager",
  );

  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState("text");
  const [includeRoom, setIncludeRoom] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>("stayops_db");
  const [sharePointLocationId, setSharePointLocationId] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data: form } = useQuery({
    queryKey: ["form", formId],
    enabled: !!formId && !!membership?.company,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("forms")
        .select("*")
        .eq("id", formId)
        .eq("company_id", membership!.company!.id)
        .single();

      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (form) {
      setIncludeRoom(Boolean(form.include_room));
    }
  }, [form]);

  const { data: storageSettings } = useQuery({
    queryKey: ["form-storage-settings", formId],
    enabled: !!formId && !!membership?.company,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("form_storage_settings")
        .select("storage_mode, sharepoint_location_id")
        .eq("form_id", formId)
        .eq("company_id", membership!.company!.id)
        .maybeSingle();

      if (error) throw error;
      return data as { storage_mode: StorageMode; sharepoint_location_id: string | null } | null;
    },
  });

  useEffect(() => {
    if (storageSettings?.storage_mode) {
      setStorageMode(storageSettings.storage_mode);
      setSharePointLocationId(storageSettings.sharepoint_location_id ?? "");
    }
  }, [storageSettings]);

  const { data: sharePointLocations = [] } = useQuery({
    queryKey: ["sharepoint-locations", membership?.company?.id],
    enabled: !!membership?.company,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sharepoint_locations")
        .select("id, display_name, folder_path")
        .eq("company_id", membership!.company!.id)
        .eq("active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data as SharePointLocation[];
    },
  });

  useEffect(() => {
    if (storageMode !== "stayops_db" && !sharePointLocationId && sharePointLocations.length > 0) {
      setSharePointLocationId(sharePointLocations[0].id);
    }
  }, [sharePointLocationId, sharePointLocations, storageMode]);

  const { data: fields = [] } = useQuery({
    queryKey: ["form-fields", formId],
    enabled: !!formId && !!membership?.company,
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

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!membership?.company) {
    return <Navigate to="/onboarding" />;
  }

  if (!canManageForms) {
    return <Navigate to="/forms" />;
  }

  const saveSettings = async () => {
    const selectedSharePointLocationId =
      storageMode === "stayops_db" ? null : sharePointLocationId || null;

    if (storageMode !== "stayops_db" && !selectedSharePointLocationId) {
      toast.error("Choose a SharePoint save location before saving this storage mode.");
      return;
    }

    setSettingsBusy(true);

    try {
      const { error } = await supabase
        .from("forms")
        .update({
          include_room: includeRoom,
        })
        .eq("id", formId)
        .eq("company_id", membership.company.id);

      if (error) throw error;

      const { error: storageError } = await (supabase as any)
        .from("form_storage_settings")
        .upsert(
          {
            form_id: formId,
            company_id: membership.company.id,
            storage_mode: storageMode,
            sharepoint_location_id: selectedSharePointLocationId,
          },
          { onConflict: "form_id" },
        );

      if (storageError) throw storageError;

      await logMutationEvent({
        companyId: membership.company.id,
        action: "form_updated",
        resourceType: "form",
        resourceId: formId,
        resourceLabel: form?.title ?? "Form",
        metadata: {
          includeRoom,
          storageMode,
          sharePointLocationId: selectedSharePointLocationId,
          updatedFields: ["include_room", "storage_mode", "sharepoint_location_id"],
        },
      });

      await qc.invalidateQueries({ queryKey: ["form", formId] });
      await qc.invalidateQueries({ queryKey: ["form-storage-settings", formId] });
      await qc.invalidateQueries({ queryKey: ["forms"] });

      toast.success("Form settings saved");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setSettingsBusy(false);
    }
  };

  const addField = async (e: FormEvent) => {
    e.preventDefault();

    if (label.trim().length < 1) {
      toast.error("Field label required");
      return;
    }

    setBusy(true);

    try {
      const { data: createdField, error } = await supabase
        .from("form_fields")
        .insert({
          form_id: formId,
          label: label.trim(),
          field_type: fieldType,
          required: false,
          sort_order: fields.length,
        })
        .select("id")
        .single();

      if (error) throw error;

      await logMutationEvent({
        companyId: membership.company.id,
        action: "form_field_created",
        resourceType: "form",
        resourceId: formId,
        resourceLabel: form?.title ?? "Form",
        metadata: {
          fieldId: createdField.id,
          fieldType,
          fieldLabel: label.trim(),
        },
      });

      setLabel("");

      await qc.invalidateQueries({
        queryKey: ["form-fields", formId],
      });

      toast.success("Field added");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{form?.title || "Edit Form"}</h1>

        <p className="text-sm text-muted-foreground">
          Add checklist questions and configure form settings.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Form settings</CardTitle>
          <CardDescription>
            Control how this checklist behaves when staff complete it.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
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

          <Button type="button" onClick={saveSettings} disabled={settingsBusy}>
            {settingsBusy ? "Saving..." : "Save settings"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Add Field</CardTitle>
          <CardDescription>Add checklist questions staff will complete.</CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={addField} className="space-y-4">
            <div className="space-y-2">
              <Label>Field Label</Label>

              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Was the bathroom cleaned?"
              />
            </div>

            <div className="space-y-2">
              <Label>Field Type</Label>

              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value)}
              >
                <option value="text">Text</option>
                <option value="textarea">Textarea</option>
                <option value="checkbox">Checkbox</option>
                <option value="yes_no">Yes / No</option>
                <option value="number">Number</option>
              </select>
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Adding..." : "Add Field"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-3">
        {fields.map((field) => (
          <Card key={field.id}>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="font-medium">{field.label}</p>
                <p className="text-sm text-muted-foreground">{field.field_type}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
