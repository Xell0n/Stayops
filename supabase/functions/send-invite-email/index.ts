import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Resend } from "npm:resend";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const appUrl = Deno.env.get("VITE_APP_URL") || "https://stayops.co.uk";

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    if (!resendApiKey) {
      throw new Error("Missing RESEND_API_KEY");
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const resend = new Resend(resendApiKey);

    const body = await req.json();

    const email = String(body.email ?? "").trim().toLowerCase();
    const role = body.role;
    const departmentId = body.department_id ?? body.departmentId ?? null;
    const companyId = body.company_id ?? body.companyId;
    const companyName = body.company_name ?? body.companyName;
    const existingToken = body.inviteToken ?? body.token ?? null;

    if (!email || !role || !companyId || !companyName) {
      throw new Error(
        `Missing required invite fields. Received: email=${!!email}, role=${!!role}, companyId=${!!companyId}, companyName=${!!companyName}`,
      );
    }

    let inviteToken = existingToken;

    if (!inviteToken) {
      const newToken = crypto.randomUUID();

      const { data: invite, error: inviteError } = await supabaseAdmin
        .from("invitations")
        .insert({
          email,
          role,
          department_id: departmentId,
          company_id: companyId,
          token: newToken,
        })
        .select("token")
        .single();

      if (inviteError) {
        throw new Error(inviteError.message);
      }

      inviteToken = invite.token;
    }

    const acceptInviteUrl = `${appUrl}/invite/${inviteToken}`;
    const signupUrl = `${appUrl}/signup?invite=${inviteToken}`;

    const { error: emailError } = await resend.emails.send({
      from: "StayOps <noreply@stayops.co.uk>",
      to: email,
      subject: `You have been invited to ${companyName}`,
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
      throw new Error(emailError.message);
    }

    return Response.json(
      {
        success: true,
        inviteToken,
        acceptInviteUrl,
        signupUrl,
      },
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