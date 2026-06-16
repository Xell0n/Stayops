import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getMicrosoftAccessToken } from "../_shared/microsoft-tokens.ts";
import { corsHeaders, jsonResponse, requireMicrosoftAdmin } from "../_shared/microsoft-admin.ts";

type GraphCollection<T> = {
  value?: T[];
  error?: {
    message?: string;
  };
};

type GraphSite = {
  id: string;
  name?: string;
  displayName?: string;
  webUrl?: string;
};

type GraphDrive = {
  id: string;
  name?: string;
  webUrl?: string;
  driveType?: string;
};

type GraphDriveItem = {
  id: string;
  name?: string;
  webUrl?: string;
  folder?: unknown;
  parentReference?: {
    path?: string;
  };
};

async function graphGet<T>(accessToken: string, path: string) {
  const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  const data = (await response.json()) as T & {
    error?: {
      message?: string;
    };
  };

  if (!response.ok) {
    throw new Error(data.error?.message || "Microsoft Graph request failed");
  }

  return data;
}

function encodeGraphPath(value: string) {
  return encodeURIComponent(value).replaceAll("%2F", "/");
}

function folderPathFromItem(item: GraphDriveItem) {
  const parentPath = item.parentReference?.path ?? "";
  const pathMarker = ":/";
  const pathIndex = parentPath.indexOf(pathMarker);
  const relativeParent = pathIndex >= 0 ? parentPath.slice(pathIndex + pathMarker.length) : "";
  return [relativeParent, item.name].filter(Boolean).join("/");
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

    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "");
    const companyId = String(body?.company_id ?? body?.companyId ?? "").trim();

    if (!companyId) {
      return jsonResponse({ error: "Missing company" }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const authResult = await requireMicrosoftAdmin(req, supabaseAdmin, companyId);
    if (authResult.error) return authResult.error;

    const accessToken = await getMicrosoftAccessToken(supabaseAdmin, companyId);

    if (action === "sites") {
      const query = String(body?.query ?? "").trim();
      const graphPath = query
        ? `/sites?search=${encodeURIComponent(query)}`
        : "/sites?search=*";
      const sites = await graphGet<GraphCollection<GraphSite>>(accessToken, graphPath);

      return jsonResponse({
        sites: (sites.value ?? []).map((site) => ({
          id: site.id,
          name: site.displayName || site.name || site.webUrl || site.id,
          webUrl: site.webUrl ?? null,
        })),
      });
    }

    if (action === "drives") {
      const siteId = String(body?.siteId ?? "").trim();
      if (!siteId) return jsonResponse({ error: "Missing SharePoint site" }, 400);

      const drives = await graphGet<GraphCollection<GraphDrive>>(
        accessToken,
        `/sites/${encodeGraphPath(siteId)}/drives`,
      );

      return jsonResponse({
        drives: (drives.value ?? []).map((drive) => ({
          id: drive.id,
          name: drive.name || drive.webUrl || drive.id,
          webUrl: drive.webUrl ?? null,
          driveType: drive.driveType ?? null,
        })),
      });
    }

    if (action === "folders") {
      const driveId = String(body?.driveId ?? "").trim();
      const folderIdValue = body?.folderId ? String(body.folderId).trim() : null;

      if (!driveId) return jsonResponse({ error: "Missing document library" }, 400);

      const graphPath = folderIdValue
        ? `/drives/${encodeGraphPath(driveId)}/items/${encodeGraphPath(folderIdValue)}/children`
        : `/drives/${encodeGraphPath(driveId)}/root/children`;
      const folders = await graphGet<GraphCollection<GraphDriveItem>>(accessToken, graphPath);

      return jsonResponse({
        folders: (folders.value ?? [])
          .filter((item) => item.folder)
          .map((item) => ({
            id: item.id,
            name: item.name || item.id,
            webUrl: item.webUrl ?? null,
            folderPath: folderPathFromItem(item),
          })),
      });
    }

    return jsonResponse({ error: "Invalid SharePoint browser action" }, 400);
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
