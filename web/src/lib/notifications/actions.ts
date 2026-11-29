import { createClient } from "@/utils/supabase/client";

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
  notificationId: string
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
  const { error: rpcError } = await supabase.rpc("mark_notification_read", {
    p_notification_id: notificationId,
  });

  if (!rpcError) {
    return { ok: true, readAt: nowIso };
  }

  if (!isMissingRpcError(rpcError)) {
    return { ok: false, readAt: nowIso, error: rpcError.message };
  }

  const { error: updateError } = await supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("id", notificationId)
    .eq("user_id", userId)
    .is("read_at", null);

  if (updateError) {
    return { ok: false, readAt: nowIso, error: updateError.message };
  }

  return { ok: true, readAt: nowIso };
}

export async function markAllNotificationsReadAction(
  userId: string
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
  const { error: rpcError } = await supabase.rpc("mark_all_notifications_read");

  if (!rpcError) {
    return { ok: true, readAt: nowIso };
  }

  if (!isMissingRpcError(rpcError)) {
    return { ok: false, readAt: nowIso, error: rpcError.message };
  }

  const { error: updateError } = await supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("user_id", userId)
    .is("read_at", null);

  if (updateError) {
    return { ok: false, readAt: nowIso, error: updateError.message };
  }

  return { ok: true, readAt: nowIso };
}
