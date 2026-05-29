import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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

interface Invite {
  id: string;
  email: string;
  company_id: string;
  role: string;
  department_id: string | null;
  accepted_at: string | null;
}

function InvitePage() {
  const { token } = Route.useParams();
  const { user, loading } = useAuth();
  const qc = useQueryClient();

  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const { data: invite, isLoading } = useQuery<Invite | null>({
    queryKey: ["invite", token],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select(
          `
          id,
          email,
          company_id,
          role,
          department_id,
          accepted_at
        `,
        )
        .eq("token", token)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (loading || isLoading || accepting || accepted) return;
    if (!user || !invite || invite.accepted_at) return;

    const acceptInviteAutomatically = async () => {
      setAccepting(true);

      try {
        const userEmail = user.email?.trim().toLowerCase();
        const inviteEmail = invite.email.trim().toLowerCase();

        if (!userEmail || userEmail !== inviteEmail) {
          toast.error(
            `This invite is for ${invite.email}. Please log in with that email address.`,
          );
          setAccepting(false);
          return;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          toast.error("You need to log in first");
          setAccepting(false);
          return;
        }

        const { data, error } = await supabase.functions.invoke(
          "accept-invite",
          {
            body: {
              inviteToken: token,
            },
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          },
        );

        if (error) {
          toast.error(error.message);
          setAccepting(false);
          return;
        }

        if (data?.error) {
          toast.error(data.error);
          setAccepting(false);
          return;
        }

        localStorage.removeItem("pending_invite_token");

        await qc.invalidateQueries();

        setAccepted(true);
        toast.success("Invite accepted");

        window.location.replace("/dashboard");
      } catch (err: unknown) {
        const msg =
          err && typeof err === "object" && "message" in err
            ? String(err.message)
            : "Something went wrong";

        toast.error(msg);
        setAccepting(false);
      }
    };

    void acceptInviteAutomatically();
  }, [loading, isLoading, accepting, accepted, user, invite, token, qc]);

  if (loading || isLoading) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Loading invite...
      </div>
    );
  }

  if (!invite) {
    return (
      <InviteMessage
        title="Invite not found"
        description="This invite link is invalid or has expired."
      />
    );
  }

  if (invite.accepted_at) {
    return (
      <InviteMessage
        title="Invite already accepted"
        description="This invite has already been accepted. You can log in to continue."
        action={
          <Button asChild>
            <Link to="/login">Go to login</Link>
          </Button>
        }
      />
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
              You have been invited to join StayOps.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-4 text-sm">
              <p>
                <strong>Email:</strong> {invite.email}
              </p>

              <p>
                <strong>Role:</strong> {formatRole(invite.role)}
              </p>
            </div>

            <p className="text-sm text-muted-foreground">
              Create an account using the invited email address. Once your
              account is created, the invite will be accepted automatically.
            </p>

            <div className="flex gap-2">
              <Button asChild>
                <Link to="/signup" search={{ invite: token }}>
                  Create account
                </Link>
              </Button>

              <Button asChild variant="outline">
                <Link to="/login" search={{ invite: token }}>
                  Log in
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const userEmail = user.email?.trim().toLowerCase();
  const inviteEmail = invite.email.trim().toLowerCase();

  if (userEmail && userEmail !== inviteEmail) {
    return (
      <InviteMessage
        title="Wrong account"
        description={`This invite is for ${invite.email}. Please sign out and use that email address.`}
        action={
          <Button
            variant="outline"
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.replace(`/invite/${token}`);
            }}
          >
            Sign out
          </Button>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-md p-6">
      <Card>
        <CardHeader>
          <CardTitle>
            {accepting ? "Accepting invite..." : "Preparing your account..."}
          </CardTitle>

          <CardDescription>
            Please wait while we connect your account to the company workspace.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="rounded-md border bg-muted/30 p-4 text-sm">
            <p>
              <strong>Email:</strong> {invite.email}
            </p>

            <p>
              <strong>Role:</strong> {formatRole(invite.role)}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function InviteMessage({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md p-6">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>

        {action && <CardContent>{action}</CardContent>}
      </Card>
    </div>
  );
}

function formatRole(role: string) {
  return role
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}