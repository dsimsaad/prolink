import type { SupabaseClient } from "@supabase/supabase-js";

export const JOB_IMAGES_BUCKET_ID = "job-images";
export const JOB_MAX_IMAGES = 3;
export const JOB_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const JOB_IMAGE_MAX_SIDE_PX = 1600;
export const JOB_IMAGE_QUALITY = 0.82;
export const JOB_ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type JobImageMime = (typeof JOB_ALLOWED_IMAGE_TYPES)[number];

export interface JobImageMetadata {
  path: string;
  name: string;
  mime: JobImageMime;
  size: number;
  width: number;
  height: number;
}

export interface JobImageWithUrl extends JobImageMetadata {
  url: string;
}

export interface PendingJobImage {
  id: string;
  file: Blob;
  previewUrl: string;
  name: string;
  mime: JobImageMime;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
}

export function formatJobImageBytes(bytes: number): string {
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
 * <canvas> capped at 1600px on the longest side at quality 0.82.
 * Re-encoding through canvas also strips EXIF metadata such as GPS coordinates
 * before the file leaves the user's device.
 */
export async function prepareJobImage(file: File): Promise<PendingJobImage> {
  const allowed = JOB_ALLOWED_IMAGE_TYPES as readonly string[];
  if (!allowed.includes(file.type)) {
    throw new Error("Only JPEG, PNG, and WebP images are supported.");
  }

  if (file.size <= 0 || file.size > JOB_IMAGE_MAX_BYTES) {
    throw new Error("Each image must be 5 MB or smaller.");
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error("Image dimensions could not be read.");
  }

  const scale = Math.min(
    1,
    JOB_IMAGE_MAX_SIDE_PX / Math.max(srcWidth, srcHeight)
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

  const targetMime: JobImageMime =
    file.type === "image/png"
      ? "image/png"
      : file.type === "image/webp"
        ? "image/webp"
        : "image/jpeg";

  let compressedBlob = await canvasToBlob(
    canvas,
    targetMime,
    JOB_IMAGE_QUALITY
  );

  // If a PNG stays large after resize, re-encode as JPEG to keep uploads fast
  let finalMime: JobImageMime = targetMime;
  if (targetMime === "image/png" && compressedBlob.size > 1_200_000) {
    const jpegBlob = await canvasToBlob(
      canvas,
      "image/jpeg",
      JOB_IMAGE_QUALITY
    );
    if (jpegBlob.size < compressedBlob.size) {
      compressedBlob = jpegBlob;
      finalMime = "image/jpeg";
    }
  }

  if (compressedBlob.size > JOB_IMAGE_MAX_BYTES) {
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

export async function uploadJobImages(
  supabase: SupabaseClient,
  userId: string,
  pending: PendingJobImage[]
): Promise<JobImageMetadata[]> {
  if (pending.length === 0) return [];

  const results = await Promise.allSettled(
    pending.map(async (item): Promise<JobImageMetadata> => {
      const path = `${userId}/${crypto.randomUUID()}-${item.name}`;

      const { error } = await supabase.storage
        .from(JOB_IMAGES_BUCKET_ID)
        .upload(path, item.file, {
          contentType: item.mime,
          upsert: false,
        });

      if (error) {
        throw new Error(error.message || "Could not upload job image.");
      }

      return {
        path,
        name: item.name,
        mime: item.mime,
        size: item.compressedSize,
        width: item.width,
        height: item.height,
      };
    })
  );

  const uploaded: JobImageMetadata[] = [];
  let firstError: unknown = null;
  for (const res of results) {
    if (res.status === "fulfilled") {
      uploaded.push(res.value);
    } else if (firstError === null) {
      firstError = res.reason;
    }
  }

  if (firstError !== null) {
    await removeJobImagesBestEffort(
      supabase,
      uploaded.map((u) => u.path)
    );
    throw firstError instanceof Error
      ? firstError
      : new Error("Could not upload job image.");
  }

  return uploaded;
}

export async function removeJobImagesBestEffort(
  supabase: SupabaseClient,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(JOB_IMAGES_BUCKET_ID).remove(paths);
  } catch {
    // Best-effort cleanup only
  }
}

export function parseJobImagesColumn(raw: unknown): JobImageMetadata[] {
  if (!Array.isArray(raw)) return [];
  const allowed = JOB_ALLOWED_IMAGE_TYPES as readonly string[];
  const parsed: JobImageMetadata[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const path = typeof obj.path === "string" ? obj.path.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const mime = typeof obj.mime === "string" ? obj.mime.trim() : "";
    const size = Number(obj.size);
    const width = Number(obj.width);
    const height = Number(obj.height);

    if (
      !path ||
      path.includes("..") ||
      !name ||
      !allowed.includes(mime) ||
      !Number.isFinite(size) ||
      size < 1 ||
      size > JOB_IMAGE_MAX_BYTES ||
      !Number.isFinite(width) ||
      width < 1 ||
      !Number.isFinite(height) ||
      height < 1
    ) {
      continue;
    }

    parsed.push({
      path,
      name,
      mime: mime as JobImageMime,
      size: Math.round(size),
      width: Math.round(width),
      height: Math.round(height),
    });

    if (parsed.length >= JOB_MAX_IMAGES) break;
  }

  return parsed;
}

export async function signJobImages(
  supabase: SupabaseClient,
  images: JobImageMetadata[],
  ttlSeconds = 3600
): Promise<JobImageWithUrl[]> {
  if (images.length === 0) return [];

  const paths = images.map((img) => img.path);
  const { data, error } = await supabase.storage
    .from(JOB_IMAGES_BUCKET_ID)
    .createSignedUrls(paths, ttlSeconds);

  if (error || !Array.isArray(data)) {
    return [];
  }

  const urlMap = new Map<string, string>();
  for (const row of data) {
    if (row.path && row.signedUrl) {
      urlMap.set(row.path, row.signedUrl);
    }
  }

  const signed: JobImageWithUrl[] = [];
  for (const img of images) {
    const url = urlMap.get(img.path);
    if (url) {
      signed.push({ ...img, url });
    }
  }

  return signed;
}
