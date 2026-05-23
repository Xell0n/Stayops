import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      throw new Error("Missing authorization header");
    }

    const accessToken = authHeader.replace("Bearer ", "");
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (userError || !user) {
      throw new Error("Invalid user session");
    }

    const { targetUserId, companyId } = await req.json();

    if (!targetUserId || !companyId) {
      throw new Error("Missing target user or company");
    }

    if (targetUserId === user.id) {
      throw new Error("You cannot deactivate your own account.");
    }

    const { data: platformRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "platform_admin")
      .maybeSingle();

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("company_id", companyId)
      .in("role", ["company_admin"])
      .maybeSingle();

    if (!adminRole && !platformRole) {
      throw new Error("You do not have permission to deactivate staff.");
    }

    const { data: targetRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetUserId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (targetRole?.role === "company_admin") {
      const { count, error: countError } = await supabaseAdmin
        .from("user_roles")
        .select("*", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("role", "company_admin");

      if (countError) throw countError;

      if ((count ?? 0) <= 1) {
        throw new Error("You cannot deactivate the last admin.");
      }
    }

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        employment_status: "inactive",
        department_id: null,
      })
      .eq("id", targetUserId)
      .eq("company_id", companyId);

    if (profileError) {
      throw profileError;
    }

    return Response.json(
      { success: true },
      {
        headers: corsHeaders,
      },
    );
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      {
        status: 500,
        headers: corsHeaders,
      },
    );
  }
});