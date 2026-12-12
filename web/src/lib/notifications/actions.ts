import { createClient } from "@/utils/supabase/client";
import {
  isMissingTargetRoleColumnError,
  type NotificationTargetRole,
} from "@/lib/notifications/role-filter";

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "PGRST202") return true;
  const msg = error.message ?? "";
  return (
    msg.includes("Could not find the function") ||
    msg.includes("does not exist")
  );
}

export async function markNotificationReadAction(
  userId: string,
  notificationId: string,
  targetRole?: NotificationTargetRole
): Promise<{ ok: boolean; readAt: string; error?: string }> {
  const nowIso = new Date().toISOString();
  if (!userId || !notificationId) {
    return {
      ok: false,
      readAt: nowIso,
      error: "Missing notification or user identifier.",
    };
  }

  const supabase = createClient();
  const rpcArgs = targetRole
    ? { p_notification_id: notificationId, p_target_role: targetRole }
    : { p_notification_id: notificationId };
  let { error: rpcError } = await supabase.rpc(
    "mark_notification_read",
    rpcArgs
  );

  if (rpcError && targetRole && isMissingRpcError(rpcError)) {
    const legacyRes = await supabase.rpc("mark_notification_read", {
      p_notification_id: notificationId,
    });
    rpcError = legacyRes.error;
  }

  if (!rpcError) {
    return { ok: true, readAt: nowIso };
  }

  if (!isMissingRpcError(rpcError)) {
    return { ok: false, readAt: nowIso, error: rpcError.message };
  }

  let updateQuery = supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("id", notificationId)
    .eq("user_id", userId)
    .is("read_at", null);
  if (targetRole) {
    updateQuery = updateQuery.eq("target_role", targetRole);
  }
  let { error: updateError } = await updateQuery;

  if (updateError && targetRole && isMissingTargetRoleColumnError(updateError)) {
    const fallbackRes = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", notificationId)
      .eq("user_id", userId)
      .is("read_at", null);
    updateError = fallbackRes.error;
  }

  if (updateError) {
    return { ok: false, readAt: nowIso, error: updateError.message };
  }

  return { ok: true, readAt: nowIso };
}

export async function markAllNotificationsReadAction(
  userId: string,
  targetRole?: NotificationTargetRole
): Promise<{ ok: boolean; readAt: string; error?: string }> {
  const nowIso = new Date().toISOString();
  if (!userId) {
    return {
      ok: false,
      readAt: nowIso,
      error: "Missing user identifier.",
    };
  }

  const supabase = createClient();
  let { error: rpcError } = targetRole
    ? await supabase.rpc("mark_all_notifications_read", {
        p_target_role: targetRole,
      })
    : await supabase.rpc("mark_all_notifications_read");

  if (rpcError && targetRole && isMissingRpcError(rpcError)) {
    // Role-scoped RPC not yet deployed; try direct role-filtered UPDATE first
    const directRes = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", userId)
      .eq("target_role", targetRole)
      .is("read_at", null);
    if (!directRes.error) {
      return { ok: true, readAt: nowIso };
    }
    if (!isMissingTargetRoleColumnError(directRes.error)) {
      return { ok: false, readAt: nowIso, error: directRes.error.message };
    }
    const legacyRpc = await supabase.rpc("mark_all_notifications_read");
    rpcError = legacyRpc.error;
  }

  if (!rpcError) {
    return { ok: true, readAt: nowIso };
  }

  if (!isMissingRpcError(rpcError)) {
    return { ok: false, readAt: nowIso, error: rpcError.message };
  }

  let updateQuery = supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("user_id", userId)
    .is("read_at", null);
  if (targetRole) {
    updateQuery = updateQuery.eq("target_role", targetRole);
  }
  let { error: updateError } = await updateQuery;

  if (updateError && targetRole && isMissingTargetRoleColumnError(updateError)) {
    const fallbackRes = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", userId)
      .is("read_at", null);
    updateError = fallbackRes.error;
  }

  if (updateError) {
    return { ok: false, readAt: nowIso, error: updateError.message };
  }

  return { ok: true, readAt: nowIso };
}
