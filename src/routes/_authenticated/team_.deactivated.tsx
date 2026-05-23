import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/team_/deactivated")({
  component: DeactivatedUsersPage,
});

interface DeactivatedUser {
  id: string;
  full_name: string | null;
  email: string | null;
  job_title: string | null;
  employment_status: string;
  company_id: string | null;
}

function DeactivatedUsersPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const companyId = membership?.company?.id;

  const isAdmin = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const { data: users = [], isLoading } = useQuery<DeactivatedUser[]>({
    queryKey: ["deactivated-team", companyId],
    enabled: !!companyId && isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, job_title, employment_status, company_id")
        .eq("company_id", companyId!)
        .eq("employment_status", "inactive")
        .order("full_name");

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
    return <Navigate to="/team" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Deactivated users
          </h1>
          <p className="text-sm text-muted-foreground">
            View inactive users for {membership.company.name}.
          </p>
        </div>

        <Button asChild variant="outline">
          <Link to="/team">Back to Team</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Inactive users</CardTitle>
          <CardDescription>
            These users no longer appear in the active team list.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">
              Loading deactivated users...
            </p>
          ) : users.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No deactivated users</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Deactivated staff will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {users.map((user) => (
                <div
                  key={user.id}
                  className="rounded-xl border bg-card p-4 shadow-sm"
                >
                  <p className="font-semibold">
                    {user.full_name ?? "Unnamed user"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {user.email ?? "No email"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {user.job_title ?? "No job title"}
                  </p>
                  <p className="mt-2 text-xs font-medium text-slate-600">
                    Status: {user.employment_status}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}