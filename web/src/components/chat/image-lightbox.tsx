"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import type { ChatAttachment } from "@/lib/chat/types";

interface ImageLightboxProps {
  open: boolean;
  items: { attachment: ChatAttachment; url: string }[];
  activeIndex: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}

export function ImageLightbox({
  open,
  items,
  activeIndex,
  onChangeIndex,
  onClose,
}: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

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
      onClose();
    };
    const handleClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (!open || items.length <= 1) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex((activeIndex - 1 + items.length) % items.length);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeIndex((activeIndex + 1) % items.length);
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
  }, [open, items.length, activeIndex, onChangeIndex, onClose]);

  const current = items[activeIndex] ?? null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Image attachment viewer"
      className="fixed inset-0 m-auto max-h-[92vh] w-[min(94vw,900px)] overflow-hidden rounded-[16px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-0 text-[var(--md-on-surface)] shadow-[var(--shadow-popover)]"
    >
      {current && (
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--md-outline-variant)] px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--md-on-surface)]">
                {current.attachment.name}
              </p>
              {items.length > 1 && (
                <p className="text-xs text-[var(--md-on-surface-variant)] tabular-nums">
                  {activeIndex + 1} of {items.length}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1">
              <a
                href={current.url}
                download={current.attachment.name}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Download image"
                className="chat-state-layer inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>

              <IconButton label="Close viewer" tooltip={false} onClick={onClose}>
                <X className="h-5 w-5" aria-hidden="true" />
              </IconButton>
            </div>
          </div>

          <div className="relative flex max-h-[75vh] min-h-[260px] items-center justify-center bg-[var(--md-surface-container)] p-4">
            {items.length > 1 && (
              <IconButton
                label="Previous image"
                variant="secondary"
                tooltip={false}
                onClick={() =>
                  onChangeIndex(
                    (activeIndex - 1 + items.length) % items.length
                  )
                }
                className="absolute left-3 z-10"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </IconButton>
            )}

            {/* Signed URL image rendered cleanly at native aspect ratio */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.url}
              alt={current.attachment.name}
              decoding="async"
              className="max-h-[68vh] max-w-full rounded-[12px] object-contain"
            />

            {items.length > 1 && (
              <IconButton
                label="Next image"
                variant="secondary"
                tooltip={false}
                onClick={() =>
                  onChangeIndex((activeIndex + 1) % items.length)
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
  );
}
