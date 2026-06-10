import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useMembership } from "@/hooks/use-membership";
import { supabase } from "@/integrations/supabase/client";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: OnboardingPage,
});

function OnboardingPage() {
  const { user } = useAuth();
  const { data: membership, isLoading } = useMembership();
  const [checkingInvite, setCheckingInvite] = useState(true);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    null,
  );
  const [inviteError, setInviteError] = useState(
    "A valid invitation is required to join StayOps.",
  );

  const userId = user?.id;
  const userEmail = user?.email?.trim().toLowerCase() ?? "";
  const companyId = membership?.company?.id;
  const profileCompanyId = membership?.profile?.company_id;
  const isCompanylessPlatformAdmin =
    Boolean(membership?.isPlatformAdmin) && !profileCompanyId;
  const metadataInviteToken =
    typeof user?.user_metadata?.invite_token === "string"
      ? user.user_metadata.invite_token.trim()
      : "";

  useEffect(() => {
    const checkPendingInvite = async () => {
      if (!userId) {
        setCheckingInvite(false);
        return;
      }

      if (isCompanylessPlatformAdmin) {
        localStorage.removeItem("pending_invite_token");
        setCheckingInvite(false);
        return;
      }

      if (companyId) {
        localStorage.removeItem("pending_invite_token");
        setCheckingInvite(false);
        return;
      }

      const storedInviteToken = localStorage.getItem("pending_invite_token");
      const candidateTokens = Array.from(
        new Set(
          [storedInviteToken, metadataInviteToken].filter(
            (token): token is string => Boolean(token),
          ),
        ),
      );

      for (const token of candidateTokens) {
        const { data: invite, error } = await supabase
          .from("invitations")
          .select("email, accepted_at")
          .eq("token", token)
          .maybeSingle();

        if (error) {
          toast.error(error.message);
          setInviteError("We could not verify your invitation. Please try again.");
          setCheckingInvite(false);
          return;
        }

        if (invite?.accepted_at) {
          if (storedInviteToken === token) {
            localStorage.removeItem("pending_invite_token");
          }
          continue;
        }

        if (
          invite &&
          userEmail &&
          invite.email.trim().toLowerCase() === userEmail
        ) {
          localStorage.setItem("pending_invite_token", token);
          setPendingInviteToken(token);
          setCheckingInvite(false);
          return;
        }
      }

      if (userEmail) {
        const { data: emailInvite, error } = await supabase
          .from("invitations")
          .select("token")
          .ilike("email", userEmail)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error) {
          toast.error(error.message);
          setInviteError("We could not verify your invitation. Please try again.");
          setCheckingInvite(false);
          return;
        }

        if (emailInvite?.token) {
          localStorage.setItem("pending_invite_token", emailInvite.token);
          setPendingInviteToken(emailInvite.token);
          setCheckingInvite(false);
          return;
        }
      }

      localStorage.removeItem("pending_invite_token");
      setCheckingInvite(false);
    };

    void checkPendingInvite();
  }, [
    companyId,
    isCompanylessPlatformAdmin,
    metadataInviteToken,
    userEmail,
    userId,
  ]);

  if (isLoading || checkingInvite) {
    return <div className="text-muted-foreground">Loading...</div>;
  }

  if (membership?.company) {
    return <Navigate to="/dashboard" />;
  }

  if (isCompanylessPlatformAdmin) {
    return <Navigate to="/platform/companies" />;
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

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>Valid invitation required</CardTitle>
          <CardDescription>{inviteError}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
