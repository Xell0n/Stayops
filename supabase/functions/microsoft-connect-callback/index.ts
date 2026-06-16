import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

type StatePayload = {
  companyId: string;
  userId: string;
  nonce: string;
  exp: number;
};

type MicrosoftTokenResponse = {
  token_type?: string;
  scope?: string;
  expires_in?: number;
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

type MicrosoftMe = {
  id?: string;
  displayName?: string;
  mail?: string | null;
  userPrincipalName?: string | null;
};

function base64UrlEncode(value: Uint8Array | string) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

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

async function signPayload(encodedPayload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encodedPayload),
  );
  return base64UrlEncode(new Uint8Array(signature));
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;

  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return result === 0;
}

async function verifyState(state: string, secret: string) {
  const [encodedPayload, signature] = state.split(".");

  if (!encodedPayload || !signature) {
    throw new Error("Invalid Microsoft connection state");
  }

  const expectedSignature = await signPayload(encodedPayload, secret);

  if (!timingSafeEqual(signature, expectedSignature)) {
    throw new Error("Invalid Microsoft connection state");
  }

  const payload = base64UrlDecodeJson<StatePayload>(encodedPayload);

  if (!payload.companyId || !payload.userId || !payload.exp) {
    throw new Error("Invalid Microsoft connection state");
  }

  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("Microsoft connection state expired");
  }

  return payload;
}

async function encryptToken(token: string, secret: string) {
  const secretHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey(
    "raw",
    secretHash,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(token),
  );

  return JSON.stringify({
    v: 1,
    alg: "AES-256-GCM",
    iv: base64UrlEncode(iv),
    ciphertext: base64UrlEncode(new Uint8Array(ciphertext)),
  });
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

async function logAuditEvent(
  supabaseAdmin: ReturnType<typeof createClient>,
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

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const clientId = Deno.env.get("MICROSOFT_CLIENT_ID");
  const clientSecret = Deno.env.get("MICROSOFT_CLIENT_SECRET");
  const microsoftTenant = Deno.env.get("MICROSOFT_TENANT_ID") || "organizations";
  const tokenEncryptionKey = Deno.env.get("MICROSOFT_TOKEN_ENCRYPTION_KEY");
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

  let statePayload: StatePayload | null = null;
  let actorEmail: string | null = null;
  let actorName: string | null = null;

  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const microsoftError = url.searchParams.get("error");
    const microsoftErrorDescription = url.searchParams.get("error_description");

    if (!state) {
      throw new Error("Missing Microsoft connection state");
    }

    statePayload = await verifyState(state, clientSecret);

    const { data: actor } = await supabaseAdmin.auth.admin.getUserById(statePayload.userId);
    actorEmail = actor.user?.email ?? null;
    actorName =
      typeof actor.user?.user_metadata?.full_name === "string"
        ? actor.user.user_metadata.full_name
        : null;

    const [{ data: platformRole }, { data: companyAdminRole }] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", statePayload.userId)
        .eq("role", "platform_admin")
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", statePayload.userId)
        .eq("company_id", statePayload.companyId)
        .eq("role", "company_admin")
        .maybeSingle(),
    ]);

    if (!platformRole && !companyAdminRole) {
      throw new Error("User no longer has permission to connect Microsoft 365");
    }

    if (microsoftError) {
      throw new Error(microsoftErrorDescription || microsoftError);
    }

    if (!code) {
      throw new Error("Missing Microsoft authorization code");
    }

    if (!tokenEncryptionKey) {
      throw new Error("Missing MICROSOFT_TOKEN_ENCRYPTION_KEY");
    }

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

    if (!meResponse.ok || !me.id) {
      throw new Error("Unable to confirm Microsoft user");
    }

    const accessTokenClaims = decodeJwtPayload(tokenJson.access_token);
    const tenantId =
      typeof accessTokenClaims.tid === "string" ? accessTokenClaims.tid : microsoftTenant;
    const microsoftEmail = me.mail ?? me.userPrincipalName ?? null;
    const microsoftName = me.displayName ?? microsoftEmail ?? "Microsoft 365";

    const { data: connection, error: connectionError } = await supabaseAdmin
      .from("microsoft_connections")
      .upsert(
        {
          company_id: statePayload.companyId,
          tenant_id: tenantId,
          status: "connected",
          connected_by: statePayload.userId,
          connected_at: new Date().toISOString(),
          microsoft_user_id: me.id,
          microsoft_user_email: microsoftEmail,
          microsoft_user_name: me.displayName ?? null,
          last_error: null,
          last_error_at: null,
        },
        { onConflict: "company_id" },
      )
      .select("id")
      .single();

    if (connectionError) {
      throw connectionError;
    }

    const expiresAt =
      typeof tokenJson.expires_in === "number"
        ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
        : null;

    const { error: tokenStoreError } = await supabaseAdmin
      .from("microsoft_connection_tokens")
      .upsert(
        {
          connection_id: connection.id,
          company_id: statePayload.companyId,
          access_token_ciphertext: await encryptToken(tokenJson.access_token, tokenEncryptionKey),
          refresh_token_ciphertext: await encryptToken(tokenJson.refresh_token, tokenEncryptionKey),
          token_type: tokenJson.token_type ?? "Bearer",
          scope: tokenJson.scope ?? "User.Read offline_access",
          expires_at: expiresAt,
          encryption_key_id: "microsoft-token-key-v1",
        },
        { onConflict: "connection_id" },
      );

    if (tokenStoreError) {
      throw tokenStoreError;
    }

    await logAuditEvent(supabaseAdmin, {
      companyId: statePayload.companyId,
      userId: statePayload.userId,
      userEmail: actorEmail,
      userName: actorName,
      action: "microsoft_connected",
      resourceId: connection.id,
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

    if (statePayload) {
      const { data: failedConnection } = await supabaseAdmin
        .from("microsoft_connections")
        .upsert(
          {
            company_id: statePayload.companyId,
            status: "error",
            connected_by: statePayload.userId,
            last_error: message.slice(0, 500),
            last_error_at: new Date().toISOString(),
          },
          { onConflict: "company_id" },
        )
        .select("id")
        .maybeSingle();

      await logAuditEvent(supabaseAdmin, {
        companyId: statePayload.companyId,
        userId: statePayload.userId,
        userEmail: actorEmail,
        userName: actorName,
        action: "microsoft_connection_failed",
        resourceId: failedConnection?.id ?? null,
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
