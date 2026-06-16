import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getMicrosoftAccessToken } from "../_shared/microsoft-tokens.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type StorageMode = "stayops_db" | "sharepoint_only" | "both";

type FormRow = {
  id: string;
  company_id: string;
  title: string;
  description: string | null;
  status: string;
  include_room?: boolean | null;
};

type FormField = {
  id: string;
  label: string;
  field_type: string;
  required: boolean | null;
  sort_order: number | null;
};

type StorageSettings = {
  storage_mode: StorageMode;
  sharepoint_location_id: string | null;
};

type SharePointLocation = {
  id: string;
  company_id: string;
  site_id: string | null;
  drive_id: string | null;
  folder_item_id: string | null;
  display_name: string;
  active: boolean;
};

type GraphUploadResponse = {
  id?: string;
  name?: string;
  webUrl?: string;
  error?: {
    code?: string;
    message?: string;
  };
};

type SafeUploadError = Error & {
  safeMessage: string;
  graphStatus?: number;
  graphErrorCode?: string | null;
  graphErrorMessage?: string | null;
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

function getEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function cleanString(value: unknown, maxLength = 5000) {
  if (value === null || value === undefined) return "";
  return String(value).slice(0, maxLength);
}

function sanitizeFileName(value: string) {
  const cleaned = value
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return (cleaned || "form-submission").slice(0, 120);
}

function escapePdfText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapText(value: string, maxChars = 82) {
  const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }

    if (`${current} ${word}`.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function formatAnswer(value: string, fieldType: string) {
  if (fieldType === "checkbox") return value === "true" ? "Completed" : "Not completed";
  if (fieldType === "yes_no") {
    if (value === "yes") return "Yes";
    if (value === "no") return "No";
    return "No answer";
  }
  return value || "No answer";
}

function buildPdf(input: {
  formTitle: string;
  submittedBy: string;
  submittedAt: string;
  roomName: string | null;
  answers: Array<{ label: string; value: string; fieldType: string }>;
}) {
  const pages: string[][] = [[]];
  const addLine = (line: string) => {
    const current = pages[pages.length - 1];
    if (current.length >= 46) {
      pages.push([]);
    }
    pages[pages.length - 1].push(line);
  };

  addLine("StayOps");
  addLine("Completed Checklist Report");
  addLine("");
  addLine(`Form: ${input.formTitle}`);
  addLine(`Submitted by: ${input.submittedBy || "Unknown staff member"}`);
  addLine(`Submitted at: ${input.submittedAt}`);
  addLine(`Room: ${input.roomName || "No room selected"}`);
  addLine("");
  addLine("Responses");

  for (const answer of input.answers) {
    addLine("");
    for (const line of wrapText(`Q: ${answer.label}`, 78)) addLine(line);
    for (const line of wrapText(`A: ${formatAnswer(answer.value, answer.fieldType)}`, 78)) {
      addLine(line);
    }
  }

  const objects: string[] = [];
  const pageObjectNumbers: number[] = [];
  const contentObjectNumbers: number[] = [];
  const fontObjectNumber = 3;

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  let nextObjectNumber = 4;
  for (const page of pages) {
    const pageObjectNumber = nextObjectNumber++;
    const contentObjectNumber = nextObjectNumber++;
    pageObjectNumbers.push(pageObjectNumber);
    contentObjectNumbers.push(contentObjectNumber);

    objects[pageObjectNumber] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectNumber} 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`;

    const lines = page
      .map((line, index) => `BT /F1 10 Tf 50 ${740 - index * 15} Td (${escapePdfText(line)}) Tj ET`)
      .join("\n");
    objects[contentObjectNumber] =
      `<< /Length ${new TextEncoder().encode(lines).length} >>\nstream\n${lines}\nendstream`;
  }

  objects[2] =
    `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pageObjectNumbers.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = new TextEncoder().encode(pdf).length;
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let index = 1; index < objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

async function requireUser(req: Request, supabaseAdmin: any) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) throw new Error("Missing authorization header");

  const accessToken = authHeader.slice("Bearer ".length).trim();
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (error || !user) throw new Error("Invalid user session");
  return user;
}

async function verifyCompanyAccess(supabaseAdmin: any, userId: string, companyId: string) {
  const [{ data: platformRole }, { data: companyRole }] = await Promise.all([
    supabaseAdmin
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("role", "platform_admin")
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("company_id", companyId)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!platformRole && !companyRole) {
    throw new Error("You do not have permission to submit this form.");
  }
}

function validateAnswers(fields: FormField[], rawAnswers: Record<string, unknown>) {
  const fieldIds = new Set(fields.map((field) => field.id));
  const answers: Record<string, string> = {};

  for (const key of Object.keys(rawAnswers)) {
    if (!fieldIds.has(key)) continue;
    answers[key] = cleanString(rawAnswers[key]);
  }

  for (const field of fields) {
    const value = answers[field.id] ?? "";

    if (field.required && value.trim().length === 0) {
      throw new Error(`Required field missing: ${field.label}`);
    }

    if (field.field_type === "yes_no" && value && !["yes", "no"].includes(value)) {
      throw new Error(`Invalid answer for ${field.label}`);
    }

    if (field.field_type === "checkbox" && value && !["true", "false"].includes(value)) {
      throw new Error(`Invalid checkbox answer for ${field.label}`);
    }

    if (field.field_type === "number" && value && Number.isNaN(Number(value))) {
      throw new Error(`Invalid number for ${field.label}`);
    }
  }

  return fields.map((field) => ({
    field,
    value: answers[field.id] ?? "",
  }));
}

async function getRoomName(supabaseAdmin: any, roomId: string | null, companyId: string) {
  if (!roomId) return null;

  const { data, error } = await supabaseAdmin
    .from("rooms")
    .select("name")
    .eq("id", roomId)
    .eq("company_id", companyId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("Selected room was not found.");
  return data.name as string;
}

async function logAuditEvent(
  supabaseAdmin: any,
  input: {
    companyId: string;
    user: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    };
    action: string;
    submissionId?: string | null;
    formId: string;
    formTitle: string;
    req: Request;
    metadata?: Record<string, unknown>;
  },
) {
  const actorName =
    typeof input.user.user_metadata?.full_name === "string"
      ? input.user.user_metadata.full_name
      : null;

  await supabaseAdmin.from("company_audit_logs").insert({
    company_id: input.companyId,
    actor_user_id: input.user.id,
    actor_name: actorName,
    actor_email: input.user.email ?? null,
    user_id: input.user.id,
    user_name: actorName,
    user_email: input.user.email ?? null,
    action: input.action,
    target_type: "form_submission",
    target_id: input.submissionId ?? null,
    target_name: input.formTitle,
    resource_type: "form_submission",
    resource_id: input.submissionId ?? null,
    resource_label: input.formTitle,
    route: `/forms/${input.formId}/complete`,
    ip_address: input.req.headers.get("x-forwarded-for") ?? input.req.headers.get("cf-connecting-ip"),
    user_agent: input.req.headers.get("user-agent"),
    details: input.metadata ?? {},
    metadata: input.metadata ?? {},
  });
}

async function uploadPdfToSharePoint(input: {
  supabaseAdmin: any;
  companyId: string;
  location: SharePointLocation;
  fileName: string;
  pdfBytes: Uint8Array;
}) {
  if (!input.location.drive_id || !input.location.folder_item_id) {
    const error = new Error("SharePoint location is incomplete") as SafeUploadError;
    error.safeMessage = !input.location.drive_id ? "Invalid drive_id" : "Invalid folder_item_id";
    throw error;
  }

  let accessToken = "";

  try {
    accessToken = await getMicrosoftAccessToken(input.supabaseAdmin, input.companyId);
  } catch {
    const error = new Error("Microsoft connection expired") as SafeUploadError;
    error.safeMessage = "Microsoft connection expired";
    throw error;
  }

  const uploadUrl =
    `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(input.location.drive_id)}` +
    `/items/${encodeURIComponent(input.location.folder_item_id)}:/${encodeURIComponent(input.fileName)}:/content`;

  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/pdf",
    },
    body: input.pdfBytes,
  });

  const data = (await response.json().catch(() => ({}))) as GraphUploadResponse;

  if (!response.ok) {
    const graphErrorCode = data.error?.code ?? null;
    const graphErrorMessage = data.error?.message ?? null;
    const error = new Error(graphErrorMessage || "SharePoint upload failed") as SafeUploadError;
    error.safeMessage = classifyGraphUploadError(
      response.status,
      graphErrorCode,
      graphErrorMessage,
    );
    error.graphStatus = response.status;
    error.graphErrorCode = graphErrorCode;
    error.graphErrorMessage = graphErrorMessage;
    throw error;
  }

  return {
    fileId: data.id ?? null,
    fileName: data.name ?? input.fileName,
    webUrl: data.webUrl ?? null,
  };
}

