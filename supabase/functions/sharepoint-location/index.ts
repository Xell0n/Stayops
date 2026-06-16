import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  corsHeaders,
  jsonResponse,
  logMicrosoftAuditEvent,
  requireMicrosoftAdmin,
} from "../_shared/microsoft-admin.ts";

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

    const { user } = authResult;

    if (action === "save") {
      const siteId = String(body?.siteId ?? "").trim();
      const driveId = String(body?.driveId ?? "").trim();
      const folderItemId = String(body?.folderItemId ?? "").trim();
      const folderPath = String(body?.folderPath ?? "").trim();
      const displayName = String(body?.displayName ?? "").trim();
      const webUrl = body?.webUrl ? String(body.webUrl).trim() : null;

      if (!siteId || !driveId || !folderItemId || !displayName) {
        return jsonResponse({ error: "Missing SharePoint location details" }, 400);
      }

      const { data: connection, error: connectionError } = await supabaseAdmin
        .from("microsoft_connections")
        .select("id, status")
        .eq("company_id", companyId)
        .maybeSingle();

      if (connectionError) throw connectionError;
      if (!connection || connection.status !== "connected") {
        return jsonResponse({ error: "Microsoft 365 is not connected" }, 400);
      }

      const { data: location, error: locationError } = await supabaseAdmin
        .from("sharepoint_locations")
        .insert({
          company_id: companyId,
          connection_id: connection.id,
          site_id: siteId,
          drive_id: driveId,
          folder_item_id: folderItemId,
          folder_path: folderPath || displayName,
          display_name: displayName,
          web_url: webUrl,
          active: true,
          created_by: user.id,
        })
        .select(
          "id, site_id, drive_id, folder_item_id, folder_path, display_name, web_url, active",
        )
        .single();

      if (locationError) throw locationError;

      await logMicrosoftAuditEvent(supabaseAdmin, {
        companyId,
        user,
        action: "sharepoint_location_added",
        resourceId: location.id,
        resourceLabel: displayName,
        req,
        metadata: {
          siteId,
          driveId,
          folderItemId,
          folderPath: folderPath || displayName,
        },
      });

      return jsonResponse({ location });
    }

    if (action === "disable") {
      const locationId = String(body?.locationId ?? "").trim();

      if (!locationId) {
        return jsonResponse({ error: "Missing SharePoint location" }, 400);
      }

      const { data: location, error: locationError } = await supabaseAdmin
        .from("sharepoint_locations")
        .update({ active: false })
        .eq("id", locationId)
        .eq("company_id", companyId)
        .select("id, display_name, folder_path")
        .maybeSingle();

      if (locationError) throw locationError;
      if (!location) {
        return jsonResponse({ error: "SharePoint location not found" }, 404);
      }

      await logMicrosoftAuditEvent(supabaseAdmin, {
        companyId,
        user,
        action: "sharepoint_location_disabled",
        resourceId: location.id,
        resourceLabel: location.display_name ?? location.folder_path ?? "SharePoint location",
        req,
        metadata: {
          folderPath: location.folder_path,
        },
      });

      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: "Invalid SharePoint location action" }, 400);
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
