import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encryptToken, hashOpaqueState } from "../_shared/microsoft-tokens.ts";

type MicrosoftTokenResponse = {
  token_type?: string;
  scope?: string;
  expires_in?: number;
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

type MicrosoftMe = {
  id?: string;
  displayName?: string;
  mail?: string | null;
  userPrincipalName?: string | null;
};

type OAuthStateRow = {
  id: string;
  company_id: string;
  user_id: string;
  expires_at: string;
  consumed_at: string | null;
};

function base64UrlDecode(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function base64UrlDecodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlDecode(value))) as T;
}

function decodeJwtPayload(token: string) {
  const [, payload] = token.split(".");
  if (!payload) return {};
  return base64UrlDecodeJson<Record<string, unknown>>(payload);
}

function appRedirect(path: string) {
  const appUrl = Deno.env.get("VITE_APP_URL") || Deno.env.get("APP_URL") || "https://stayops.co.uk";
  return Response.redirect(`${appUrl}${path}`, 302);
}

async function consumeOAuthState(supabaseAdmin: any, state: string) {
  const stateHash = await hashOpaqueState(state);
  const { data: stateRow, error: stateError } = await supabaseAdmin
    .from("microsoft_oauth_states")
    .select("id, company_id, user_id, expires_at, consumed_at")
    .eq("state_hash", stateHash)
    .maybeSingle();

  if (stateError) throw stateError;

  const typedState = stateRow as OAuthStateRow | null;

  if (!typedState) throw new Error("Invalid Microsoft connection state");
  if (typedState.consumed_at) throw new Error("Microsoft connection state was already used");
  if (new Date(typedState.expires_at).getTime() < Date.now()) {
    throw new Error("Microsoft connection state expired");
  }

  const { data: consumedState, error: consumeError } = await supabaseAdmin
    .from("microsoft_oauth_states")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", typedState.id)
    .is("consumed_at", null)
    .select("id, company_id, user_id, expires_at, consumed_at")
    .maybeSingle();

  if (consumeError) throw consumeError;
  if (!consumedState) throw new Error("Microsoft connection state was already used");

  return consumedState as OAuthStateRow;
}

async function logAuditEvent(
  supabaseAdmin: any,
  input: {
    companyId: string;
    userId: string;
    userEmail?: string | null;
    userName?: string | null;
    action: string;
    resourceId?: string | null;
    resourceLabel?: string | null;
    metadata?: Record<string, unknown>;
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
    action: input.action,
    target_type: "microsoft_connection",
    target_id: input.resourceId ?? null,
    target_name: input.resourceLabel ?? "Microsoft 365",
    resource_type: "microsoft_connection",
    resource_id: input.resourceId ?? null,
    resource_label: input.resourceLabel ?? "Microsoft 365",
    route: "/company/integrations",
    ip_address: input.req.headers.get("x-forwarded-for") ?? input.req.headers.get("cf-connecting-ip"),
    user_agent: input.req.headers.get("user-agent"),
    details: input.metadata ?? {},
    metadata: input.metadata ?? {},
  });
}

