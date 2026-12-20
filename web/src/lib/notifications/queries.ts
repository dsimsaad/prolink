import { getServerSupabase } from "@/lib/auth/server-viewer";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import {
  isHiddenNotificationType,
  isMissingTargetRoleColumnError,
  mapNotificationRow,
} from "@/lib/notifications/role-filter";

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
