import { createFileRoute, Navigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Folder, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type MicrosoftConnection = {
  id: string;
  status: "not_connected" | "connected" | "disabled" | "error";
  tenant_id: string | null;
  connected_at: string | null;
  microsoft_user_email: string | null;
  microsoft_user_name: string | null;
  last_error: string | null;
  last_error_at: string | null;
};

type SharePointSite = {
  id: string;
  name: string;
  webUrl: string | null;
};

type SharePointDrive = {
  id: string;
  name: string;
  webUrl: string | null;
  driveType: string | null;
};

type SharePointFolder = {
  id: string;
  name: string;
  webUrl: string | null;
  folderPath: string;
};

type SharePointLocation = {
  id: string;
  display_name: string;
  folder_path: string | null;
  web_url: string | null;
  active: boolean;
};

export const Route = createFileRoute("/_authenticated/company/integrations")({
  component: CompanyIntegrationsPage,
});

function CompanyIntegrationsPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const search = useSearch({ from: "/_authenticated/company/integrations" }) as {
    microsoft?: string;
  };
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [disconnectBusy, setDisconnectBusy] = useState(false);
  const [siteSearch, setSiteSearch] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [sites, setSites] = useState<SharePointSite[]>([]);
  const [drives, setDrives] = useState<SharePointDrive[]>([]);
  const [folders, setFolders] = useState<SharePointFolder[]>([]);
  const [selectedSite, setSelectedSite] = useState<SharePointSite | null>(null);
  const [selectedDrive, setSelectedDrive] = useState<SharePointDrive | null>(null);
  const [currentFolder, setCurrentFolder] = useState<SharePointFolder | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<SharePointFolder | null>(null);
  const [folderTrail, setFolderTrail] = useState<SharePointFolder[]>([]);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [siteSearchCompleted, setSiteSearchCompleted] = useState(false);
  const [siteSearchError, setSiteSearchError] = useState<string | null>(null);
  const [siteSearchMessage, setSiteSearchMessage] = useState<string | null>(null);

  const companyId = membership?.company?.id;
  const canManageIntegrations = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const { data: connection, isLoading: connectionLoading } = useQuery({
    queryKey: ["microsoft-connection", companyId],
    enabled: !!companyId && canManageIntegrations,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("microsoft_connections")
        .select(
          "id, status, tenant_id, connected_at, microsoft_user_email, microsoft_user_name, last_error, last_error_at",
        )
        .eq("company_id", companyId!)
        .maybeSingle();

      if (error) throw error;
      return data as MicrosoftConnection | null;
    },
  });

  const { data: locations = [], isLoading: locationsLoading } = useQuery({
    queryKey: ["sharepoint-locations", companyId],
    enabled: !!companyId && canManageIntegrations,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sharepoint_locations")
        .select("id, display_name, folder_path, web_url, active")
        .eq("company_id", companyId!)
        .eq("active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data as SharePointLocation[];
    },
  });

  useEffect(() => {
    if (search.microsoft === "connected") {
      toast.success("Microsoft 365 connected");
      void qc.invalidateQueries({ queryKey: ["microsoft-connection", companyId] });
    }

    if (search.microsoft === "error") {
      toast.error("Microsoft 365 connection failed");
      void qc.invalidateQueries({ queryKey: ["microsoft-connection", companyId] });
    }
  }, [companyId, qc, search.microsoft]);

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading...</div>;
  }

  if (!membership?.company) {
    return membership?.isPlatformAdmin ? (
      <Navigate to="/platform/companies" />
    ) : (
      <Navigate to="/onboarding" />
    );
  }

  if (!canManageIntegrations) {
    return <Navigate to="/dashboard" />;
  }

  const invokeBrowser = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("sharepoint-browser", {
      body: {
        ...body,
        companyId,
      },
    });

    if (error) {
      throw new Error(await getFunctionErrorMessage(error));
    }

    return data as Record<string, unknown>;
  };

  const connectMicrosoft = async () => {
    if (!companyId) return;

    setBusy(true);

    try {
      const { data, error } = await supabase.functions.invoke("microsoft-connect-start", {
        body: {
          companyId,
        },
      });

      if (error) throw error;

      const authorizationUrl =
        data && typeof data.authorizationUrl === "string" ? data.authorizationUrl : null;

      if (!authorizationUrl) {
        throw new Error("Microsoft authorization URL was not returned.");
      }

      window.location.assign(authorizationUrl);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not start Microsoft connection";
      toast.error(msg);
      setBusy(false);
    }
  };

  const disconnectMicrosoft = async () => {
    if (!companyId) return;

    const confirmed = window.confirm(
      "Disconnect Microsoft 365 for this company? SharePoint locations will be disabled.",
    );

    if (!confirmed) return;

    setDisconnectBusy(true);

    try {
      const { error } = await supabase.functions.invoke("microsoft-disconnect", {
        body: {
          companyId,
        },
      });

      if (error) throw error;

      toast.success("Microsoft 365 disconnected");
      await qc.invalidateQueries({ queryKey: ["microsoft-connection", companyId] });
      await qc.invalidateQueries({ queryKey: ["sharepoint-locations", companyId] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not disconnect Microsoft 365";
      toast.error(msg);
    } finally {
      setDisconnectBusy(false);
    }
  };

  const loadSites = async () => {
    console.log("[SharePoint] Search sites clicked");
    setBrowserBusy(true);
    setSiteSearchCompleted(false);
    setSiteSearchError(null);
    setSiteSearchMessage(null);

    try {
      const payload = {
        action: "sites",
        query: siteSearch,
        siteUrl,
      };
      console.log("[SharePoint] Search sites payload", payload);
      const data = await invokeBrowser({
        ...payload,
      });
      console.log("[SharePoint] Search sites response shape", {
        keys: data && typeof data === "object" ? Object.keys(data) : [],
        sitesIsArray: Array.isArray(data?.sites),
        valueIsArray: Array.isArray(data?.value),
        siteCount: Array.isArray(data?.sites)
          ? data.sites.length
          : Array.isArray(data?.value)
            ? data.value.length
            : null,
        source: data?.source,
        message: data?.message,
        attempts: data?.attempts,
      });
      const nextSites = normaliseSiteResponse(data);
      setSites(nextSites);
      setSiteSearchMessage(
        typeof data.message === "string" ? data.message : nextSites.length > 0 ? "Sites found." : null,
      );
      setSelectedSite(null);
      setSelectedDrive(null);
      setCurrentFolder(null);
      setSelectedFolder(null);
      setFolderTrail([]);
      setDrives([]);
      setFolders([]);
      setSiteSearchCompleted(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not load SharePoint sites";
      console.error("[SharePoint] Search sites failed", msg);
      setSiteSearchError(msg);
      setSiteSearchMessage(null);
      setSites([]);
      setSiteSearchCompleted(true);
      toast.error(msg);
    } finally {
      setBrowserBusy(false);
    }
  };

  const chooseSite = async (site: SharePointSite) => {
    setBrowserBusy(true);
    setSelectedSite(site);
    setSelectedDrive(null);
    setCurrentFolder(null);
    setSelectedFolder(null);
    setFolderTrail([]);
    setFolders([]);

    try {
      const data = await invokeBrowser({
        action: "drives",
        siteId: site.id,
      });
      setDrives((data.drives as SharePointDrive[]) ?? []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not load document libraries";
      toast.error(msg);
    } finally {
      setBrowserBusy(false);
    }
  };

  const loadFolders = async (drive: SharePointDrive, folder: SharePointFolder | null) => {
    setBrowserBusy(true);
    setSelectedDrive(drive);
    setCurrentFolder(folder);
    setSelectedFolder(null);

    try {
      const data = await invokeBrowser({
        action: "folders",
        driveId: drive.id,
        folderId: folder?.id ?? null,
      });
      setFolders((data.folders as SharePointFolder[]) ?? []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not load folders";
      toast.error(msg);
    } finally {
      setBrowserBusy(false);
    }
  };

  const chooseDrive = async (drive: SharePointDrive) => {
    setFolderTrail([]);
    await loadFolders(drive, null);
  };

  const openFolder = async (folder: SharePointFolder) => {
    if (!selectedDrive) return;
    setFolderTrail((trail) => [...trail, folder]);
    await loadFolders(selectedDrive, folder);
  };

  const goUpFolder = async () => {
    if (!selectedDrive) return;

    const nextTrail = folderTrail.slice(0, -1);
    setFolderTrail(nextTrail);
    await loadFolders(selectedDrive, nextTrail[nextTrail.length - 1] ?? null);
  };

  const saveSelectedFolder = async () => {
    if (!companyId || !selectedSite || !selectedDrive || !selectedFolder) return;

    setSaveBusy(true);

    try {
      const { error } = await supabase.functions.invoke("sharepoint-location", {
        body: {
          action: "save",
          companyId,
          siteId: selectedSite.id,
          driveId: selectedDrive.id,
          folderItemId: selectedFolder.id,
          folderPath: selectedFolder.folderPath,
          displayName: `${selectedSite.name} / ${selectedDrive.name} / ${selectedFolder.folderPath || selectedFolder.name}`,
          webUrl: selectedFolder.webUrl,
        },
      });

      if (error) throw error;

      toast.success("SharePoint location saved");
      setSelectedFolder(null);
      await qc.invalidateQueries({ queryKey: ["sharepoint-locations", companyId] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not save SharePoint location";
      toast.error(msg);
    } finally {
      setSaveBusy(false);
    }
  };

  const disableLocation = async (locationId: string) => {
    if (!companyId) return;

    setSaveBusy(true);

    try {
      const { error } = await supabase.functions.invoke("sharepoint-location", {
        body: {
          action: "disable",
          companyId,
          locationId,
        },
      });

      if (error) throw error;

      toast.success("SharePoint location disabled");
      await qc.invalidateQueries({ queryKey: ["sharepoint-locations", companyId] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not disable SharePoint location";
      toast.error(msg);
    } finally {
      setSaveBusy(false);
    }
  };

  const status = connection?.status ?? "not_connected";
  const connectedName =
    connection?.microsoft_user_name || connection?.microsoft_user_email || "Microsoft 365";
  const microsoftConnected = status === "connected";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Company Integrations</h1>
        <p className="text-sm text-muted-foreground">
          Connect external services for {membership.company.name}.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Microsoft 365</CardTitle>
          <CardDescription>
            Connect your Microsoft tenant before choosing SharePoint storage locations.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {connectionLoading ? (
            <p className="text-sm text-muted-foreground">Checking Microsoft connection...</p>
          ) : (
            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">
                    Status: <span className={statusClassName(status)}>{statusLabel(status)}</span>
                  </p>

                  {status === "connected" && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Connected as {connectedName}
                      {connection?.tenant_id ? ` - Tenant ${connection.tenant_id}` : ""}
                    </p>
                  )}

                  {status === "connected" && connection?.last_error && (
                    <p className="mt-2 flex items-center gap-2 text-sm text-amber-700">
                      <AlertTriangle className="h-4 w-4" />
                      Last reconnect attempt failed: {connection.last_error}
                    </p>
                  )}

                  {status === "error" && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {connection?.last_error || "The last connection attempt failed."}
                    </p>
                  )}

                  {status === "not_connected" && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Microsoft 365 is not connected for this company.
                    </p>
                  )}

                  {status === "disabled" && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Microsoft 365 has been disconnected for this company.
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  {status === "connected" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={disconnectMicrosoft}
                      disabled={disconnectBusy || busy}
                    >
                      {disconnectBusy ? "Disconnecting..." : "Disconnect"}
                    </Button>
                  )}

                  <Button type="button" onClick={connectMicrosoft} disabled={busy || disconnectBusy}>
                    {busy ? (
                      <>
                        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                        Starting...
                      </>
                    ) : (
                      <>
                        <ExternalLink className="mr-2 h-4 w-4" />
                        {status === "connected" ? "Reconnect Microsoft 365" : "Connect Microsoft 365"}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>SharePoint Locations</CardTitle>
          <CardDescription>
            Choose folders where completed form PDFs can be saved in a later phase.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {!microsoftConnected && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Connect Microsoft 365 before browsing SharePoint folders.
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-medium">Saved locations</h3>

            {locationsLoading ? (
              <p className="text-sm text-muted-foreground">Loading saved locations...</p>
            ) : locations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active SharePoint locations saved.</p>
            ) : (
              <div className="space-y-2">
                {locations.map((location) => (
                  <div
                    key={location.id}
                    className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium">{location.display_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {location.folder_path || location.web_url || "SharePoint folder"}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => disableLocation(location.id)}
                      disabled={saveBusy}
                    >
                      Disable
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
            <div className="space-y-2">
              <Label htmlFor="siteSearch">Find SharePoint site</Label>
              <div className="grid gap-2 md:grid-cols-2">
                <Input
                  id="siteSearch"
                  value={siteSearch}
                  onChange={(e) => setSiteSearch(e.target.value)}
                  placeholder="Search sites, e.g. Operations"
                  disabled={!microsoftConnected || browserBusy}
                />
                <Input
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder="Or paste site URL, e.g. https://stayops.sharepoint.com/sites/StayOpsTest"
                  disabled={!microsoftConnected || browserBusy}
                />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button
                  type="button"
                  onClick={loadSites}
                  disabled={!microsoftConnected || browserBusy}
                >
                  {browserBusy ? "Loading..." : "Search sites"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  If name search returns nothing, paste the full SharePoint site URL.
                </p>
              </div>
            </div>

            {siteSearchMessage && sites.length > 0 && (
              <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-950">
                {siteSearchMessage}
              </div>
            )}

            {sites.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Sites</h3>
                <div className="grid gap-2">
                  {sites.map((site) => (
                    <button
                      key={site.id}
                      type="button"
                      className={`rounded-md border px-3 py-2 text-left text-sm hover:bg-muted ${
                        selectedSite?.id === site.id ? "border-primary bg-primary/5" : ""
                      }`}
                      onClick={() => void chooseSite(site)}
                    >
                      <span className="font-medium">{site.name}</span>
                      {site.webUrl && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {site.webUrl}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {siteSearchCompleted && sites.length === 0 && !siteSearchError && (
              <div className="rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground">
                {siteSearchMessage ||
                  "No sites found by name. Try entering the full SharePoint site URL."}
              </div>
            )}

            {siteSearchError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                {siteSearchError}
              </div>
            )}

            {drives.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Document libraries</h3>
                <div className="grid gap-2">
                  {drives.map((drive) => (
                    <button
                      key={drive.id}
                      type="button"
                      className={`rounded-md border px-3 py-2 text-left text-sm hover:bg-muted ${
                        selectedDrive?.id === drive.id ? "border-primary bg-primary/5" : ""
                      }`}
                      onClick={() => void chooseDrive(drive)}
                    >
                      <span className="font-medium">{drive.name}</span>
                      {drive.driveType && (
                        <span className="block text-xs text-muted-foreground">
                          {drive.driveType}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedDrive && (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-medium">Folders</h3>
                    <p className="text-xs text-muted-foreground">
                      {folderTrail.length > 0
                        ? folderTrail.map((folder) => folder.name).join(" / ")
                        : "Library root"}
                    </p>
                  </div>

                  {folderTrail.length > 0 && (
                    <Button type="button" variant="outline" size="sm" onClick={goUpFolder}>
                      Up one folder
                    </Button>
                  )}
                </div>

                {folders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No child folders found here.</p>
                ) : (
                  <div className="grid gap-2">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className={`rounded-md border p-3 ${
                          selectedFolder?.id === folder.id ? "border-primary bg-primary/5" : ""
                        }`}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            className="flex items-center gap-2 text-left text-sm font-medium"
                            onClick={() => void openFolder(folder)}
                          >
                            <Folder className="h-4 w-4" />
                            {folder.name}
                          </button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedFolder(folder)}
                          >
                            Select this folder
                          </Button>
                        </div>

                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {folder.folderPath || folder.webUrl || folder.id}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedFolder && selectedSite && selectedDrive && (
              <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-950">
                <p className="font-medium">Selected folder</p>
                <p>
                  {selectedSite.name} / {selectedDrive.name} /{" "}
                  {selectedFolder.folderPath || selectedFolder.name}
                </p>

                <Button
                  type="button"
                  className="mt-3"
                  onClick={saveSelectedFolder}
                  disabled={saveBusy}
                >
                  {saveBusy ? "Saving..." : "Save SharePoint location"}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function statusLabel(status: MicrosoftConnection["status"] | "not_connected") {
  switch (status) {
    case "connected":
      return "Connected";
    case "error":
      return "Error";
    case "disabled":
      return "Disabled";
    default:
      return "Not connected";
  }
}

function statusClassName(status: MicrosoftConnection["status"] | "not_connected") {
  switch (status) {
    case "connected":
      return "text-green-700";
    case "error":
      return "text-red-700";
    case "disabled":
      return "text-muted-foreground";
    default:
      return "text-amber-700";
  }
}

function normaliseSiteResponse(data: Record<string, unknown>) {
  const rawSites = Array.isArray(data?.sites)
    ? data.sites
    : Array.isArray(data?.value)
      ? data.value
      : [];

  return rawSites
    .map((site) => {
      if (!site || typeof site !== "object") return null;

      const row = site as Record<string, unknown>;
      const id = typeof row.id === "string" ? row.id : "";
      const name =
        stringValue(row.name) ||
        stringValue(row.displayName) ||
        stringValue(row.webUrl) ||
        id;

      if (!id) return null;

      return {
        id,
        name,
        webUrl: stringValue(row.webUrl),
      } satisfies SharePointSite;
    })
    .filter((site): site is SharePointSite => Boolean(site));
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

async function getFunctionErrorMessage(error: unknown) {
  const fallback = error instanceof Error ? error.message : "SharePoint request failed";
  const context = error && typeof error === "object" && "context" in error ? error.context : null;

  if (context instanceof Response) {
    try {
      const body = await context.clone().json();
      if (body && typeof body.error === "string") return body.error;
      if (body && typeof body.message === "string") return body.message;
    } catch {
      try {
        const text = await context.clone().text();
        if (text.trim()) return text;
      } catch {
        return fallback;
      }
    }
  }

  return fallback;
}
