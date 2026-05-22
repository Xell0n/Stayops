import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Resend } from "npm:resend";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers":
          "authorization, x-client-info, apikey, content-type",
      },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const appUrl = Deno.env.get("VITE_APP_URL") || "http://localhost:8080";

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    if (!Deno.env.get("RESEND_API_KEY")) {
      throw new Error("Missing RESEND_API_KEY");
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const { email, role, department_id, company_id, company_name } =
      await req.json();

    if (!email || !role || !company_id || !company_name) {
      throw new Error("Missing required invite fields");
    }

    const { data: invite, error: inviteError } = await supabaseAdmin
      .from("invitations")
      .insert({
        email: String(email).trim().toLowerCase(),
        role,
        department_id: department_id || null,
        company_id,
      })
      .select("token")
      .single();

    if (inviteError) {
      throw new Error(inviteError.message);
    }

    const inviteUrl = `${appUrl}/invite/${invite.token}`;

    const { error: emailError } = await resend.emails.send({
      from: "StayOps <invites@stayops.co.uk>",
      to: String(email).trim().toLowerCase(),
      subject: `You have been invited to ${company_name}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.5;">
          <h2>You have been invited to StayOps</h2>
          <p>You have been invited to join <strong>${company_name}</strong>.</p>
          <p>Click the link below to accept your invitation:</p>
          <p>
            <a href="${inviteUrl}" style="display:inline-block;padding:10px 16px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px;">
              Accept invitation
            </a>
          </p>
          <p>If the button does not work, copy and paste this link:</p>
          <p>${inviteUrl}</p>
        </div>
      `,
    });

    if (emailError) {
      throw new Error(emailError.message);
    }

    return Response.json(
      { success: true },
      {
        headers: {
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      {
        status: 500,
        headers: {
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  }
});