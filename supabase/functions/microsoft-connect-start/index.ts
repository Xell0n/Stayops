import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { base64UrlEncode, hashOpaqueState } from "../_shared/microsoft-tokens.ts";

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
    const clientId = Deno.env.get("MICROSOFT_CLIENT_ID");
    const microsoftTenant = Deno.env.get("MICROSOFT_TENANT_ID") || "organizations";
    const redirectUri =
      Deno.env.get("MICROSOFT_REDIRECT_URI") ||
      `${supabaseUrl}/functions/v1/microsoft-connect-callback`;

    if (!supabaseUrl || !serviceRoleKey || !clientId) {
      return jsonResponse({ error: "Missing Microsoft or Supabase configuration" }, 500);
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
        supabaseAdmin.from("companies").select("id, name").eq("id", companyId).maybeSingle(),
      ]);

    if (!company) {
      return jsonResponse({ error: "Company not found" }, 404);
    }

    if (!platformRole && !companyAdminRole) {
      return jsonResponse({ error: "You do not have permission to connect Microsoft 365." }, 403);
    }

    const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
    const stateHash = await hashOpaqueState(state);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: stateError } = await supabaseAdmin.from("microsoft_oauth_states").insert({
      state_hash: stateHash,
      company_id: companyId,
      user_id: user.id,
      expires_at: expiresAt,
    });

    if (stateError) {
      return jsonResponse({ error: "Unable to start Microsoft connection" }, 500);
    }

    const authorizeUrl = new URL(
      `https://login.microsoftonline.com/${encodeURIComponent(
        microsoftTenant,
      )}/oauth2/v2.0/authorize`,
    );

    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("response_mode", "query");
    authorizeUrl.searchParams.set("scope", "User.Read offline_access");
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("prompt", "select_account");

    return jsonResponse({
      authorizationUrl: authorizeUrl.toString(),
    });
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
