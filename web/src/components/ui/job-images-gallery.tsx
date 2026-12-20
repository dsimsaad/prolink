"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Maximize2, X } from "lucide-react";
import type { JobImageWithUrl } from "@/lib/jobs/images";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { IconButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";

interface JobImagesGalleryProps {
  images: JobImageWithUrl[];
  title?: string;
  description?: string;
  embedded?: boolean;
}

export function JobImagesGallery({
  images,
  title,
  description,
  embedded = false,
}: JobImagesGalleryProps) {
  const { pick } = useLanguage();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const open = lightboxIndex !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      triggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      setLightboxIndex(null);
    };
    const handleClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        setLightboxIndex(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (lightboxIndex === null || images.length <= 1) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setLightboxIndex((lightboxIndex - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setLightboxIndex((lightboxIndex + 1) % images.length);
      }
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("click", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [lightboxIndex, images.length]);

  if (!images || images.length === 0) {
    return null;
  }

  const current =
    lightboxIndex !== null ? images[lightboxIndex] ?? null : null;

  const grid = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {images.map((img, idx) => (
        <button
          key={img.path}
          type="button"
          onClick={() => setLightboxIndex(idx)}
          className="group relative overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-muted)] text-start transition-colors hover:border-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          aria-label={pick(`View photo ${idx + 1}: ${img.name}`, `تصویر ${idx + 1} دیکھیں: ${img.name}`)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.url}
            alt={img.name}
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] w-full object-cover"
          />
          <span className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--text)] shadow-sm transition-colors group-hover:border-[var(--primary)] group-hover:text-[var(--primary)]">
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <>
      {embedded ? (
        grid
      ) : (
        <Card className="space-y-4">
          <CardHeader
            title={title ?? pick("Problem photos", "مسئلے کی تصاویر")}
            description={description}
          />
          {grid}
        </Card>
      )}

      <dialog
        ref={dialogRef}
        aria-label={pick("Job photo viewer", "تصویر دیکھنے والا")}
        className="fixed inset-0 m-auto max-h-[92vh] w-[min(94vw,900px)] overflow-hidden rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text)] shadow-[var(--shadow-popover)]"
      >
        {current && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[var(--text)]">
                  {current.name}
                </p>
                {images.length > 1 && lightboxIndex !== null && (
                  <p className="text-xs tabular-nums text-[var(--text-muted)]">
                    {lightboxIndex + 1} {pick("of", "از")} {images.length}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1">
                <a
                  href={current.url}
                  download={current.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={pick("Download photo", "تصویر ڈاؤن لوڈ کریں")}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </a>

                <IconButton
                  label={pick("Close viewer", "بند کریں")}
                  tooltip={false}
                  onClick={() => setLightboxIndex(null)}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </IconButton>
              </div>
            </div>

            <div className="relative flex max-h-[75vh] min-h-[260px] items-center justify-center bg-[var(--bg)] p-4">
              {images.length > 1 && lightboxIndex !== null && (
                <IconButton
                  label={pick("Previous photo", "پچھلی تصویر")}
                  variant="secondary"
                  tooltip={false}
                  onClick={() =>
                    setLightboxIndex(
                      (lightboxIndex - 1 + images.length) % images.length
                    )
                  }
                  className="absolute left-3 z-10"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </IconButton>
              )}

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={current.url}
                alt={current.name}
                decoding="async"
                className="max-h-[68vh] max-w-full rounded-[12px] object-contain"
              />

              {images.length > 1 && lightboxIndex !== null && (
                <IconButton
                  label={pick("Next photo", "اگلی تصویر")}
                  variant="secondary"
                  tooltip={false}
                  onClick={() =>
                    setLightboxIndex((lightboxIndex + 1) % images.length)
                  }
                  className="absolute right-3 z-10"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </IconButton>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
