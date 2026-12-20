"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import {
  formatJobImageBytes,
  JOB_MAX_IMAGES,
  prepareJobImage,
  type JobImageWithUrl,
  type PendingJobImage,
} from "@/lib/jobs/images";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { cn } from "@/components/ui/cn";
import { InlineAlert } from "@/components/ui/inline-alert";

interface JobImagesUploaderProps {
  existingImages: JobImageWithUrl[];
  pendingImages: PendingJobImage[];
  onChangeExisting: (next: JobImageWithUrl[]) => void;
  onChangePending: (next: PendingJobImage[]) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function JobImagesUploader({
  existingImages,
  pendingImages,
  onChangeExisting,
  onChangePending,
  disabled = false,
  compact = false,
}: JobImagesUploaderProps) {
  const { pick } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalCount = existingImages.length + pendingImages.length;
  const remainingSlots = Math.max(0, JOB_MAX_IMAGES - totalCount);

  async function processFiles(fileList: FileList | File[]) {
    if (disabled || processing) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setErrorMsg(null);

    if (remainingSlots <= 0) {
      setErrorMsg(
        pick(
          `You can attach up to ${JOB_MAX_IMAGES} images per job.`,
          `آپ فی کام زیادہ سے زیادہ ${JOB_MAX_IMAGES} تصاویر منسلک کر سکتے ہیں۔`
        )
      );
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    const rejectedCount = files.length - accepted.length;

    setProcessing(true);
    const prepared: PendingJobImage[] = [];
    const errors: string[] = [];

    for (const file of accepted) {
      try {
        const item = await prepareJobImage(file);
        prepared.push(item);
      } catch (err) {
        errors.push(
          err instanceof Error
            ? `${file.name}: ${err.message}`
            : `${file.name}: Could not process image.`
        );
      }
    }

    setProcessing(false);

    if (prepared.length > 0) {
      onChangePending([...pendingImages, ...prepared]);
    }

    if (errors.length > 0) {
      setErrorMsg(errors[0]);
    } else if (rejectedCount > 0) {
      setErrorMsg(
        pick(
          `Only ${JOB_MAX_IMAGES} images are allowed per job. Extra files were skipped.`,
          `فی کام صرف ${JOB_MAX_IMAGES} تصاویر کی اجازت ہے۔ اضافی فائلیں چھوڑ دی گئیں۔`
        )
      );
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      void processFiles(e.target.files);
    }
    e.target.value = "";
  }

  function handleDrop(e: DragEvent<HTMLButtonElement>) {
    e.preventDefault();
    setDragging(false);
    if (disabled || processing) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  }

  function handleRemoveExisting(path: string) {
    if (disabled) return;
    setErrorMsg(null);
    onChangeExisting(existingImages.filter((img) => img.path !== path));
  }

  function handleRemovePending(id: string) {
    if (disabled) return;
    setErrorMsg(null);
    const target = pendingImages.find((img) => img.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }
    onChangePending(pendingImages.filter((img) => img.id !== id));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--text)]">
          {totalCount} / {JOB_MAX_IMAGES}
        </span>
      </div>

      {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}

      {(existingImages.length > 0 || pendingImages.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {existingImages.map((img) => (
            <div
              key={img.path}
              className="group relative overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={img.name}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded-full bg-[var(--ink)]/75 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--surface-white)]">
                {formatJobImageBytes(img.size)}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleRemoveExisting(img.path)}
                aria-label={pick(`Remove ${img.name}`, `${img.name} ہٹائیں`)}
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition-colors hover:border-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--surface-white)] disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}

          {pendingImages.map((img) => (
            <div
              key={img.id}
              className="group relative overflow-hidden rounded-[12px] border border-[var(--brand-soft-border)] bg-[var(--surface-tint)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.previewUrl}
                alt={img.name}
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded-full bg-[var(--ink)]/75 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--surface-white)]">
                {formatJobImageBytes(img.compressedSize)}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleRemovePending(img.id)}
                aria-label={pick(`Remove ${img.name}`, `${img.name} ہٹائیں`)}
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition-colors hover:border-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--surface-white)] disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {totalCount < JOB_MAX_IMAGES && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={disabled || processing}
            onChange={handleFileInputChange}
            className="sr-only"
          />

          <button
            type="button"
            disabled={disabled || processing}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled && !processing) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1.5 rounded-[14px] border border-dashed text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50",
              compact ? "px-4 py-4" : "px-5 py-6",
              dragging
                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                : "border-[var(--border-strong)] bg-[var(--surface-tint)]/60 text-[var(--text)] hover:border-[var(--primary)] hover:bg-[var(--surface-tint)]"
            )}
          >
            {processing ? (
              <Loader2
                className="h-5 w-5 animate-spin text-[var(--primary)]"
                aria-hidden="true"
              />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">
                <ImagePlus className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
            <span className="text-sm font-semibold text-[var(--text)]">
              {processing
                ? pick("Preparing photos...", "تصاویر تیار ہو رہی ہیں...")
                : pick(
                    `Add photos (up to ${JOB_MAX_IMAGES})`,
                    `تصاویر شامل کریں (زیادہ سے زیادہ ${JOB_MAX_IMAGES})`
                  )}
            </span>
          </button>
        </>
      )}
    </div>
  );
}
