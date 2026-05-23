import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const parsed = schema.safeParse({ email, password });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setBusy(true);

    const { data: signInData, error } = await supabase.auth.signInWithPassword(
      parsed.data,
    );

    if (error) {
      setBusy(false);
      toast.error(error.message);
      return;
    }

    const userId = signInData.session?.user.id;

    if (userId) {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("employment_status")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) {
        setBusy(false);
        toast.error(profileError.message);
        return;
      }

      if (profile?.employment_status === "inactive") {
        await supabase.auth.signOut();
        localStorage.removeItem("pending_invite_token");
        setBusy(false);
        toast.error(
          "Your account has been deactivated. Please contact your manager.",
        );
        return;
      }
    }

    const pendingInviteToken = localStorage.getItem("pending_invite_token");

    if (pendingInviteToken) {
      const { data: invite } = await supabase
        .from("invitations")
        .select("id, accepted_at")
        .eq("token", pendingInviteToken)
        .maybeSingle();

      if (invite && !invite.accepted_at) {
        setBusy(false);

        navigate({
          to: "/invite/$token",
          params: {
            token: pendingInviteToken,
          },
        });

        return;
      }

      localStorage.removeItem("pending_invite_token");
    }

    setBusy(false);
    navigate({ to: "/dashboard" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Sign in to StayOps</CardTitle>
          <CardDescription>
            Welcome back. Enter your email and password.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>

              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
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
            Need access?{" "}
            <Link
              to="/demo-request"
              className="font-medium text-primary hover:underline"
            >
              Request a demo
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}