import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminReplySupportResult,
  AdminSupportThreadSummary,
  SendSupportMessageResult,
  SupportMessage,
  SupportMessageKind,
  SupportPortal,
  SupportSenderRole,
  SupportThread,
  SupportThreadStatus,
} from "@/lib/support/types";

interface PostgrestLikeError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

export function isMissingSupportSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as PostgrestLikeError;
  const code = String(err.code ?? "");
  if (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205"
  ) {
    return true;
  }
  const msg = String(err.message ?? "").toLowerCase();
  return (
    msg.includes("support_threads") ||
    msg.includes("support_messages") ||
    msg.includes("send_support_message") ||
    msg.includes("admin_list_support_threads") ||
    msg.includes("admin_unread_support_count") ||
    msg.includes("user_unread_support_count")
  ) && (msg.includes("does not exist") || msg.includes("could not find"));
}

function toSupportError(error: unknown, fallback: string): Error {
  if (isMissingSupportSchemaError(error)) {
    return new Error(
      "Live support is not enabled in the database yet. Apply migration 042_live_support_chat.sql first."
    );
  }
  if (error && typeof error === "object" && "message" in error) {
    const msg = String((error as PostgrestLikeError).message ?? "").trim();
    if (msg) return new Error(msg);
  }
  return new Error(fallback);
}

function normalizePortal(value: unknown): SupportPortal {
  return value === "professional" ? "professional" : "customer";
}

function normalizeStatus(value: unknown): SupportThreadStatus {
  return value === "resolved" ? "resolved" : "open";
}

function normalizeSenderRole(value: unknown): SupportSenderRole {
  return value === "admin" ? "admin" : "user";
}

function normalizeMessageKind(value: unknown): SupportMessageKind {
  if (value === "resolution_prompt") return "resolution_prompt";
  if (value === "resolution_continued") return "resolution_continued";
  return "message";
}

function mapSupportThread(row: Record<string, unknown>): SupportThread {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    portal: normalizePortal(row.portal),
    status: normalizeStatus(row.status),
    user_hidden_at: row.user_hidden_at ? String(row.user_hidden_at) : null,
    resolved_at: row.resolved_at ? String(row.resolved_at) : null,
    resolved_by_role:
      row.resolved_by_role === "user" || row.resolved_by_role === "admin"
        ? row.resolved_by_role
        : null,
    user_last_read_at: row.user_last_read_at
      ? String(row.user_last_read_at)
      : new Date().toISOString(),
    admin_last_read_at: row.admin_last_read_at
      ? String(row.admin_last_read_at)
      : null,
    last_message_at: row.last_message_at
      ? String(row.last_message_at)
      : new Date().toISOString(),
    last_message_preview:
      typeof row.last_message_preview === "string"
        ? row.last_message_preview
        : null,
    last_message_sender_role:
      row.last_message_sender_role === "user" ||
      row.last_message_sender_role === "admin"
        ? row.last_message_sender_role
        : null,
    created_at: row.created_at
      ? String(row.created_at)
      : new Date().toISOString(),
  };
}

export function mapSupportMessage(row: Record<string, unknown>): SupportMessage {
  return {
    id: String(row.id),
    thread_id: String(row.thread_id),
    sender_id: String(row.sender_id),
    sender_role: normalizeSenderRole(row.sender_role),
    kind: normalizeMessageKind(row.kind),
    reply_to_message_id: row.reply_to_message_id
      ? String(row.reply_to_message_id)
      : null,
    body: String(row.body ?? ""),
    edited_at: row.edited_at ? String(row.edited_at) : null,
    deleted_at: row.deleted_at ? String(row.deleted_at) : null,
    created_at: row.created_at
      ? String(row.created_at)
      : new Date().toISOString(),
  };
}

export async function fetchActiveUserSupportThread(
  supabase: SupabaseClient,
  userId: string
): Promise<SupportThread | null> {
  const { data, error } = await supabase
    .from("support_threads")
    .select(
      "id, user_id, portal, status, user_hidden_at, resolved_at, resolved_by_role, user_last_read_at, admin_last_read_at, last_message_at, last_message_preview, last_message_sender_role, created_at"
    )
    .eq("user_id", userId)
    .is("user_hidden_at", null)
    .order("last_message_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingSupportSchemaError(error)) return null;
    throw toSupportError(error, "Could not load support conversation.");
  }

  return data ? mapSupportThread(data as Record<string, unknown>) : null;
}

export async function fetchSupportMessages(
  supabase: SupabaseClient,
  threadId: string
): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from("support_messages")
    .select(
      "id, thread_id, sender_id, sender_role, kind, reply_to_message_id, body, edited_at, deleted_at, created_at"
    )
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingSupportSchemaError(error)) return [];
    throw toSupportError(error, "Could not load support messages.");
  }

  return Array.isArray(data)
    ? data
        .map((row) => mapSupportMessage(row as Record<string, unknown>))
        .reverse()
    : [];
}

export async function fetchUserUnreadSupportCount(
  supabase: SupabaseClient
): Promise<number> {
  const { data, error } = await supabase.rpc("user_unread_support_count");
  if (error) {
    if (isMissingSupportSchemaError(error)) return 0;
    return 0;
  }
  return Math.max(0, Number(data) || 0);
}

