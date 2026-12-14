export type SupportPortal = "customer" | "professional";

export type SupportThreadStatus = "open" | "resolved";

export type SupportSenderRole = "user" | "admin";

export type SupportMessageKind =
  | "message"
  | "resolution_prompt"
  | "resolution_continued";

export interface SupportThread {
  id: string;
  user_id: string;
  portal: SupportPortal;
  status: SupportThreadStatus;
  user_hidden_at: string | null;
  resolved_at: string | null;
  resolved_by_role: SupportSenderRole | null;
  user_last_read_at: string;
  admin_last_read_at: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_sender_role: SupportSenderRole | null;
  created_at: string;
}

export interface SupportMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_role: SupportSenderRole;
  kind: SupportMessageKind;
  reply_to_message_id: string | null;
  body: string;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

export interface AdminSupportThreadSummary {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  portal: SupportPortal;
  status: SupportThreadStatus;
  user_hidden_at: string | null;
  resolved_at: string | null;
  resolved_by_role: SupportSenderRole | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_sender_role: SupportSenderRole | null;
  unread_count: number;
  message_count: number;
  created_at: string;
}

export interface SendSupportMessageResult {
  thread_id: string;
  message_id: string;
  created_at: string;
}

export interface AdminReplySupportResult {
  message_id: string;
  created_at: string;
}
