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

    const { formId, companyId } = await req.json();

    if (!formId || !companyId) {
      throw new Error("Missing form or company");
    }

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("company_id", companyId)
      .in("role", ["company_admin", "platform_admin"])
      .maybeSingle();

    const { data: platformRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "platform_admin")
      .maybeSingle();

    if (!adminRole && !platformRole) {
      throw new Error("You do not have permission to delete forms.");
    }

    const { data: form, error: formError } = await supabaseAdmin
      .from("forms")
      .select("id, company_id, title")
      .eq("id", formId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (formError) throw formError;
    if (!form) throw new Error("Form not found");

    const { count: submissionCount, error: submissionCountError } =
      await supabaseAdmin
        .from("submissions")
        .select("*", { count: "exact", head: true })
        .eq("form_id", formId);

    if (submissionCountError) throw submissionCountError;

    if ((submissionCount ?? 0) > 0) {
      throw new Error(
        "This form has submissions. Archive it instead of deleting it.",
      );
    }

    await supabaseAdmin.from("form_fields").delete().eq("form_id", formId);

    const { data: deleted, error: deleteError } = await supabaseAdmin
      .from("forms")
      .delete()
      .eq("id", formId)
      .eq("company_id", companyId)
      .select("id");

    if (deleteError) throw deleteError;

    if (!deleted || deleted.length === 0) {
      throw new Error("Form was not deleted.");
    }

    return Response.json({ success: true }, { headers: corsHeaders });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500, headers: corsHeaders },
    );
  }
});