export async function sendUserSupportMessage(
  supabase: SupabaseClient,
  body: string,
  portal: SupportPortal,
  replyToMessageId?: string | null
): Promise<SendSupportMessageResult> {
  const { data, error } = await supabase.rpc("send_support_message", {
    p_body: body,
    p_portal: portal,
    p_reply_to_message_id: replyToMessageId ?? null,
  });

  if (error) {
    throw toSupportError(error, "Could not send support message.");
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | Record<string, unknown>
    | undefined;
  if (!row?.thread_id || !row?.message_id) {
    throw new Error("Unexpected response when sending support message.");
  }

  return {
    thread_id: String(row.thread_id),
    message_id: String(row.message_id),
    created_at: row.created_at
      ? String(row.created_at)
      : new Date().toISOString(),
  };
}

export async function resolveSupportThread(
  supabase: SupabaseClient,
  threadId: string
): Promise<void> {
  const { error } = await supabase.rpc("resolve_support_thread", {
    p_thread_id: threadId,
  });
  if (error) {
    throw toSupportError(error, "Could not resolve support conversation.");
  }
}

export async function reopenSupportThread(
  supabase: SupabaseClient,
  threadId: string
): Promise<void> {
  const { error } = await supabase.rpc("reopen_support_thread", {
    p_thread_id: threadId,
  });
  if (error) {
    throw toSupportError(error, "Could not reopen support conversation.");
  }
}

export async function markSupportThreadRead(
  supabase: SupabaseClient,
  threadId: string
): Promise<void> {
  const { error } = await supabase.rpc("mark_support_thread_read", {
    p_thread_id: threadId,
  });
  if (error && !isMissingSupportSchemaError(error)) {
    throw toSupportError(error, "Could not mark conversation as read.");
  }
}

export async function fetchAdminSupportThreads(
  supabase: SupabaseClient,
  status: "all" | SupportThreadStatus = "all"
): Promise<AdminSupportThreadSummary[]> {
  const { data, error } = await supabase.rpc("admin_list_support_threads", {
    p_status: status,
  });

  if (error) {
    throw toSupportError(error, "Could not load live support threads.");
  }

  if (!Array.isArray(data)) return [];
  return data.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      user_name: String(row.user_name ?? "User"),
      user_email: String(row.user_email ?? ""),
      portal: normalizePortal(row.portal),
      status: normalizeStatus(row.status),
      user_hidden_at: row.user_hidden_at ? String(row.user_hidden_at) : null,
      resolved_at: row.resolved_at ? String(row.resolved_at) : null,
      resolved_by_role:
        row.resolved_by_role === "user" || row.resolved_by_role === "admin"
          ? row.resolved_by_role
          : null,
      last_message_at: row.last_message_at
        ? String(row.last_message_at)
        : new Date().toISOString(),
      last_message_preview:
        typeof row.last_message_preview === "string"
          ? row.last_message_preview
          : null,
      last_message_sender_role:
        row.last_message_sender_role === "user" ||
        row.last_message_sender_role === "admin"
          ? row.last_message_sender_role
          : null,
      unread_count: Math.max(0, Number(row.unread_count) || 0),
      message_count: Math.max(0, Number(row.message_count) || 0),
      created_at: row.created_at
        ? String(row.created_at)
        : new Date().toISOString(),
    };
  });
}

export async function fetchAdminUnreadSupportCount(
  supabase: SupabaseClient
): Promise<number> {
  const { data, error } = await supabase.rpc("admin_unread_support_count");
  if (error) {
    return 0;
  }
  return Math.max(0, Number(data) || 0);
}

export async function adminUndoResolveSupportThread(
  supabase: SupabaseClient,
  threadId: string
): Promise<void> {
  const { error } = await supabase.rpc("admin_undo_resolve_support_thread", {
    p_thread_id: threadId,
  });
  if (error) {
    throw toSupportError(error, "Could not undo support resolution.");
  }
}

export async function editSupportMessage(
  supabase: SupabaseClient,
  messageId: string,
  body: string
): Promise<string> {
  const { data, error } = await supabase.rpc("edit_support_message", {
    p_message_id: messageId,
    p_body: body,
  });
  if (error) {
    throw toSupportError(error, "Could not edit message.");
  }
  return data ? String(data) : new Date().toISOString();
}

export async function deleteSupportMessage(
  supabase: SupabaseClient,
  messageId: string
): Promise<string> {
  const { data, error } = await supabase.rpc("delete_support_message", {
    p_message_id: messageId,
  });
  if (error) {
    throw toSupportError(error, "Could not delete message.");
  }
  return data ? String(data) : new Date().toISOString();
}

export async function sendAdminSupportReply(
  supabase: SupabaseClient,
  threadId: string,
  body: string,
  replyToMessageId?: string | null
): Promise<AdminReplySupportResult> {
  const { data, error } = await supabase.rpc("admin_reply_support_message", {
    p_thread_id: threadId,
    p_body: body,
    p_reply_to_message_id: replyToMessageId ?? null,
  });

  if (error) {
    throw toSupportError(error, "Could not send support reply.");
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | Record<string, unknown>
    | undefined;
  if (!row?.message_id) {
    throw new Error("Unexpected response when sending support reply.");
  }

  return {
    message_id: String(row.message_id),
    created_at: row.created_at
      ? String(row.created_at)
      : new Date().toISOString(),
  };
}
