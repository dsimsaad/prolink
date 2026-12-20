import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CHAT_ALLOWED_AUDIO_TYPES,
  CHAT_ALLOWED_IMAGE_TYPES,
  CHAT_BUCKET_ID,
  CHAT_IMAGE_MAX_SIDE_PX,
  CHAT_IMAGE_QUALITY,
  CHAT_MAX_FILE_BYTES,
  CHAT_MAX_VOICE_SECONDS,
  CHAT_SIGNED_URL_REFRESH_BUFFER_MS,
  CHAT_SIGNED_URL_TTL_SECONDS,
} from "@/lib/chat/config";
import type {
  ChatAttachment,
  ChatAudioMime,
  ChatImageMime,
  ChatPendingAttachment,
} from "@/lib/chat/types";

export function isChatAudioMime(mime: string): mime is ChatAudioMime {
  const base = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return (CHAT_ALLOWED_AUDIO_TYPES as readonly string[]).includes(base);
}

export function formatVoiceDuration(seconds: number | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function sanitizeFilename(name: string, ext: string): string {
  const base = name.replace(/\.[^/.]+$/, "");
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${cleaned || "photo"}.${ext}`;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not compress image."));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

/**
 * Validates type and size, then resizes and re-encodes the image onto an HTML
 * <canvas> capped at 1600px on the longest side at quality 0.8.
 * Re-encoding through canvas also strips EXIF metadata such as GPS coordinates
 * before the file leaves the user's device.
 */
export async function prepareImageAttachment(
  file: File
): Promise<ChatPendingAttachment> {
  const allowed = CHAT_ALLOWED_IMAGE_TYPES as readonly string[];
  if (!allowed.includes(file.type)) {
    throw new Error("Only JPEG, PNG, and WebP images are supported.");
  }

  if (file.size <= 0 || file.size > CHAT_MAX_FILE_BYTES) {
    throw new Error("Images must be 5 MB or smaller.");
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error("Image dimensions could not be read.");
  }

  const scale = Math.min(
    1,
    CHAT_IMAGE_MAX_SIDE_PX / Math.max(srcWidth, srcHeight)
  );
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Image processing is unavailable in this browser.");
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const targetMime: ChatImageMime =
    file.type === "image/png"
      ? "image/png"
      : file.type === "image/webp"
        ? "image/webp"
        : "image/jpeg";

  let compressedBlob = await canvasToBlob(
    canvas,
    targetMime,
    CHAT_IMAGE_QUALITY
  );

  // If a PNG stays large after resize, re-encode as JPEG at 0.8 to keep bandwidth small
  let finalMime: ChatImageMime = targetMime;
  if (targetMime === "image/png" && compressedBlob.size > 1_200_000) {
    const jpegBlob = await canvasToBlob(
      canvas,
      "image/jpeg",
      CHAT_IMAGE_QUALITY
    );
    if (jpegBlob.size < compressedBlob.size) {
      compressedBlob = jpegBlob;
      finalMime = "image/jpeg";
    }
  }

  if (compressedBlob.size > CHAT_MAX_FILE_BYTES) {
    throw new Error("Compressed image is still larger than 5 MB.");
  }

  const ext =
    finalMime === "image/png"
      ? "png"
      : finalMime === "image/webp"
        ? "webp"
        : "jpg";

  return {
    id: crypto.randomUUID(),
    kind: "image",
    file: compressedBlob,
    previewUrl: URL.createObjectURL(compressedBlob),
    name: sanitizeFilename(file.name, ext),
    mime: finalMime,
    originalSize: file.size,
    compressedSize: compressedBlob.size,
    width: targetWidth,
    height: targetHeight,
  };
}

function normalizeAudioMime(rawType: string): ChatAudioMime {
  const base = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/webm") return "audio/webm";
  if (base === "audio/ogg") return "audio/ogg";
  if (base === "audio/mp4" || base === "audio/x-m4a" || base === "audio/aac") {
    return "audio/mp4";
  }
  if (base === "audio/mpeg" || base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/wav" || base === "audio/x-wav") return "audio/wav";
  return "audio/webm";
}

function audioExtensionForMime(mime: ChatAudioMime): string {
  if (mime === "audio/ogg") return "ogg";
  if (mime === "audio/mp4") return "m4a";
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/wav") return "wav";
  return "webm";
}

export function prepareVoiceAttachment(
  blob: Blob,
  durationSeconds: number
): ChatPendingAttachment {
  if (blob.size <= 0 || blob.size > CHAT_MAX_FILE_BYTES) {
    throw new Error("Voice messages must be 5 MB or smaller.");
  }

  const normalizedMime = normalizeAudioMime(blob.type);
  const clampedDuration = Math.max(
    1,
    Math.min(CHAT_MAX_VOICE_SECONDS, Math.round(durationSeconds))
  );
  const ext = audioExtensionForMime(normalizedMime);
  const cleanBlob =
    blob.type === normalizedMime ? blob : blob.slice(0, blob.size, normalizedMime);

  return {
    id: crypto.randomUUID(),
    kind: "audio",
    file: cleanBlob,
    previewUrl: URL.createObjectURL(cleanBlob),
    name: `voice-message-${Date.now()}.${ext}`,
    mime: normalizedMime,
    originalSize: cleanBlob.size,
    compressedSize: cleanBlob.size,
    durationSeconds: clampedDuration,
  };
}

export async function uploadChatAttachments(
  supabase: SupabaseClient,
  conversationId: string,
  clientId: string,
  pending: ChatPendingAttachment[]
): Promise<ChatAttachment[]> {
  if (pending.length === 0) return [];

  const results = await Promise.allSettled(
    pending.map(async (item, i): Promise<ChatAttachment> => {
      const path = `${conversationId}/${clientId}/${i + 1}-${item.name}`;

      const { error } = await supabase.storage
        .from(CHAT_BUCKET_ID)
        .upload(path, item.file, {
          contentType: item.mime,
          upsert: true,
        });

      if (error) {
        throw new Error(error.message || "Could not upload attachment.");
      }

      if (item.kind === "audio") {
        return {
          path,
          name: item.name,
          mime: item.mime,
          size: item.compressedSize,
          ...(typeof item.durationSeconds === "number"
            ? { duration_seconds: item.durationSeconds }
            : {}),
        };
      }

      return {
        path,
        name: item.name,
        mime: item.mime,
        size: item.compressedSize,
        width: item.width ?? 800,
        height: item.height ?? 600,
      };
    })
  );

  const uploaded: ChatAttachment[] = [];
  let firstError: unknown = null;
  for (const res of results) {
    if (res.status === "fulfilled") {
      uploaded.push(res.value);
    } else if (firstError === null) {
      firstError = res.reason;
    }
  }

  if (firstError !== null) {
    await removeChatAttachmentsBestEffort(
      supabase,
      uploaded.map((u) => u.path)
    );
    throw firstError instanceof Error
      ? firstError
      : new Error("Could not upload attachment.");
  }

  return uploaded;
}

export async function removeChatAttachmentsBestEffort(
  supabase: SupabaseClient,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(CHAT_BUCKET_ID).remove(paths);
  } catch {
    // Best-effort cleanup only
  }
}

interface SignedCacheEntry {
  url: string;
  expiresAtMs: number;
}

const signedUrlCache = new Map<string, SignedCacheEntry>();

export function getCachedSignedUrl(path: string): string | null {
  const entry = signedUrlCache.get(path);
  if (!entry) return null;
  if (Date.now() + CHAT_SIGNED_URL_REFRESH_BUFFER_MS >= entry.expiresAtMs) {
    return null;
  }
  return entry.url;
}

export async function resolveSignedAttachmentUrls(
  supabase: SupabaseClient,
  paths: string[]
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(new Set(paths)).filter(Boolean);
  const resolved: Record<string, string> = {};
  const missing: string[] = [];

  for (const path of uniquePaths) {
    const cached = getCachedSignedUrl(path);
    if (cached) {
      resolved[path] = cached;
    } else {
      missing.push(path);
    }
  }

  if (missing.length === 0) {
    return resolved;
  }

  const { data, error } = await supabase.storage
    .from(CHAT_BUCKET_ID)
    .createSignedUrls(missing, CHAT_SIGNED_URL_TTL_SECONDS);

  if (!error && Array.isArray(data)) {
    const expiresAtMs = Date.now() + CHAT_SIGNED_URL_TTL_SECONDS * 1000;
    for (const row of data) {
      if (row.path && row.signedUrl) {
        signedUrlCache.set(row.path, {
          url: row.signedUrl,
          expiresAtMs,
        });
        resolved[row.path] = row.signedUrl;
      }
    }
  }

  return resolved;
}
