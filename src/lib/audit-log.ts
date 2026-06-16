import { supabase } from "@/integrations/supabase/client";

type AuditAction =
  | "create"
  | "update"
  | "delete"
  | "archive"
  | "restore"
  | "view"
  | "print"
  | "export"
  | string;

interface AuditLogInput {
  companyId: string;
  action: string;
  resourceType?: string;
  resourceId?: string | null;
  resourceLabel?: string | null;
  route?: string | null;
  metadata?: Record<string, unknown>;
  targetType?: string;
  targetId?: string | null;
  targetName?: string | null;
  details?: Record<string, unknown>;
}

const loggedViewKeys = new Set<string>();

export async function logAuditEvent({
  companyId,
  action,
  resourceType,
  resourceId,
  resourceLabel,
  route,
  metadata,
  targetType,
  targetId,
  targetName,
  details = {},
}: AuditLogInput) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const actorName =
    typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;

  const finalResourceType = resourceType ?? targetType ?? null;
  const finalResourceId = resourceId ?? targetId ?? null;
  const finalResourceLabel = resourceLabel ?? targetName ?? null;
  const finalMetadata = sanitizeAuditMetadata(metadata ?? details);
  const finalRoute = route ?? (typeof window !== "undefined" ? window.location.pathname : null);

  const { error } = await supabase.from("company_audit_logs").insert({
    company_id: companyId,
    actor_user_id: user?.id ?? null,
    actor_name: actorName,
    actor_email: user?.email ?? null,
    user_id: user?.id ?? null,
    user_name: actorName,
    user_email: user?.email ?? null,
    action,
    target_type: finalResourceType,
    target_id: finalResourceId,
    target_name: finalResourceLabel,
    resource_type: finalResourceType,
    resource_id: finalResourceId,
    resource_label: finalResourceLabel,
    route: finalRoute,
    user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    metadata: finalMetadata,
    details: finalMetadata,
  });

  if (error) {
    console.error("Audit log error:", error.message);
  }
}

export async function createCompanyAuditLog(input: AuditLogInput) {
  return logAuditEvent(input);
}

export async function logMutationEvent(
  input: Omit<AuditLogInput, "action"> & { action: AuditAction },
) {
  return logAuditEvent(input);
}

export async function logPrintEvent(input: Omit<AuditLogInput, "action">) {
  return logAuditEvent({ ...input, action: "printed" });
}

export async function logViewEvent(input: Omit<AuditLogInput, "action">) {
  const route =
    input.route ?? (typeof window !== "undefined" ? window.location.pathname : "unknown");
  const key = [
    input.companyId,
    input.resourceType ?? input.targetType ?? "page",
    input.resourceId ?? input.targetId ?? route,
    route,
  ].join(":");

  if (loggedViewKeys.has(key)) return;

  if (typeof sessionStorage !== "undefined") {
    const storageKey = `audit_view:${key}`;
    if (sessionStorage.getItem(storageKey)) return;
    sessionStorage.setItem(storageKey, "1");
  }

  loggedViewKeys.add(key);
  return logAuditEvent({ ...input, action: "viewed", route });
}

function sanitizeAuditMetadata(value: Record<string, unknown>) {
  return sanitizeValue(value) as Record<string, unknown>;
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !isForbiddenAuditKey(key))
      .map(([key, nestedValue]) => [key, sanitizeValue(nestedValue)]),
  );
}

function isForbiddenAuditKey(key: string) {
  const normalisedKey = key.toLowerCase().replaceAll("-", "_");

  return (
    normalisedKey.includes("password") ||
    normalisedKey.includes("secret") ||
    normalisedKey.includes("access_token") ||
    normalisedKey.includes("refresh_token") ||
    normalisedKey.includes("invite_token") ||
    normalisedKey === "token" ||
    normalisedKey.endsWith("_token")
  );
}
