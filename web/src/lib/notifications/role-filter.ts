import type { CustomerNotificationItem } from "@/lib/customer/types";

export type NotificationTargetRole = "customer" | "professional";

export function mapNotificationRow(
  row: {
    id: unknown;
    user_id: unknown;
    type: unknown;
    target_role?: unknown;
    payload: unknown;
    read_at: unknown;
    created_at: unknown;
  },
  includeTargetRole: boolean
): CustomerNotificationItem {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    type: String(row.type),
    target_role:
      includeTargetRole &&
      (row.target_role === "customer" || row.target_role === "professional")
        ? row.target_role
        : null,
    payload:
      row.payload && typeof row.payload === "object"
        ? (row.payload as Record<string, unknown>)
        : {},
    read_at: row.read_at ? String(row.read_at) : null,
    created_at: String(row.created_at),
  };
}

const PROFESSIONAL_ONLY_TYPES = new Set([
  "new_job_match",
  "direct_job_request",
  "offer_accepted",
  "offer_rejected",
  "counter_offer",
  "professional_application_reviewed",
  "application_reviewed",
]);

const CUSTOMER_ONLY_TYPES = new Set([
  "offer_received",
  "job_started",
  "work_marked_done",
  "counter_offer_accepted",
  "counter_offer_declined",
  "voucher_issued",
]);

export function isHiddenNotificationType(type: string | null | undefined): boolean {
  const clean = (type ?? "").trim().toLowerCase();
  return clean === "review_received" || clean === "review";
}

export function isMissingTargetRoleColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("target_role");
}

export function resolveNotificationTargetRole(item: {
  type: string;
  target_role?: string | null;
  payload?: Record<string, unknown> | null;
}): NotificationTargetRole {
  const explicitColumn = (item.target_role ?? "").trim().toLowerCase();
  if (explicitColumn === "customer" || explicitColumn === "professional") {
    return explicitColumn;
  }

  const payload = item.payload ?? {};
  const explicitPayload = String(
    payload.target_role ?? payload.recipient_role ?? ""
  )
    .trim()
    .toLowerCase();
  if (explicitPayload === "customer" || explicitPayload === "professional") {
    return explicitPayload;
  }

  const type = (item.type ?? "").trim().toLowerCase();
  if (PROFESSIONAL_ONLY_TYPES.has(type)) {
    return "professional";
  }
  if (CUSTOMER_ONLY_TYPES.has(type)) {
    return "customer";
  }

  if (type === "admin_announcement") {
    const audience = String(payload.audience ?? "").trim().toLowerCase();
    return audience === "professionals" ? "professional" : "customer";
  }

  if (type === "job_status_changed") {
    const status = String(payload.status ?? "").trim().toLowerCase();
    const note = String(payload.note ?? "").trim().toLowerCase();
    if (
      status === "completed" ||
      status === "assigned" ||
      status === "disputed" ||
      note.includes("another professional")
    ) {
      return "professional";
    }
    return "customer";
  }

  return "customer";
}

export function matchesNotificationRole(
  item: {
    type: string;
    target_role?: string | null;
    payload?: Record<string, unknown> | null;
  },
  role: NotificationTargetRole | null | undefined
): boolean {
  if (isHiddenNotificationType(item.type)) {
    return false;
  }
  if (!role) {
    return true;
  }
  return resolveNotificationTargetRole(item) === role;
}
