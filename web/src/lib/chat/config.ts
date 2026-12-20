/**
 * Centralized tunable constants for ProLink's in-app chat module.
 * Limits enforced by the UI here mirror the authoritative SQL constraints
 * in db/migrations/022_in_app_chat.sql.
 */

export const CHAT_PAGE_SIZE = 30;
export const CHAT_INBOX_PAGE_SIZE = 30;
export const CHAT_MAX_MESSAGES_IN_MEMORY = 300;
export const CHAT_SEARCH_LIMIT = 50;
export const CHAT_JUMP_WINDOW = 20;

export const CHAT_MAX_BODY_LENGTH = 2000;
export const CHAT_COUNTER_VISIBLE_AFTER = 1800;

export const CHAT_MAX_ATTACHMENTS = 3;
export const CHAT_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const CHAT_ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const CHAT_ALLOWED_AUDIO_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
] as const;

export const CHAT_MAX_VOICE_SECONDS = 300; // 5 minutes

export const CHAT_IMAGE_MAX_SIDE_PX = 1600;
export const CHAT_IMAGE_QUALITY = 0.8;

// Display-only edit window; the database enforces the authoritative 15-minute check.
export const CHAT_EDIT_WINDOW_MS = 15 * 60 * 1000;

export const CHAT_TYPING_SEND_THROTTLE_MS = 2500;
export const CHAT_TYPING_DISPLAY_EXPIRY_MS = 4000;

export const CHAT_RETRY_MAX_ATTEMPTS = 3;
export const CHAT_RETRY_BASE_MS = 1000;
export const CHAT_RETRY_JITTER_RATIO = 0.3;

export const CHAT_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour
export const CHAT_SIGNED_URL_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export const CHAT_READ_RECEIPT_DEBOUNCE_MS = 500;
export const CHAT_GROUPING_WINDOW_MS = 5 * 60 * 1000;

export const CHAT_DIAGNOSTICS_POLL_INTERVAL_MS = 3000;
export const CHAT_DIAGNOSTICS_SAMPLE_SIZE = 50;

export const CHAT_BUCKET_ID = "chat-attachments";

export const CHAT_CLOSED_STATUSES = [
  "Completed",
  "Cancelled",
  "Expired",
  "Disputed",
] as const;

export const CHAT_PRIVACY_STATEMENT =
  "Messages are stored on ProLink servers. Admins can read them only if a job is disputed.";
