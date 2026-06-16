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

function encodeGraphSitePath(value: string) {
  const normalizedPath = value.startsWith("/") ? value : `/${value}`;
  return normalizedPath
    .split("/")
    .map((segment) => (segment ? encodeURIComponent(segment) : ""))
    .join("/");
}

function mapSite(site: GraphSite) {
  return {
    id: site.id,
    name: site.displayName || site.name || site.webUrl || site.id,
    webUrl: site.webUrl ?? null,
  };
}

async function searchSites(accessToken: string, query: string) {
  const graphPath = query ? `/sites?search=${encodeURIComponent(query)}` : "/sites?search=*";
  const sites = await graphGet<GraphCollection<GraphSite>>(accessToken, graphPath);

  return {
    graphPath,
    sites: (sites.value ?? []).map(mapSite),
  };
}

async function resolveSiteUrl(accessToken: string, siteUrl: string) {
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(siteUrl);
  } catch {
    throw new Error("Enter a valid SharePoint site URL.");
  }

  const hostname = parsedUrl.hostname.trim();
  const pathname = parsedUrl.pathname.replace(/\/+$/, "");

  if (!hostname || !pathname || pathname === "/") {
    throw new Error("Enter the full SharePoint site URL, including the /sites/... path.");
  }

  const graphPath = `/sites/${encodeURIComponent(hostname)}:${encodeGraphSitePath(pathname)}`;
  const site = await graphGet<GraphSite>(accessToken, graphPath);

  return {
    graphPath,
    site: mapSite(site),
  };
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
      const siteUrl = String(body?.siteUrl ?? "").trim();
      const attempts: string[] = [];

      if (siteUrl) {
        const resolved = await resolveSiteUrl(accessToken, siteUrl);
        attempts.push(resolved.graphPath);

        return jsonResponse({
          sites: [resolved.site],
          message: "Site resolved successfully.",
          source: "site_url",
          attempts,
        });
      }

      const primary = await searchSites(accessToken, query);
      attempts.push(primary.graphPath);

      if (primary.sites.length > 0) {
        return jsonResponse({
          sites: primary.sites,
          message: "Sites found by name.",
          source: "name_search",
          attempts,
        });
      }

      const firstWord = query.split(/\s+/).find(Boolean) ?? "";

      if (firstWord && firstWord !== query) {
        const fallback = await searchSites(accessToken, firstWord);
        attempts.push(fallback.graphPath);

        if (fallback.sites.length > 0) {
          return jsonResponse({
            sites: fallback.sites,
            message: "Sites found using a broader search.",
            source: "broad_search",
            attempts,
          });
        }
      }

      return jsonResponse({
        sites: [],
        message: "No sites found by name. Try entering the full SharePoint site URL.",
        source: "not_found",
        attempts,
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
