import {
  createFileRoute,
  Navigate,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useMembership } from "@/hooks/use-membership";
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

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: OnboardingPage,
});

const schema = z.object({
  name: z.string().trim().min(2, "Name too short").max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "lowercase letters, numbers, dashes only"),
});

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

function OnboardingPage() {
  const { user } = useAuth();
  const { data: membership, isLoading } = useMembership();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);

  const [checkingInvite, setCheckingInvite] = useState(true);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const checkPendingInvite = async () => {
      const token = localStorage.getItem("pending_invite_token");

      if (!token) {
        setCheckingInvite(false);
        return;
      }

      const { data: invite, error } = await supabase
        .from("invitations")
        .select("id, email, accepted_at")
        .eq("token", token)
        .maybeSingle();

      if (error) {
        toast.error(error.message);
        localStorage.removeItem("pending_invite_token");
        setCheckingInvite(false);
        return;
      }

      if (!invite || invite.accepted_at) {
        localStorage.removeItem("pending_invite_token");
        setCheckingInvite(false);
        return;
      }

      const currentEmail = user?.email?.trim().toLowerCase();
      const inviteEmail = invite.email.trim().toLowerCase();

      if (currentEmail && currentEmail !== inviteEmail) {
        localStorage.removeItem("pending_invite_token");
        setCheckingInvite(false);
        return;
      }

      setPendingInviteToken(token);
      setCheckingInvite(false);
    };

    void checkPendingInvite();
  }, [user?.email]);

  if (isLoading || checkingInvite) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (membership?.company) {
    return <Navigate to="/dashboard" />;
  }

  if (pendingInviteToken) {
    return (
      <Navigate
        to="/invite/$token"
        params={{
          token: pendingInviteToken,
        }}
      />
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!user) return;

    const parsed = schema.safeParse({
      name,
      slug: slug || slugify(name),
    });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setBusy(true);

    try {
      const { data: company, error: cErr } = await supabase
        .from("companies")
        .insert({
          name: parsed.data.name,
          slug: parsed.data.slug,
          created_by: user.id,
        })
        .select()
        .single();

      if (cErr) throw cErr;

      const { error: rErr } = await supabase.from("user_roles").insert({
        user_id: user.id,
        company_id: company.id,
        role: "company_admin",
      });

      if (rErr) throw rErr;

      const { error: pErr } = await supabase
        .from("profiles")
        .update({
          company_id: company.id,
        })
        .eq("id", user.id);

      if (pErr) throw pErr;

      await qc.invalidateQueries();

      toast.success("Workspace created");

      navigate({
        to: "/dashboard",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>Create your workspace</CardTitle>

          <CardDescription>
            Set up a company so your team can collaborate.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Company name</Label>

              <Input
                id="name"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);

                  if (!slug) {
                    setSlug(slugify(e.target.value));
                  }
                }}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="slug">URL slug</Label>

              <Input
                id="slug"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />

              <p className="text-xs text-muted-foreground">
                Lowercase letters, numbers, and dashes.
              </p>
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Creating…" : "Create workspace"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}