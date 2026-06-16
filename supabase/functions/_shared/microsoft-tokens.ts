type MicrosoftTokenResponse = {
  token_type?: string;
  scope?: string;
  expires_in?: number;
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

type MicrosoftConnection = {
  id: string;
  company_id: string;
  tenant_id: string | null;
  status: string;
};

type MicrosoftTokenRow = {
  connection_id: string;
  company_id: string;
  access_token_ciphertext: string | null;
  refresh_token_ciphertext: string;
  expires_at: string | null;
  scope: string | null;
};

export function base64UrlEncode(value: Uint8Array | string) {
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

async function getTokenEncryptionKey() {
  const secret = Deno.env.get("MICROSOFT_TOKEN_ENCRYPTION_KEY");
  if (!secret) throw new Error("Missing MICROSOFT_TOKEN_ENCRYPTION_KEY");

  const secretHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", secretHash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function tokenAdditionalData(companyId: string, connectionId: string) {
  return new TextEncoder().encode(
    JSON.stringify({
      companyId,
      connectionId,
      purpose: "microsoft-graph-token",
    }),
  );
}

export async function encryptToken(token: string, companyId: string, connectionId: string) {
  const key = await getTokenEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: tokenAdditionalData(companyId, connectionId),
    },
    key,
    new TextEncoder().encode(token),
  );

  return JSON.stringify({
    v: 1,
    alg: "AES-256-GCM",
    aad: "company-connection",
    iv: base64UrlEncode(iv),
    ciphertext: base64UrlEncode(new Uint8Array(ciphertext)),
  });
}

export async function decryptToken(
  encryptedToken: string,
  companyId: string,
  connectionId: string,
) {
  const parsed = JSON.parse(encryptedToken) as {
    iv?: string;
    ciphertext?: string;
  };

  if (!parsed.iv || !parsed.ciphertext) {
    throw new Error("Invalid encrypted Microsoft token");
  }

  const key = await getTokenEncryptionKey();
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: base64UrlDecode(parsed.iv),
      additionalData: tokenAdditionalData(companyId, connectionId),
    },
    key,
    base64UrlDecode(parsed.ciphertext),
  );

  return new TextDecoder().decode(plaintext);
}

export async function hashOpaqueState(state: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
  return base64UrlEncode(new Uint8Array(digest));
}

function isTokenUsable(expiresAt: string | null) {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() > Date.now() + 5 * 60 * 1000;
}

async function markConnectionError(
  supabaseAdmin: any,
  companyId: string,
  message: string,
) {
  await supabaseAdmin
    .from("microsoft_connections")
    .update({
      status: "error",
      last_error: message.slice(0, 500),
      last_error_at: new Date().toISOString(),
    })
    .eq("company_id", companyId);
}

export async function getMicrosoftAccessToken(supabaseAdmin: any, companyId: string) {
  const clientId = Deno.env.get("MICROSOFT_CLIENT_ID");
  const clientSecret = Deno.env.get("MICROSOFT_CLIENT_SECRET");

  if (!clientId || !clientSecret) {
    throw new Error("Missing Microsoft OAuth configuration");
  }

  const { data: connection, error: connectionError } = await supabaseAdmin
    .from("microsoft_connections")
    .select("id, company_id, tenant_id, status")
    .eq("company_id", companyId)
    .maybeSingle();

  if (connectionError) throw connectionError;

  const typedConnection = connection as MicrosoftConnection | null;

  if (!typedConnection || typedConnection.status !== "connected") {
    throw new Error("Microsoft 365 is not connected");
  }

  const { data: tokenRow, error: tokenError } = await supabaseAdmin
    .from("microsoft_connection_tokens")
    .select(
      "connection_id, company_id, access_token_ciphertext, refresh_token_ciphertext, expires_at, scope",
    )
    .eq("connection_id", typedConnection.id)
    .eq("company_id", companyId)
    .maybeSingle();

  if (tokenError) throw tokenError;

  const typedTokenRow = tokenRow as MicrosoftTokenRow | null;

  if (!typedTokenRow) {
    await markConnectionError(supabaseAdmin, companyId, "Microsoft token row is missing");
    throw new Error("Microsoft token row is missing");
  }

  if (typedTokenRow.access_token_ciphertext && isTokenUsable(typedTokenRow.expires_at)) {
    return decryptToken(typedTokenRow.access_token_ciphertext, companyId, typedConnection.id);
  }

  try {
    const refreshToken = await decryptToken(
      typedTokenRow.refresh_token_ciphertext,
      companyId,
      typedConnection.id,
    );
    const tenant = typedConnection.tenant_id || Deno.env.get("MICROSOFT_TENANT_ID") || "organizations";
    const tokenResponse = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
          scope: typedTokenRow.scope ?? "User.Read offline_access",
        }),
      },
    );

    const tokenJson = (await tokenResponse.json()) as MicrosoftTokenResponse;

    if (!tokenResponse.ok || tokenJson.error || !tokenJson.access_token) {
      throw new Error(
        tokenJson.error_description || tokenJson.error || "Microsoft token refresh failed",
      );
    }

    const nextRefreshToken = tokenJson.refresh_token ?? refreshToken;
    const expiresAt =
      typeof tokenJson.expires_in === "number"
        ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
        : null;

    const { error: updateError } = await supabaseAdmin
      .from("microsoft_connection_tokens")
      .update({
        access_token_ciphertext: await encryptToken(
          tokenJson.access_token,
          companyId,
          typedConnection.id,
        ),
        refresh_token_ciphertext: await encryptToken(
          nextRefreshToken,
          companyId,
          typedConnection.id,
        ),
        token_type: tokenJson.token_type ?? "Bearer",
        scope: tokenJson.scope ?? "User.Read offline_access",
        expires_at: expiresAt,
      })
      .eq("connection_id", typedConnection.id)
      .eq("company_id", companyId);

    if (updateError) throw updateError;

    await supabaseAdmin
      .from("microsoft_connections")
      .update({
        status: "connected",
        last_error: null,
        last_error_at: null,
      })
      .eq("id", typedConnection.id)
      .eq("company_id", companyId);

    return tokenJson.access_token;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Microsoft token refresh failed";
    await markConnectionError(supabaseAdmin, companyId, message);
    throw new Error("Microsoft token refresh failed");
  }
}
