import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const schema = z.object({
  email: z.string().email("Invalid email").max(255),
  password: z.string().min(6, "At least 6 characters").max(100),
});

function LoginPage() {
  const navigate = useNavigate();

  const inviteTokenFromUrl = new URLSearchParams(window.location.search).get(
    "invite",
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [busy, setBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);

  useEffect(() => {
    const loadInvite = async () => {
      if (!inviteTokenFromUrl) return;

      localStorage.setItem("pending_invite_token", inviteTokenFromUrl);
      setInviteLoading(true);

      const { data, error } = await supabase
        .from("invitations")
        .select("email, accepted_at")
        .eq("token", inviteTokenFromUrl)
        .maybeSingle();

      setInviteLoading(false);

      if (error) {
        toast.error(error.message);
        return;
      }

      if (!data) {
        toast.error("Invite not found");
        localStorage.removeItem("pending_invite_token");
        return;
      }

      if (data.accepted_at) {
        toast.error("This invite has already been accepted");
        localStorage.removeItem("pending_invite_token");
        return;
      }

      setInviteEmail(data.email);
      setEmail(data.email);
    };

    void loadInvite();
  }, [inviteTokenFromUrl]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const parsed = schema.safeParse({ email, password });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setBusy(true);

    try {
      const { data: signInData, error } =
        await supabase.auth.signInWithPassword({
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
        });

      if (error) throw error;

      const metadataInviteToken =
        typeof signInData.user?.user_metadata?.invite_token === "string"
          ? signInData.user.user_metadata.invite_token.trim()
          : "";

      const storedInviteToken = localStorage.getItem("pending_invite_token");
      const pendingInviteTokens = Array.from(
        new Set(
          [inviteTokenFromUrl, storedInviteToken, metadataInviteToken].filter(
            (token): token is string => Boolean(token),
          ),
        ),
      );

      const userId = signInData.session?.user.id;
      let profileCompanyId: string | null = null;
      let isPlatformAdmin = false;

      if (userId) {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("employment_status, company_id")
          .eq("id", userId)
          .maybeSingle();

        if (profileError) throw profileError;

        profileCompanyId = profile?.company_id ?? null;

        if (profile?.employment_status === "inactive") {
          await supabase.auth.signOut();
          localStorage.removeItem("pending_invite_token");

          toast.error(
            "Your account has been deactivated. Please contact your manager.",
          );

          setBusy(false);
          return;
        }

        const { data: platformRole, error: platformRoleError } = await supabase
          .from("user_roles")
          .select("id")
          .eq("user_id", userId)
          .eq("role", "platform_admin")
          .limit(1)
          .maybeSingle();

        if (platformRoleError) throw platformRoleError;

        isPlatformAdmin = Boolean(platformRole);
      }

      for (const pendingInviteToken of pendingInviteTokens) {
        const { data: invite, error: inviteError } = await supabase
          .from("invitations")
          .select("email, accepted_at")
          .eq("token", pendingInviteToken)
          .maybeSingle();

        if (inviteError) throw inviteError;

        if (!invite || invite.accepted_at) {
          if (storedInviteToken === pendingInviteToken) {
            localStorage.removeItem("pending_invite_token");
          }
          continue;
        }

        const loggedInEmail = signInData.session?.user.email
          ?.trim()
          .toLowerCase();
        const invitedEmail = invite.email.trim().toLowerCase();

        if (loggedInEmail && loggedInEmail !== invitedEmail) {
          if (pendingInviteToken === inviteTokenFromUrl) {
            await supabase.auth.signOut();

            toast.error(
              `This invite is for ${invite.email}. Please log in with that email address.`,
            );

            setBusy(false);
            return;
          }

          continue;
        }

        localStorage.setItem("pending_invite_token", pendingInviteToken);
        window.location.replace(`/invite/${pendingInviteToken}`);
        return;
      }

      localStorage.removeItem("pending_invite_token");

      if (isPlatformAdmin && !profileCompanyId) {
        navigate({ to: "/platform/companies" });
        return;
      }

      navigate({ to: "/dashboard" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const signupLink = inviteTokenFromUrl
    ? {
        to: "/signup" as const,
        search: { invite: inviteTokenFromUrl },
      }
    : {
        to: "/demo-request" as const,
      };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Sign in to StayOps</CardTitle>

          <CardDescription>
            {inviteTokenFromUrl
              ? "Sign in with the invited email address to accept your invite."
              : "Welcome back. Enter your email and password."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {inviteTokenFromUrl && (
            <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
              {inviteLoading ? (
                <p className="text-muted-foreground">Checking invite...</p>
              ) : inviteEmail ? (
                <p>
                  <strong>Invited email:</strong> {inviteEmail}
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Invite details could not be loaded.
                </p>
              )}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>

              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                readOnly={Boolean(inviteEmail)}
                className={inviteEmail ? "bg-muted" : ""}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>

              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {inviteTokenFromUrl ? "Need to create the account?" : "Need access?"}{" "}
            <Link
              {...signupLink}
              className="font-medium text-primary hover:underline"
            >
              {inviteTokenFromUrl ? "Create account" : "Request a demo"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
