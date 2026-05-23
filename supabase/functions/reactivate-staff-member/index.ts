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
    if (!authHeader) throw new Error("Missing authorization header");

    const accessToken = authHeader.replace("Bearer ", "");
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (userError || !user) throw new Error("Invalid user session");

    const { targetUserId, companyId, role, departmentId } = await req.json();

    if (!targetUserId || !companyId || !role) {
      throw new Error("Missing required fields");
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
      .eq("role", "company_admin")
      .maybeSingle();

    if (!adminRole && !platformRole) {
      throw new Error("You do not have permission to reactivate staff.");
    }

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        employment_status: "active",
        company_id: companyId,
        department_id: departmentId || null,
      })
      .eq("id", targetUserId);

    if (profileError) throw profileError;

    const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
      {
        user_id: targetUserId,
        company_id: companyId,
        role,
      },
      {
        onConflict: "user_id,company_id",
      },
    );

    if (roleError) throw roleError;

    return Response.json({ success: true }, { headers: corsHeaders });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500, headers: corsHeaders },
    );
  }
});