async function recordConnectionFailure(
  supabaseAdmin: any,
  input: {
    companyId: string;
    userId: string;
    message: string;
  },
) {
  const { data: existingConnection } = await supabaseAdmin
    .from("microsoft_connections")
    .select("id, status")
    .eq("company_id", input.companyId)
    .maybeSingle();

  const message = input.message.slice(0, 500);

  if (existingConnection?.status === "connected") {
    const { data: tokenRow } = await supabaseAdmin
      .from("microsoft_connection_tokens")
      .select("connection_id")
      .eq("connection_id", existingConnection.id)
      .eq("company_id", input.companyId)
      .maybeSingle();

    if (tokenRow) {
      await supabaseAdmin
        .from("microsoft_connections")
        .update({
          last_error: message,
          last_error_at: new Date().toISOString(),
        })
        .eq("id", existingConnection.id)
        .eq("company_id", input.companyId);

      return existingConnection.id as string;
    }
  }

  const { data: failedConnection } = await supabaseAdmin
    .from("microsoft_connections")
    .upsert(
      {
        company_id: input.companyId,
        status: "error",
        connected_by: input.userId,
        last_error: message,
        last_error_at: new Date().toISOString(),
      },
      { onConflict: "company_id" },
    )
    .select("id")
    .maybeSingle();

  return failedConnection?.id as string | undefined;
}

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const clientId = Deno.env.get("MICROSOFT_CLIENT_ID");
  const clientSecret = Deno.env.get("MICROSOFT_CLIENT_SECRET");
  const microsoftTenant = Deno.env.get("MICROSOFT_TENANT_ID") || "organizations";
  const redirectUri =
    Deno.env.get("MICROSOFT_REDIRECT_URI") ||
    `${supabaseUrl}/functions/v1/microsoft-connect-callback`;

  if (!supabaseUrl || !serviceRoleKey || !clientId || !clientSecret) {
    return appRedirect("/company/integrations?microsoft=error&reason=missing_config");
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let stateRow: OAuthStateRow | null = null;
  let actorEmail: string | null = null;
  let actorName: string | null = null;

  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const microsoftError = url.searchParams.get("error");
    const microsoftErrorDescription = url.searchParams.get("error_description");

    if (!state) throw new Error("Missing Microsoft connection state");

    stateRow = await consumeOAuthState(supabaseAdmin, state);

    const { data: actor } = await supabaseAdmin.auth.admin.getUserById(stateRow.user_id);
    actorEmail = actor.user?.email ?? null;
    actorName =
      typeof actor.user?.user_metadata?.full_name === "string"
        ? actor.user.user_metadata.full_name
        : null;

    const [{ data: platformRole }, { data: companyAdminRole }] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", stateRow.user_id)
        .eq("role", "platform_admin")
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", stateRow.user_id)
        .eq("company_id", stateRow.company_id)
        .eq("role", "company_admin")
        .maybeSingle(),
    ]);

    if (!platformRole && !companyAdminRole) {
      throw new Error("User no longer has permission to connect Microsoft 365");
    }

    if (microsoftError) throw new Error(microsoftErrorDescription || microsoftError);
    if (!code) throw new Error("Missing Microsoft authorization code");

    const tokenResponse = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(
        microsoftTenant,
      )}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      },
    );

    const tokenJson = (await tokenResponse.json()) as MicrosoftTokenResponse;

    if (!tokenResponse.ok || tokenJson.error || !tokenJson.access_token || !tokenJson.refresh_token) {
      throw new Error(tokenJson.error_description || tokenJson.error || "Microsoft token exchange failed");
    }

    const meResponse = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
      },
    });
    const me = (await meResponse.json()) as MicrosoftMe;

    if (!meResponse.ok || !me.id) throw new Error("Unable to confirm Microsoft user");

    const accessTokenClaims = decodeJwtPayload(tokenJson.access_token);
    const tenantId =
      typeof accessTokenClaims.tid === "string" ? accessTokenClaims.tid : microsoftTenant;
    const microsoftEmail = me.mail ?? me.userPrincipalName ?? null;
    const microsoftName = me.displayName ?? microsoftEmail ?? "Microsoft 365";
    const expiresAt =
      typeof tokenJson.expires_in === "number"
        ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
        : null;

    const { data: existingConnection } = await supabaseAdmin
      .from("microsoft_connections")
      .select("id")
      .eq("company_id", stateRow.company_id)
      .maybeSingle();

    let connectionId = existingConnection?.id as string | undefined;

    if (!connectionId) {
      const { data: createdConnection, error: createConnectionError } = await supabaseAdmin
        .from("microsoft_connections")
        .insert({
          company_id: stateRow.company_id,
          tenant_id: tenantId,
          status: "error",
          connected_by: stateRow.user_id,
          last_error: "Microsoft connection is pending token storage",
          last_error_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (createConnectionError) throw createConnectionError;
      connectionId = createdConnection.id;
    }

    const { error: tokenStoreError } = await supabaseAdmin
      .from("microsoft_connection_tokens")
      .upsert(
        {
          connection_id: connectionId,
          company_id: stateRow.company_id,
          access_token_ciphertext: await encryptToken(
            tokenJson.access_token,
            stateRow.company_id,
            connectionId,
          ),
          refresh_token_ciphertext: await encryptToken(
            tokenJson.refresh_token,
            stateRow.company_id,
            connectionId,
          ),
          token_type: tokenJson.token_type ?? "Bearer",
          scope: tokenJson.scope ?? "User.Read offline_access",
          expires_at: expiresAt,
          encryption_key_id: "microsoft-token-key-v1",
        },
        { onConflict: "connection_id" },
      );

    if (tokenStoreError) throw tokenStoreError;

    const { error: connectionUpdateError } = await supabaseAdmin
      .from("microsoft_connections")
      .update({
        tenant_id: tenantId,
        status: "connected",
        connected_by: stateRow.user_id,
        connected_at: new Date().toISOString(),
        microsoft_user_id: me.id,
        microsoft_user_email: microsoftEmail,
        microsoft_user_name: me.displayName ?? null,
        last_error: null,
        last_error_at: null,
      })
      .eq("id", connectionId)
      .eq("company_id", stateRow.company_id);

    if (connectionUpdateError) throw connectionUpdateError;

    await logAuditEvent(supabaseAdmin, {
      companyId: stateRow.company_id,
      userId: stateRow.user_id,
      userEmail: actorEmail,
      userName: actorName,
      action: "microsoft_connected",
      resourceId: connectionId,
      resourceLabel: microsoftName,
      req,
      metadata: {
        tenantId,
        microsoftUserId: me.id,
        microsoftUserEmail: microsoftEmail,
      },
    });

    return appRedirect("/company/integrations?microsoft=connected");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown Microsoft connection error";

    if (stateRow) {
      const failedConnectionId = await recordConnectionFailure(supabaseAdmin, {
        companyId: stateRow.company_id,
        userId: stateRow.user_id,
        message,
      });

      await logAuditEvent(supabaseAdmin, {
        companyId: stateRow.company_id,
        userId: stateRow.user_id,
        userEmail: actorEmail,
        userName: actorName,
        action: "microsoft_connection_failed",
        resourceId: failedConnectionId ?? null,
        resourceLabel: "Microsoft 365",
        req,
        metadata: {
          reason: message.slice(0, 500),
        },
      });
    }

    return appRedirect("/company/integrations?microsoft=error");
  }
});
