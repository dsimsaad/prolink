import { getServerSupabase } from "@/lib/auth/server-viewer";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import {
  isHiddenNotificationType,
  isMissingTargetRoleColumnError,
} from "@/lib/notifications/role-filter";

function mapNotificationRow(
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

export async function fetchUserNotifications(
  userId: string
): Promise<CustomerNotificationItem[]> {
  const supabase = await getServerSupabase();

  const { data, error } = await supabase
    .from("notifications")
    .select("id, user_id, type, target_role, payload, read_at, created_at")
    .eq("user_id", userId)
    .neq("type", "review_received")
    .neq("type", "review")
    .order("created_at", { ascending: false })
    .limit(100);

  if (!error) {
    return (data ?? [])
      .map((n) => mapNotificationRow(n, true))
      .filter((n) => !isHiddenNotificationType(n.type));
  }

  if (isMissingTargetRoleColumnError(error)) {
    const fallback = await supabase
      .from("notifications")
      .select("id, user_id, type, payload, read_at, created_at")
      .eq("user_id", userId)
      .neq("type", "review_received")
      .neq("type", "review")
      .order("created_at", { ascending: false })
      .limit(100);

    if (fallback.error) {
      return [];
    }

    return (fallback.data ?? [])
      .map((n) => mapNotificationRow(n, false))
      .filter((n) => !isHiddenNotificationType(n.type));
  }

  return [];
}
