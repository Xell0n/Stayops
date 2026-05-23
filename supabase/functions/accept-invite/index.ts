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

    const { inviteToken } = await req.json();

    if (!inviteToken) {
      throw new Error("Missing invite token");
    }

    const { data: invite, error: inviteError } = await supabaseAdmin
      .from("invitations")
      .select("id, email, company_id, role, department_id, accepted_at")
      .eq("token", inviteToken)
      .maybeSingle();

    if (inviteError) {
      throw new Error(inviteError.message);
    }

    if (!invite) {
      throw new Error("Invite not found");
    }

    if (invite.accepted_at) {
      throw new Error("Invite has already been accepted");
    }

    if (
      invite.email &&
      user.email &&
      invite.email.toLowerCase() !== user.email.toLowerCase()
    ) {
      throw new Error("This invite was sent to a different email address");
    }

    const fullName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null;

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: user.email,
          full_name: fullName,
          company_id: invite.company_id,
          department_id: invite.department_id,
          employment_status: "active",
        },
        {
          onConflict: "id",
        },
      );

    if (profileError) {
      throw new Error(profileError.message);
    }

    const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
      {
        user_id: user.id,
        company_id: invite.company_id,
        role: invite.role,
      },
      {
        onConflict: "user_id,company_id",
      },
    );

    if (roleError) {
      throw new Error(roleError.message);
    }

    const { error: inviteUpdateError } = await supabaseAdmin
      .from("invitations")
      .update({
        accepted_at: new Date().toISOString(),
      })
      .eq("id", invite.id);

    if (inviteUpdateError) {
      throw new Error(inviteUpdateError.message);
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