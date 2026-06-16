import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Resend } from "npm:resend";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedRoles = new Set(["company_admin", "manager", "staff"]);

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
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
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const appUrl = Deno.env.get("VITE_APP_URL") || "https://stayops.co.uk";

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Missing Supabase environment variables" }, 500);
    }

    if (!resendApiKey) {
      return jsonResponse({ error: "Missing RESEND_API_KEY" }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const accessToken = authHeader.slice("Bearer ".length).trim();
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
    const email = String(body?.email ?? "")
      .trim()
      .toLowerCase();
    const role = String(body?.role ?? "");
    const companyId = String(body?.company_id ?? body?.companyId ?? "").trim();
    const departmentIdValue = body?.department_id ?? body?.departmentId ?? null;
    const departmentId = departmentIdValue ? String(departmentIdValue).trim() : null;

    if (!email || !companyId || !allowedRoles.has(role)) {
      return jsonResponse({ error: "Invalid invitation details" }, 400);
    }

    const [
      { data: platformRole, error: platformRoleError },
      { data: companyAdminRole, error: companyAdminRoleError },
      { data: callerProfile, error: callerProfileError },
    ] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("role", "platform_admin")
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("company_id", companyId)
        .eq("role", "company_admin")
        .maybeSingle(),
      supabaseAdmin.from("profiles").select("employment_status").eq("id", user.id).maybeSingle(),
    ]);

    if (platformRoleError || companyAdminRoleError || callerProfileError) {
      return jsonResponse({ error: "Unable to verify permissions" }, 500);
    }

    if (callerProfile?.employment_status !== "active") {
      return jsonResponse({ error: "Your account is not active." }, 403);
    }

    if (!platformRole && !companyAdminRole) {
      return jsonResponse({ error: "You do not have permission to invite users." }, 403);
    }

    const { data: company, error: companyError } = await supabaseAdmin
      .from("companies")
      .select("id, name")
      .eq("id", companyId)
      .maybeSingle();

    if (companyError) {
      return jsonResponse({ error: companyError.message }, 500);
    }

    if (!company) {
      return jsonResponse({ error: "Company not found" }, 404);
    }

    if (departmentId) {
      const { data: department, error: departmentError } = await supabaseAdmin
        .from("departments")
        .select("id")
        .eq("id", departmentId)
        .eq("company_id", companyId)
        .maybeSingle();

      if (departmentError) {
        return jsonResponse({ error: departmentError.message }, 500);
      }

      if (!department) {
        return jsonResponse({ error: "Department does not belong to this company" }, 400);
      }
    }

    const inviteToken = crypto.randomUUID();
    const { data: invite, error: inviteError } = await supabaseAdmin
      .from("invitations")
      .insert({
        email,
        role,
        department_id: departmentId,
        company_id: companyId,
        token: inviteToken,
      })
      .select("id, token")
      .single();

    if (inviteError) {
      return jsonResponse({ error: inviteError.message }, 400);
    }

    const acceptInviteUrl = `${appUrl}/invite/${invite.token}`;
    const signupUrl = `${appUrl}/signup?invite=${invite.token}`;
    const companyName = escapeHtml(company.name);
    const resend = new Resend(resendApiKey);

    const { error: emailError } = await resend.emails.send({
      from: "StayOps <noreply@stayops.co.uk>",
      to: email,
      subject: `You have been invited to ${company.name}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
          <h2>You have been invited to StayOps</h2>

          <p>You have been invited to join <strong>${companyName}</strong>.</p>

          <p>If you already have a StayOps account, accept your invite here:</p>

          <p>
            <a href="${acceptInviteUrl}" style="display:inline-block;padding:10px 16px;background:#0f1f44;color:#ffffff;text-decoration:none;border-radius:6px;">
              Accept invite
            </a>
          </p>

          <p>If you do not have a StayOps account yet, create one here:</p>

          <p>
            <a href="${signupUrl}" style="display:inline-block;padding:10px 16px;background:#0f1f44;color:#ffffff;text-decoration:none;border-radius:6px;">
              Create account
            </a>
          </p>

          <p>If the buttons do not work, copy and paste these links into your browser:</p>

          <p><strong>Existing account:</strong></p>
          <p style="word-break: break-all;">${acceptInviteUrl}</p>

          <p><strong>New account:</strong></p>
          <p style="word-break: break-all;">${signupUrl}</p>

          <p style="margin-top: 24px; color: #6b7280; font-size: 13px;">
            StayOps Hospitality Operations Platform
          </p>
        </div>
      `,
    });

    if (emailError) {
      return jsonResponse({ error: emailError.message }, 502);
    }

    const actorName =
      typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;

    await supabaseAdmin.from("company_audit_logs").insert({
      company_id: companyId,
      actor_user_id: user.id,
      actor_name: actorName,
      actor_email: user.email ?? null,
      user_id: user.id,
      user_name: actorName,
      user_email: user.email ?? null,
      action: "invite_sent",
      target_type: "invitation",
      target_id: invite.id,
      target_name: email,
      resource_type: "invitation",
      resource_id: invite.id,
      resource_label: email,
      route: "/team",
      ip_address: req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip"),
      user_agent: req.headers.get("user-agent"),
      details: {
        role,
        departmentId,
      },
      metadata: {
        role,
        departmentId,
      },
    });

    return jsonResponse({
      success: true,
      inviteId: invite.id,
      inviteToken: invite.token,
      acceptInviteUrl,
      signupUrl,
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
