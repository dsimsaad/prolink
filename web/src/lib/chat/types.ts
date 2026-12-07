import type { JobStatus } from "@/lib/customer/types";

export type ChatImageMime = "image/jpeg" | "image/png" | "image/webp";
export type ChatAudioMime =
  | "audio/webm"
  | "audio/ogg"
  | "audio/mp4"
  | "audio/mpeg"
  | "audio/wav";
export type ChatAttachmentMime = ChatImageMime | ChatAudioMime;

export interface ChatAttachment {
  path: string;
  name: string;
  mime: ChatAttachmentMime;
  size: number;
  width?: number;
  height?: number;
  duration_seconds?: number;
}

export interface ChatPendingAttachment {
  id: string;
  kind: "image" | "audio";
  file: Blob;
  previewUrl: string;
  name: string;
  mime: ChatAttachmentMime;
  originalSize: number;
  compressedSize: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

export interface ChatReaction {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export type ChatDeliveryStatus = "sending" | "sent" | "failed";

export interface ChatMessage {
  id: string;
  seq: number;
  conversation_id: string;
  sender_id: string;
  client_id: string;
  body: string;
  reply_to_id: string | null;
  attachments: ChatAttachment[];
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  reactions: ChatReaction[];
  delivery_status: ChatDeliveryStatus;
  error_message?: string | null;
  // Used locally when retrying a failed message with already-prepared attachments
  local_pending_attachments?: ChatPendingAttachment[];
}

export interface ChatConversationSummary {
  id: string;
  job_id: string;
  job_title: string;
  job_status: JobStatus;
  other_user_id: string;
  other_user_name: string;
  last_message_seq: number | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  my_last_read_seq: number;
  other_last_read_seq: number;
  unread_count: number;
  created_at: string;
}

export interface ChatConversationDetail {
  id: string;
  job_id: string;
  job_title: string;
  job_status: JobStatus;
  job_area_name: string;
  customer_id: string;
  professional_id: string;
  other_user_id: string;
  other_user_name: string;
  other_user_phone: string | null;
  agreed_price: number | null;
  agreed_eta_minutes: number | null;
  customer_last_read_seq: number;
  professional_last_read_seq: number;
  last_message_seq: number | null;
  has_readable_location: boolean;
  job_location: {
    lat: number;
    lng: number;
    address_note: string | null;
  } | null;
}

export interface ChatJobEvent {
  id: string;
  from_status: string | null;
  to_status: string;
  actor_id: string | null;
  note: string | null;
  at: string;
}

export type ChatConnectionState = "connected" | "reconnecting" | "offline";

export type ChatChannelStatus =
  | "subscribed"
  | "joining"
  | "errored"
  | "closed";

export type ChatErrorCode =
  | "rate_limited"
  | "conversation_closed"
  | "not_participant"
  | "invalid_input"
  | "edit_window_over"
  | "not_allowed"
  | "network"
  | "unknown";

export interface ChatDiagnosticsSample {
  id: string;
  client_id: string;
  timestamp: string;
  sendRttMs: number | null;
  echoLatencyMs: number | null;
  mode: "realtime" | "polling";
  bytes: number;
}

export interface ChatDiagnosticsState {
  connectionState: ChatConnectionState;
  channelStatus: ChatChannelStatus;
  reconnectCount: number;
  pollingMode: boolean;
  pollRequestCount: number;
  pollBytesTotal: number;
  pollMessagesReceived: number;
  samples: ChatDiagnosticsSample[];
}

export function extractChatErrorCode(err: unknown): ChatErrorCode {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message ?? "")
      : typeof err === "string"
        ? err
        : "";

  const lower = raw.toLowerCase();
  if (lower.includes("rate_limited")) return "rate_limited";
  if (lower.includes("conversation_closed")) return "conversation_closed";
  if (lower.includes("not_participant")) return "not_participant";
  if (lower.includes("edit_window_over")) return "edit_window_over";
  if (lower.includes("invalid_input")) return "invalid_input";
  if (lower.includes("not_allowed")) return "not_allowed";
  if (
    lower.includes("failed to fetch") ||
    lower.includes("network") ||
    lower.includes("offline") ||
    lower.includes("timeout")
  ) {
    return "network";
  }
  return "unknown";
}

export function mapChatError(err: unknown): string {
  const code = extractChatErrorCode(err);
  switch (code) {
    case "rate_limited":
      return "You are sending messages too fast. Wait a moment and try again.";
    case "conversation_closed":
      return "This conversation is closed because the job was cancelled or expired.";
    case "not_participant":
      return "You do not have access to this conversation.";
    case "invalid_input":
      return "Please check your message text or attachments and try again.";
    case "edit_window_over":
      return "Messages can only be edited within 15 minutes of sending.";
    case "not_allowed":
      return "This action is not allowed right now.";
    case "network":
      return "Connection lost. Please check your internet and try again.";
    default:
      return "Could not complete that action. Please try again.";
  }
}

export function isTransientChatError(err: unknown): boolean {
  const code = extractChatErrorCode(err);
  return code === "network" || code === "unknown";
}
