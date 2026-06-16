import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Invite = {
  id: string;
  email: string;
  company_id: string;
  role: string;
  department_id: string | null;
  accepted_at: string | null;
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function normaliseEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() ?? "";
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
      return jsonResponse({ error: "Missing Supabase environment variables" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const accessToken = authHeader.replace("Bearer ", "").trim();

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (userError || !user) {
      return jsonResponse({ error: "Invalid user session" }, 401);
    }

    const body = await req.json().catch(() => null);
    const inviteToken = typeof body?.inviteToken === "string" ? body.inviteToken.trim() : "";

    if (!inviteToken) {
      return jsonResponse({ error: "Missing invite token" }, 400);
    }

    const { data: invite, error: inviteError } = await supabaseAdmin
      .from("invitations")
      .select("id, email, company_id, role, department_id, accepted_at")
      .eq("token", inviteToken)
      .maybeSingle<Invite>();

    if (inviteError) {
      return jsonResponse({ error: inviteError.message }, 500);
    }

    if (!invite) {
      return jsonResponse({ error: "Invite not found" }, 404);
    }

    if (invite.accepted_at) {
      return jsonResponse({ error: "Invite has already been accepted" }, 409);
    }

    const invitedEmail = normaliseEmail(invite.email);
    const userEmail = normaliseEmail(user.email);

    if (!userEmail) {
      return jsonResponse({ error: "User account has no email address" }, 400);
    }

    if (invitedEmail !== userEmail) {
      return jsonResponse(
        {
          error:
            "This invite was sent to a different email address. Please log in with the invited email.",
        },
        403,
      );
    }

    const fullName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name.trim()
        : null;

    const { data: company, error: companyError } = await supabaseAdmin
      .from("companies")
      .select("id, name")
      .eq("id", invite.company_id)
      .maybeSingle();

    if (companyError) {
      return jsonResponse({ error: companyError.message }, 500);
    }

    if (!company) {
      return jsonResponse({ error: "Invite company not found" }, 404);
    }

    if (invite.department_id) {
      const { data: department, error: departmentError } = await supabaseAdmin
        .from("departments")
        .select("id")
        .eq("id", invite.department_id)
        .eq("company_id", invite.company_id)
        .maybeSingle();

      if (departmentError) {
        return jsonResponse({ error: departmentError.message }, 500);
      }

      if (!department) {
        return jsonResponse({ error: "Invite department does not belong to this company" }, 400);
      }
    }

    const { data: existingProfile, error: existingProfileError } = await supabaseAdmin
      .from("profiles")
      .select("id, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (existingProfileError) {
      return jsonResponse({ error: existingProfileError.message }, 500);
    }

    if (existingProfile?.company_id && existingProfile.company_id !== invite.company_id) {
      return jsonResponse(
        {
          error: "This account already belongs to another company. Please contact support.",
        },
        409,
      );
    }

    const { error: profileError } = await supabaseAdmin.from("profiles").upsert(
      {
        id: user.id,
        email: userEmail,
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
      return jsonResponse({ error: profileError.message }, 500);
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
      return jsonResponse({ error: roleError.message }, 500);
    }

    const { error: inviteUpdateError } = await supabaseAdmin
      .from("invitations")
      .update({
        accepted_at: new Date().toISOString(),
      })
      .eq("id", invite.id)
      .is("accepted_at", null);

    if (inviteUpdateError) {
      return jsonResponse({ error: inviteUpdateError.message }, 500);
    }

    await supabaseAdmin.from("company_audit_logs").insert({
      company_id: invite.company_id,
      actor_user_id: user.id,
      actor_name: fullName,
      actor_email: userEmail,
      user_id: user.id,
      user_name: fullName,
      user_email: userEmail,
      action: "invite_accepted",
      target_type: "invitation",
      target_id: invite.id,
      target_name: userEmail,
      resource_type: "invitation",
      resource_id: invite.id,
      resource_label: userEmail,
      route: "/invite/:token",
      ip_address: req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip"),
      user_agent: req.headers.get("user-agent"),
      details: {
        role: invite.role,
        departmentId: invite.department_id,
        invitedEmail,
      },
      metadata: {
        role: invite.role,
        departmentId: invite.department_id,
        invitedEmail,
      },
    });

    return jsonResponse({
      success: true,
      companyId: invite.company_id,
      companyName: company.name,
      role: invite.role,
      departmentId: invite.department_id,
    });
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
