import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { logViewEvent } from "@/lib/audit-log";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Activity,
  Archive,
  CheckCircle2,
  FileText,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/company/logs")({
  component: CompanyLogsPage,
});

interface AuditLog {
  id: string;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_name: string | null;
  user_name: string | null;
  user_email: string | null;
  resource_type: string | null;
  resource_id: string | null;
  resource_label: string | null;
  route: string | null;
  metadata: Record<string, unknown> | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

function CompanyLogsPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const isAdmin = hasRole(membership?.roles ?? [], "platform_admin", "company_admin");

  const {
    data: logs = [],
    isLoading,
    isError,
    error,
  } = useQuery<AuditLog[]>({
    queryKey: ["company-audit-logs", companyId],
    enabled: !!companyId && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_audit_logs")
        .select(
          "id, actor_name, actor_email, user_name, user_email, action, target_type, target_id, target_name, resource_type, resource_id, resource_label, route, metadata, details, created_at",
        )
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;

      return data ?? [];
    },
  });

  const actionOptions = useMemo(() => {
    return Array.from(new Set(logs.map((log) => log.action))).sort();
  }, [logs]);

  const resourceOptions = useMemo(() => {
    return Array.from(
      new Set(logs.map((log) => log.resource_type ?? log.target_type).filter(Boolean)),
    ).sort() as string[];
  }, [logs]);

  const userOptions = useMemo(() => {
    return Array.from(
      new Set(
        logs
          .map((log) => log.user_email ?? log.actor_email ?? log.user_name ?? log.actor_name)
          .filter(Boolean),
      ),
    ).sort() as string[];
  }, [logs]);

  useEffect(() => {
    if (!companyId || !isAdmin) return;

    void logViewEvent({
      companyId,
      resourceType: "company_audit_logs",
      resourceId: companyId,
      resourceLabel: "Company logs",
      route: "/company/logs",
    });
  }, [companyId, isAdmin]);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();

    return logs.filter((log) => {
      const matchesAction = actionFilter === "all" || log.action === actionFilter;
      const resourceType = log.resource_type ?? log.target_type ?? "";
      const userLabel = log.user_email ?? log.actor_email ?? log.user_name ?? log.actor_name ?? "";
      const createdAt = new Date(log.created_at).getTime();

      const matchesResource = resourceFilter === "all" || resourceType === resourceFilter;
      const matchesUser = userFilter === "all" || userLabel === userFilter;
      const matchesFrom = !fromDate || createdAt >= new Date(`${fromDate}T00:00:00`).getTime();
      const matchesTo = !toDate || createdAt <= new Date(`${toDate}T23:59:59`).getTime();
      const searchableText = [
        log.action,
        log.user_name,
        log.user_email,
        log.actor_name,
        log.actor_email,
        resourceType,
        log.resource_label,
        log.target_name,
        log.route,
        log.metadata ? JSON.stringify(removeHiddenDetails(log.metadata)) : "",
        log.details ? JSON.stringify(removeHiddenDetails(log.details)) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = !query || searchableText.includes(query);

      return (
        matchesAction && matchesResource && matchesUser && matchesFrom && matchesTo && matchesSearch
      );
    });
  }, [logs, search, actionFilter, resourceFilter, userFilter, fromDate, toDate]);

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
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10">
            <Shield className="h-5 w-5 text-primary" />
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Company logs</h1>

            <p className="text-sm text-muted-foreground">
              Recent admin and operational activity for{" "}
              <span className="font-medium text-foreground">{membership.company.name}</span>.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <SummaryCard title="Total logs" value={logs.length} description="Latest 100 records" />

        <SummaryCard title="Visible now" value={filteredLogs.length} description="After filters" />

        <SummaryCard
          title="Action types"
          value={actionOptions.length}
          description="Different activity categories"
        />
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div>
            <CardTitle>Activity log</CardTitle>

            <CardDescription>
              A clear timeline of important activity inside this company workspace.
            </CardDescription>
          </div>

          <div className="grid gap-3 md:grid-cols-[1fr_200px_200px_200px_160px_160px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by user, action, target, or details..."
                className="pl-9"
              />
            </div>

            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by action" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="all">All actions</SelectItem>

                {actionOptions.map((action) => (
                  <SelectItem key={action} value={action}>
                    {formatAction(action)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={resourceFilter} onValueChange={setResourceFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Resource type" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="all">All resources</SelectItem>
                {resourceOptions.map((resource) => (
                  <SelectItem key={resource} value={resource}>
                    {formatDetailKey(resource)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={userFilter} onValueChange={setUserFilter}>
              <SelectTrigger>
                <SelectValue placeholder="User" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="all">All users</SelectItem>
                {userOptions.map((user) => (
                  <SelectItem key={user} value={user}>
                    {user}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              aria-label="From date"
            />

            <Input
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              aria-label="To date"
            />
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <LogsLoadingState />
          ) : isError ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6">
              <p className="font-medium text-destructive">Unable to load company logs</p>

              <p className="mt-1 text-sm text-muted-foreground">
                {error instanceof Error ? error.message : "Please try again later."}
              </p>
            </div>
          ) : logs.length === 0 ? (
            <EmptyLogsState />
          ) : filteredLogs.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No matching logs</p>

              <p className="mt-1 text-sm text-muted-foreground">
                Try changing the search text or action filter.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((log) => (
                <LogItem key={log.id} log={log} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryCard({
  title,
  value,
  description,
}: {
  title: string;
  value: number;
  description: string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{title}</p>

        <p className="mt-2 text-3xl font-semibold tracking-tight">{value}</p>

        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function LogItem({ log }: { log: AuditLog }) {
  const config = getActionConfig(log.action);
  const Icon = config.icon;

  const actor = log.actor_name || log.actor_email || "Unknown user";
  const user = log.user_name || log.user_email || actor;
  const actorSubtext =
    log.user_name && log.user_email
      ? log.user_email
      : log.actor_name && log.actor_email
        ? log.actor_email
        : "System activity";

  const resourceType = log.resource_type ?? log.target_type;
  const resourceLabel = log.resource_label ?? log.target_name;
  const visibleDetails = log.metadata
    ? removeHiddenDetails(log.metadata)
    : log.details
      ? removeHiddenDetails(log.details)
      : null;
  const hasVisibleDetails = visibleDetails && Object.keys(visibleDetails).length > 0;

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex gap-3">
          <div className={`mt-0.5 rounded-xl p-2 ${config.iconClass}`}>
            <Icon className="h-4 w-4" />
          </div>

          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold leading-none">{formatAction(log.action)}</p>

              <Badge variant={config.badgeVariant}>{config.label}</Badge>
            </div>

            <div className="grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide">Performed by</p>

                <p className="mt-0.5 font-medium text-foreground">{user}</p>

                <p className="text-xs">{actorSubtext}</p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wide">Target</p>

                <p className="mt-0.5 font-medium text-foreground">
                  {resourceLabel || "No specific target"}
                </p>

                <p className="text-xs">
                  {resourceType ? formatDetailKey(resourceType) : "General activity"}
                </p>
              </div>
            </div>

            {log.route && (
              <p className="text-xs text-muted-foreground">
                Route: <span className="font-medium">{log.route}</span>
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 text-left lg:text-right">
          <p className="text-sm font-medium">{formatDate(log.created_at)}</p>

          <p className="text-xs text-muted-foreground">{formatRelativeTime(log.created_at)}</p>
        </div>
      </div>

      {hasVisibleDetails && (
        <div className="mt-4 rounded-lg bg-muted/60 p-3">
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Details
          </p>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {Object.entries(visibleDetails).map(([key, value]) => (
              <div key={key} className="rounded-md border bg-background px-3 py-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {formatDetailKey(key)}
                </p>

                <p className="mt-1 break-words text-sm font-medium">{formatDetailValue(value)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function LogsLoadingState() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-28 animate-pulse rounded-xl border bg-muted/40" />
      ))}
    </div>
  );
}

function EmptyLogsState() {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
        <Activity className="h-5 w-5 text-muted-foreground" />
      </div>

      <p className="mt-4 font-medium">No logs yet</p>

      <p className="mt-1 text-sm text-muted-foreground">
        Important actions will appear here once admins start using the system.
      </p>
    </div>
  );
}

function removeHiddenDetails(details: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(details).filter(([key]) => !isHiddenDetailKey(key)));
}

function isHiddenDetailKey(key: string) {
  const normalisedKey = key.toLowerCase().replaceAll("-", "_").replaceAll(" ", "_");

  return (
    normalisedKey === "department_id" ||
    normalisedKey === "departmentid" ||
    normalisedKey === "old_department_id" ||
    normalisedKey === "new_department_id" ||
    normalisedKey === "previous_department_id" ||
    normalisedKey.endsWith("_department_id") ||
    normalisedKey.endsWith("departmentid")
  );
}

function getActionConfig(action: string): {
  label: string;
  icon: typeof Activity;
  iconClass: string;
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
} {
  if (action.includes("invite")) {
    return {
      label: "Invitation",
      icon: UserPlus,
      iconClass: "bg-blue-500/10 text-blue-600",
      badgeVariant: "secondary",
    };
  }

  if (action.includes("deactivated")) {
    return {
      label: "User access",
      icon: UserMinus,
      iconClass: "bg-orange-500/10 text-orange-600",
      badgeVariant: "outline",
    };
  }

  if (action.includes("reactivated")) {
    return {
      label: "User access",
      icon: CheckCircle2,
      iconClass: "bg-green-500/10 text-green-600",
      badgeVariant: "secondary",
    };
  }

  if (action.includes("role")) {
    return {
      label: "Permission",
      icon: UserCog,
      iconClass: "bg-purple-500/10 text-purple-600",
      badgeVariant: "secondary",
    };
  }

  if (action.includes("department")) {
    return {
      label: "Team",
      icon: Users,
      iconClass: "bg-indigo-500/10 text-indigo-600",
      badgeVariant: "outline",
    };
  }

  if (action.includes("archived")) {
    return {
      label: "Archive",
      icon: Archive,
      iconClass: "bg-yellow-500/10 text-yellow-700",
      badgeVariant: "outline",
    };
  }

  if (action.includes("restored")) {
    return {
      label: "Restore",
      icon: RotateCcw,
      iconClass: "bg-green-500/10 text-green-600",
      badgeVariant: "secondary",
    };
  }

  if (action.includes("deleted")) {
    return {
      label: "Deletion",
      icon: Trash2,
      iconClass: "bg-red-500/10 text-red-600",
      badgeVariant: "destructive",
    };
  }

  if (action.includes("form")) {
    return {
      label: "Form",
      icon: FileText,
      iconClass: "bg-slate-500/10 text-slate-600",
      badgeVariant: "outline",
    };
  }

  return {
    label: "Activity",
    icon: Activity,
    iconClass: "bg-muted text-muted-foreground",
    badgeVariant: "outline",
  };
}

function formatAction(action: string) {
  const map: Record<string, string> = {
    invite_sent: "Invite sent",
    user_deactivated: "User deactivated",
    user_reactivated: "User reactivated",
    role_changed: "Role changed",
    department_changed: "Department changed",
    form_archived: "Form archived",
    form_restored: "Form restored",
    form_deleted: "Form deleted",
  };

  return map[action] ?? action.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatDetailKey(key: string) {
  return key
    .replaceAll("_", " ")
    .replace(/([A-Z])/g, " $1")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function formatDetailValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "None";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.length ? value.map(formatDetailValue).join(", ") : "None";
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return "Unable to display value";
    }
  }

  return String(value);
}

function formatDate(date: string) {
  return new Date(date).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRelativeTime(date: string) {
  const createdAt = new Date(date).getTime();
  const now = Date.now();
  const diffInSeconds = Math.floor((now - createdAt) / 1000);

  if (diffInSeconds < 60) return "Just now";

  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;

  const diffInWeeks = Math.floor(diffInDays / 7);
  if (diffInWeeks < 5) return `${diffInWeeks}w ago`;

  return "Older activity";
}