function classifyGraphUploadError(
  status: number,
  code?: string | null,
  message?: string | null,
) {
  const normalised = `${code ?? ""} ${message ?? ""}`.toLowerCase();

  if (status === 401) return "Graph 401: Microsoft connection expired";
  if (status === 403) {
    if (
      normalised.includes("sites.readwrite.all") ||
      normalised.includes("accessdenied") ||
      normalised.includes("access denied") ||
      normalised.includes("insufficient privileges") ||
      normalised.includes("permission")
    ) {
      return "Graph 403: Missing Sites.ReadWrite.All permission";
    }

    return "Graph 403: SharePoint upload permission denied";
  }
  if (status === 404) {
    if (normalised.includes("drive")) return "Graph 404: Invalid drive_id";
    if (normalised.includes("item") || normalised.includes("folder")) {
      return "Graph 404: SharePoint folder not found or invalid folder_item_id";
    }

    return "Graph 404: SharePoint folder not found";
  }

  if (normalised.includes("itemnotfound")) {
    return "SharePoint folder not found";
  }
  if (normalised.includes("invalidrequest") && normalised.includes("drive")) {
    return "Invalid drive_id";
  }
  if (normalised.includes("invalidrequest") && normalised.includes("item")) {
    return "Invalid folder_item_id";
  }

  return `Graph ${status}: ${message || code || "SharePoint upload failed"}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  let user: Awaited<ReturnType<typeof requireUser>> | null = null;
  let form: FormRow | null = null;
  let companyIdForAudit: string | null = null;

  try {
    const supabaseUrl = getEnv("SUPABASE_URL");
    const serviceRoleKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    user = await requireUser(req, supabaseAdmin);

    const body = await req.json().catch(() => null);
    const formId = cleanString(body?.formId ?? body?.form_id, 100).trim();
    const companyId = cleanString(body?.companyId ?? body?.company_id, 100).trim();
    const roomId = cleanString(body?.roomId ?? body?.room_id, 100).trim() || null;
    const staffMemberName = cleanString(body?.staffMemberName ?? body?.staff_member_name, 200).trim() || null;
    const rawAnswers =
      body?.responses && typeof body.responses === "object" && !Array.isArray(body.responses)
        ? (body.responses as Record<string, unknown>)
        : {};

    if (!formId || !companyId) {
      return jsonResponse({ error: "Missing form or company" }, 400);
    }

    companyIdForAudit = companyId;
    await verifyCompanyAccess(supabaseAdmin, user.id, companyId);

    const { data: formData, error: formError } = await supabaseAdmin
      .from("forms")
      .select("id, company_id, title, description, status, include_room")
      .eq("id", formId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (formError) throw formError;
    if (!formData) return jsonResponse({ error: "Form not found" }, 404);

    form = formData as FormRow;

    if (form.status !== "published") {
      return jsonResponse({ error: "This form is not available for completion." }, 400);
    }

    const { data: fieldsData, error: fieldsError } = await supabaseAdmin
      .from("form_fields")
      .select("id, label, field_type, required, sort_order")
      .eq("form_id", formId)
      .order("sort_order");

    if (fieldsError) throw fieldsError;

    const fields = (fieldsData ?? []) as FormField[];
    const answers = validateAnswers(fields, rawAnswers);
    const roomName = await getRoomName(supabaseAdmin, form.include_room ? roomId : null, companyId);

    const { data: settingsData, error: settingsError } = await supabaseAdmin
      .from("form_storage_settings")
      .select("storage_mode, sharepoint_location_id")
      .eq("form_id", formId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (settingsError) throw settingsError;

    const settings = (settingsData ?? {
      storage_mode: "stayops_db",
      sharepoint_location_id: null,
    }) as StorageSettings;

    const needsSharePoint = settings.storage_mode === "sharepoint_only" || settings.storage_mode === "both";
    const storesResponses = settings.storage_mode === "stayops_db" || settings.storage_mode === "both";
    const submissionId = crypto.randomUUID();
    const submittedAt = new Date().toISOString();
    const fileName = `${sanitizeFileName(form.title)}-${submittedAt.slice(0, 10)}-${submissionId}.pdf`;
    let location: SharePointLocation | null = null;
    let uploadResult: { fileId: string | null; fileName: string; webUrl: string | null } | null = null;
    let uploadError: SafeUploadError | null = null;

    if (needsSharePoint) {
      if (!settings.sharepoint_location_id) {
        return jsonResponse({ error: "This form does not have a SharePoint save location." }, 400);
      }

      const { data: locationData, error: locationError } = await supabaseAdmin
        .from("sharepoint_locations")
        .select("id, company_id, site_id, drive_id, folder_item_id, display_name, active")
        .eq("id", settings.sharepoint_location_id)
        .eq("company_id", companyId)
        .eq("active", true)
        .maybeSingle();

      if (locationError) throw locationError;
      if (!locationData) {
        return jsonResponse({ error: "The configured SharePoint location is no longer active." }, 400);
      }

      location = locationData as SharePointLocation;

      const pdfBytes = buildPdf({
        formTitle: form.title,
        submittedBy: staffMemberName || user.email || "Unknown staff member",
        submittedAt,
        roomName,
        answers: answers.map(({ field, value }) => ({
          label: field.label,
          value,
          fieldType: field.field_type,
        })),
      });

      try {
        uploadResult = await uploadPdfToSharePoint({
          supabaseAdmin,
          companyId,
          location,
          fileName,
          pdfBytes,
        });
      } catch (err) {
        uploadError = err as SafeUploadError;
        await logAuditEvent(supabaseAdmin, {
          companyId,
          user,
          action: "form_sharepoint_upload_failed",
          formId,
          formTitle: form.title,
          req,
          metadata: {
            formId,
            storageMode: settings.storage_mode,
            sharePointLocationId: location.id,
            graphStatus: uploadError.graphStatus ?? null,
            graphErrorCode: uploadError.graphErrorCode ?? null,
            graphErrorMessage: uploadError.graphErrorMessage ?? uploadError.message,
            safeErrorMessage: uploadError.safeMessage ?? uploadError.message,
            siteId: location.site_id,
            driveId: location.drive_id,
            folderItemId: location.folder_item_id,
          },
        });

        if (settings.storage_mode === "sharepoint_only") {
          return jsonResponse(
            {
              error: uploadError.safeMessage ?? "SharePoint upload failed",
              uploadError: {
                message: uploadError.safeMessage ?? "SharePoint upload failed",
                graphStatus: uploadError.graphStatus ?? null,
                graphErrorCode: uploadError.graphErrorCode ?? null,
              },
            },
            502,
          );
        }
      }
    }

    const { data: submission, error: submissionError } = await supabaseAdmin
      .from("form_submissions")
      .insert({
        id: submissionId,
        company_id: companyId,
        form_id: formId,
        room_id: form.include_room ? roomId : null,
        submitted_by: user.id,
        staff_member_name: staffMemberName,
        submitted_at: submittedAt,
      })
      .select("id")
      .single();

    if (submissionError) throw submissionError;

    if (storesResponses) {
      const responseRows = answers.map(({ field, value }) => ({
        submission_id: submissionId,
        field_id: field.id,
        value,
      }));

      if (responseRows.length > 0) {
        const { error: responseError } = await supabaseAdmin
          .from("form_responses")
          .insert(responseRows);

        if (responseError) {
          await supabaseAdmin.from("form_submissions").delete().eq("id", submissionId);
          throw responseError;
        }
      }
    }

    if (needsSharePoint) {
      const { error: exportError } = await supabaseAdmin.from("form_submission_exports").insert({
        submission_id: submissionId,
        company_id: companyId,
        provider: "sharepoint",
        status: uploadResult ? "uploaded" : "failed",
        file_id: uploadResult?.fileId ?? null,
        file_name: uploadResult?.fileName ?? fileName,
        web_url: uploadResult?.webUrl ?? null,
        error_code: uploadError?.graphErrorCode ?? null,
        error_message: uploadError?.safeMessage ?? uploadError?.message ?? null,
        attempt_count: 1,
      });

      if (exportError) throw exportError;
    }

    await logAuditEvent(supabaseAdmin, {
      companyId,
      user,
      action: "form_submitted",
      submissionId: submission.id,
      formId,
      formTitle: form.title,
      req,
      metadata: {
        formId,
        roomId: form.include_room ? roomId : null,
        responseCount: storesResponses ? answers.length : 0,
        storageMode: settings.storage_mode,
        sharePointOnly: settings.storage_mode === "sharepoint_only",
      },
    });

    if (uploadResult) {
      await logAuditEvent(supabaseAdmin, {
        companyId,
        user,
        action: "form_uploaded_to_sharepoint",
        submissionId: submission.id,
        formId,
        formTitle: form.title,
        req,
        metadata: {
          formId,
          sharePointLocationId: location?.id ?? null,
          fileId: uploadResult.fileId,
          fileName: uploadResult.fileName,
        },
      });
    }

    return jsonResponse({
      submissionId: submission.id,
      storageMode: settings.storage_mode,
      sharePointUploadStatus: needsSharePoint ? (uploadResult ? "uploaded" : "failed") : "not_required",
      sharePointUploadError: uploadError
        ? {
            message: uploadError.safeMessage ?? uploadError.message,
            graphStatus: uploadError.graphStatus ?? null,
            graphErrorCode: uploadError.graphErrorCode ?? null,
          }
        : null,
      sharePointUrl: uploadResult?.webUrl ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong";

    if (user && form && companyIdForAudit) {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (supabaseUrl && serviceRoleKey) {
        const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        await logAuditEvent(supabaseAdmin, {
          companyId: companyIdForAudit,
          user,
          action: "form_sharepoint_upload_failed",
          formId: form.id,
          formTitle: form.title,
          req,
          metadata: {
            formId: form.id,
            errorMessage: message,
          },
        });
      }
    }

    return jsonResponse({ error: message }, 400);
  }
});
