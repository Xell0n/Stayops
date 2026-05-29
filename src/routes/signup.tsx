import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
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

export const Route = createFileRoute("/signup")({
  component: SignupPage,
});

const schema = z.object({
  full_name: z.string().trim().min(1, "Name required").max(100),
  email: z.string().email("Invalid email").max(255),
  password: z.string().min(8, "At least 8 characters").max(100),
});

interface Invite {
  id: string;
  email: string;
  role: string;
  company_id: string;
  department_id: string | null;
  accepted_at: string | null;
}

function SignupPage() {
  const navigate = useNavigate();
  const inviteToken = new URLSearchParams(window.location.search).get("invite");

  const [invite, setInvite] = useState<Invite | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(true);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const loadInvite = async () => {
      if (!inviteToken) {
        localStorage.removeItem("pending_invite_token");
        setLoadingInvite(false);
        return;
      }

      localStorage.setItem("pending_invite_token", inviteToken);

      const { data, error } = await supabase
        .from("invitations")
        .select(
          `
          id,
          email,
          role,
          company_id,
          department_id,
          accepted_at
        `,
        )
        .eq("token", inviteToken)
        .maybeSingle();

      if (error) {
        toast.error(error.message);
        localStorage.removeItem("pending_invite_token");
        setLoadingInvite(false);
        return;
      }

      if (!data) {
        toast.error("Invite not found");
        localStorage.removeItem("pending_invite_token");
        setLoadingInvite(false);
        return;
      }

      if (data.accepted_at) {
        toast.error("This invite has already been accepted");
        localStorage.removeItem("pending_invite_token");
        setLoadingInvite(false);
        return;
      }

      setInvite(data);
      setEmail(data.email);
      setLoadingInvite(false);
    };

    void loadInvite();
  }, [inviteToken]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!inviteToken || !invite) {
      toast.error("A valid invite is required to create an account.");
      return;
    }

    localStorage.setItem("pending_invite_token", inviteToken);

    const parsed = schema.safeParse({
      full_name: fullName,
      email,
      password,
    });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const invitedEmail = invite.email.trim().toLowerCase();

    if (cleanEmail !== invitedEmail) {
      toast.error("You must sign up using the invited email address.");
      return;
    }

    setBusy(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/invite/${inviteToken}`,
          data: {
            full_name: parsed.data.full_name,
            invite_token: inviteToken,
          },
        },
      });

      if (error) throw error;

      localStorage.setItem("pending_invite_token", inviteToken);

      if (data.session) {
        toast.success("Account created. Accepting invite...");
        window.location.replace(`/invite/${inviteToken}`);
        return;
      }

      toast.success(
        "Account created. Please check your email to confirm your account.",
      );

      navigate({
        to: "/login",
        search: {
          invite: inviteToken,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  if (loadingInvite) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10 text-muted-foreground">
        Checking invite…
      </div>
    );
  }

  if (!inviteToken || !invite) {
    return <Navigate to="/demo-request" />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">
            Create your StayOps account
          </CardTitle>

          <CardDescription>
            You have been invited to join this company.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
            <p>
              <strong>Invited email:</strong> {invite.email}
            </p>

            <p>
              <strong>Role:</strong> {formatRole(invite.role)}
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="full_name">Full name</Label>

              <Input
                id="full_name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>

              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                readOnly
                className="bg-muted"
              />

              <p className="text-xs text-muted-foreground">
                You must use the email address this invite was sent to.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>

              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Creating…" : "Create account"}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              to="/login"
              search={{ invite: inviteToken }}
              className="font-medium text-primary hover:underline"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function formatRole(role: string) {
  return role
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}