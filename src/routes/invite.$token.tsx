import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/invite/$token")({
  component: InvitePage,
});

function InvitePage() {
  const { token } = Route.useParams();
  const { user, loading } = useAuth();
  const qc = useQueryClient();

  const { data: invite, isLoading } = useQuery({
    queryKey: ["invite", token],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select(`
          id,
          email,
          company_id,
          role,
          department_id,
          accepted_at,
          companies (
            name
          )
        `)
        .eq("token", token)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  if (loading || isLoading) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Loading invite...
      </div>
    );
  }

  if (!invite || invite.accepted_at) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Card>
          <CardHeader>
            <CardTitle>Invite unavailable</CardTitle>
            <CardDescription>
              This invite was not found or has already been accepted.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  localStorage.setItem("pending_invite_token", token);

  if (!user) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Card>
          <CardHeader>
            <CardTitle>Accept invite</CardTitle>
            <CardDescription>
              You have been invited to join{" "}
              {invite.companies?.name ?? "this company"}.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Create an account using the invited email address, or log in if
              you already have a StayOps account.
            </p>

            <div className="flex gap-2">
              <Button asChild>
                <Link
                  to="/signup"
                  search={{ invite: token }}
                >
                  Create account
                </Link>
              </Button>

              <Button asChild variant="outline">
                <Link to="/login">Log in</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const acceptInvite = async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        toast.error("You need to log in first");
        return;
      }

      const { data, error } = await supabase.functions.invoke("accept-invite", {
        body: {
          inviteToken: token,
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      if (data?.error) {
        toast.error(data.error);
        return;
      }

      localStorage.removeItem("pending_invite_token");

      await qc.invalidateQueries();

      toast.success("Invite accepted");

      window.location.replace("/dashboard");
    } catch (err: unknown) {
      console.error("Accept invite error:", err);

      const msg =
        err && typeof err === "object" && "message" in err
          ? String(err.message)
          : "Something went wrong";

      toast.error(msg);
    }
  };

  return (
    <div className="mx-auto max-w-md p-6">
      <Card>
        <CardHeader>
          <CardTitle>Accept invite</CardTitle>
          <CardDescription>
            You have been invited to join{" "}
            {invite.companies?.name ?? "this company"}.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-md border bg-muted/30 p-4 text-sm">
            <p>
              <strong>Email:</strong> {invite.email}
            </p>

            <p>
              <strong>Role:</strong> {invite.role}
            </p>
          </div>

          <Button className="w-full" onClick={acceptInvite}>
            Accept invite
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}