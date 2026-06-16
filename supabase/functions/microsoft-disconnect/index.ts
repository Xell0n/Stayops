import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

async function logAuditEvent(
  supabaseAdmin: any,
  input: {
    companyId: string;
    userId: string;
    userEmail?: string | null;
    userName?: string | null;
    connectionId?: string | null;
    req: Request;
  },
) {
  await supabaseAdmin.from("company_audit_logs").insert({
    company_id: input.companyId,
    actor_user_id: input.userId,
    actor_name: input.userName ?? null,
    actor_email: input.userEmail ?? null,
    user_id: input.userId,
    user_name: input.userName ?? null,
    user_email: input.userEmail ?? null,
    action: "microsoft_disconnected",
    target_type: "microsoft_connection",
    target_id: input.connectionId ?? null,
    target_name: "Microsoft 365",
    resource_type: "microsoft_connection",
    resource_id: input.connectionId ?? null,
    resource_label: "Microsoft 365",
    route: "/company/integrations",
    ip_address: input.req.headers.get("x-forwarded-for") ?? input.req.headers.get("cf-connecting-ip"),
    user_agent: input.req.headers.get("user-agent"),
    details: {},
    metadata: {},
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Missing Supabase configuration" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const accessToken = authHeader.slice("Bearer ".length).trim();
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (userError || !user) {
      return jsonResponse({ error: "Invalid user session" }, 401);
    }

    const body = await req.json().catch(() => null);
    const companyId = String(body?.company_id ?? body?.companyId ?? "").trim();

    if (!companyId) {
      return jsonResponse({ error: "Missing company" }, 400);
    }

    const [{ data: platformRole }, { data: companyAdminRole }, { data: connection }] =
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
        supabaseAdmin
          .from("microsoft_connections")
          .select("id")
          .eq("company_id", companyId)
          .maybeSingle(),
      ]);

    if (!platformRole && !companyAdminRole) {
      return jsonResponse({ error: "You do not have permission to disconnect Microsoft 365." }, 403);
    }

    if (connection?.id) {
      await supabaseAdmin
        .from("microsoft_connection_tokens")
        .delete()
        .eq("connection_id", connection.id)
        .eq("company_id", companyId);
    }

    await supabaseAdmin.from("sharepoint_locations").update({ active: false }).eq("company_id", companyId);

    await supabaseAdmin
      .from("microsoft_connections")
      .upsert(
        {
          company_id: companyId,
          status: "disabled",
          connected_by: user.id,
          last_error: null,
          last_error_at: null,
        },
        { onConflict: "company_id" },
      );

    const actorName =
      typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;

    await logAuditEvent(supabaseAdmin, {
      companyId,
      userId: user.id,
      userEmail: user.email ?? null,
      userName: actorName,
      connectionId: connection?.id ?? null,
      req,
    });

    return jsonResponse({ success: true });
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
