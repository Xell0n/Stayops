import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!resendApiKey) {
      return jsonResponse({ error: "Missing RESEND_API_KEY" }, 500);
    }

    const body = await req.json().catch(() => null);

    const message = String(body?.message ?? "").trim();
    const pageUrl = String(body?.pageUrl ?? "").trim();
    const companyId = body?.companyId ? String(body.companyId) : null;
    const companyName = body?.companyName ? String(body.companyName) : null;
    const userName = body?.userName ? String(body.userName) : null;
    const userEmail = body?.userEmail ? String(body.userEmail) : null;

    if (message.length < 5) {
      return jsonResponse({ error: "Feedback message is too short" }, 400);
    }

    if (supabaseUrl && serviceRoleKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });

      await supabaseAdmin.from("feedback").insert({
        message,
        page_url: pageUrl || null,
        company_id: companyId,
        company_name: companyName,
        user_name: userName,
        user_email: userEmail,
      });
    }

    const submittedAt = new Date().toLocaleString("en-GB", {
      timeZone: "Europe/London",
      dateStyle: "medium",
      timeStyle: "short",
    });

    const subject = companyName
      ? `New StayOps feedback from ${companyName}`
      : "New StayOps feedback";

    const html = `
      <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
        <h2>New StayOps Feedback</h2>

        <p><strong>Submitted:</strong> ${escapeHtml(submittedAt)}</p>
        <p><strong>Company:</strong> ${escapeHtml(companyName ?? "Unknown")}</p>
        <p><strong>User:</strong> ${escapeHtml(userName ?? "Unknown")}</p>
        <p><strong>Email:</strong> ${escapeHtml(userEmail ?? "Unknown")}</p>
        <p><strong>Page:</strong> ${escapeHtml(pageUrl || "Unknown")}</p>

        <hr style="margin: 20px 0;" />

        <h3>Message</h3>
        <div style="white-space: pre-wrap; background: #f3f4f6; padding: 16px; border-radius: 8px;">
          ${escapeHtml(message)}
        </div>
      </div>
    `;

    const text = `
New StayOps Feedback

Submitted: ${submittedAt}
Company: ${companyName ?? "Unknown"}
User: ${userName ?? "Unknown"}
Email: ${userEmail ?? "Unknown"}
Page: ${pageUrl || "Unknown"}

Message:
${message}
`;

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "StayOps Feedback <support@stayops.co.uk>",
        to: ["support@stayops.co.uk"],
        subject,
        html,
        text,
      }),
    });

    const emailResult = await emailResponse.json().catch(() => null);

    if (!emailResponse.ok) {
      return jsonResponse(
        {
          error:
            emailResult?.message ||
            emailResult?.error ||
            "Failed to send feedback email",
        },
        500,
      );
    }

    return jsonResponse({
      success: true,
      emailId: emailResult?.id ?? null,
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