import { createFileRoute, Navigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not disconnect Microsoft 365";
      toast.error(msg);
    } finally {
      setDisconnectBusy(false);
    }
  };

  const status = connection?.status ?? "not_connected";
  const connectedName =
    connection?.microsoft_user_name || connection?.microsoft_user_email || "Microsoft 365";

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
            Phase 1 connects your Microsoft tenant. SharePoint folders and PDF uploads will be
            enabled in a later phase.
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

          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-950">
            SharePoint folder browsing, PDF generation and file upload are not active yet.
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
