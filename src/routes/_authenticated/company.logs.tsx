import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/company/logs")({
  component: CompanyLogsPage,
});

interface AuditLog {
  id: string;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_name: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

function CompanyLogsPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;

  const isAdmin = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const { data: logs = [], isLoading } = useQuery<AuditLog[]>({
    queryKey: ["company-audit-logs", companyId],
    enabled: !!companyId && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_audit_logs")
        .select(
          "id, actor_name, actor_email, action, target_type, target_name, details, created_at",
        )
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false })
        .limit(100);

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

  if (!isAdmin) {
    return <Navigate to="/dashboard" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Company logs</h1>
        <p className="text-sm text-muted-foreground">
          Recent admin and operational activity for {membership.company.name}.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Activity log</CardTitle>
          <CardDescription>
            Shows recent important actions inside this company workspace.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading logs...</p>
          ) : logs.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No logs yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Actions will appear here once admins start using the system.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border bg-card p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="font-semibold">{formatAction(log.action)}</p>

                      <p className="text-sm text-muted-foreground">
                        {log.actor_name || log.actor_email || "Unknown user"}
                        {log.target_name ? ` → ${log.target_name}` : ""}
                      </p>

                      {log.target_type && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Target: {log.target_type}
                        </p>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </p>
                  </div>

                  {log.details && Object.keys(log.details).length > 0 && (
                    <pre className="mt-3 overflow-auto rounded-md bg-muted p-3 text-xs text-muted-foreground">
                      {JSON.stringify(log.details, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function formatAction(action: string) {
  return action
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}