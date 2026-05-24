import { supabase } from "@/integrations/supabase/client";

interface AuditLogInput {
  companyId: string;
  action: string;
  targetType?: string;
  targetId?: string | null;
  targetName?: string | null;
  details?: Record<string, unknown>;
}

export async function createCompanyAuditLog({
  companyId,
  action,
  targetType,
  targetId,
  targetName,
  details = {},
}: AuditLogInput) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const actorName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : null;

  const { error } = await supabase.from("company_audit_logs").insert({
    company_id: companyId,
    actor_user_id: user?.id ?? null,
    actor_name: actorName,
    actor_email: user?.email ?? null,
    action,
    target_type: targetType ?? null,
    target_id: targetId ?? null,
    target_name: targetName ?? null,
    details,
  });

  if (error) {
    console.error("Audit log error:", error.message);
  }
}