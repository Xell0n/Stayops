export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

export async function requireMicrosoftAdmin(req: Request, supabaseAdmin: any, companyId: string) {
  const authHeader = req.headers.get("Authorization");

  if (!authHeader?.startsWith("Bearer ")) {
    return {
      error: jsonResponse({ error: "Missing authorization header" }, 401),
    };
  }

  const accessToken = authHeader.slice("Bearer ".length).trim();
  const {
    data: { user },
    error: userError,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (userError || !user) {
    return {
      error: jsonResponse({ error: "Invalid user session" }, 401),
    };
  }

  const [{ data: platformRole }, { data: companyAdminRole }, { data: company }] =
    await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("role", "platform_admin")
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("company_id", companyId)
        .eq("role", "company_admin")
        .maybeSingle(),
      supabaseAdmin.from("companies").select("id").eq("id", companyId).maybeSingle(),
    ]);

  if (!company) {
    return {
      error: jsonResponse({ error: "Company not found" }, 404),
    };
  }

  if (!platformRole && !companyAdminRole) {
    return {
      error: jsonResponse({ error: "You do not have permission to manage SharePoint." }, 403),
    };
  }

  return { user };
}

export async function logMicrosoftAuditEvent(
  supabaseAdmin: any,
  input: {
    companyId: string;
    user: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    };
    action: string;
    resourceId?: string | null;
    resourceLabel?: string | null;
    metadata?: Record<string, unknown>;
    req: Request;
  },
) {
  const actorName =
    typeof input.user.user_metadata?.full_name === "string"
      ? input.user.user_metadata.full_name
      : null;

  await supabaseAdmin.from("company_audit_logs").insert({
    company_id: input.companyId,
    actor_user_id: input.user.id,
    actor_name: actorName,
    actor_email: input.user.email ?? null,
    user_id: input.user.id,
    user_name: actorName,
    user_email: input.user.email ?? null,
    action: input.action,
    target_type: "sharepoint_location",
    target_id: input.resourceId ?? null,
    target_name: input.resourceLabel ?? "SharePoint location",
    resource_type: "sharepoint_location",
    resource_id: input.resourceId ?? null,
    resource_label: input.resourceLabel ?? "SharePoint location",
    route: "/company/integrations",
    ip_address: input.req.headers.get("x-forwarded-for") ?? input.req.headers.get("cf-connecting-ip"),
    user_agent: input.req.headers.get("user-agent"),
    details: input.metadata ?? {},
    metadata: input.metadata ?? {},
  });
}
