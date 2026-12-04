"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { IconButton } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  maxWidth = "md",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: "sm" | "md" | "lg";
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();
  const { t } = useLanguage();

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

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("click", handleClick);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("click", handleClick);
    };
  }, [onClose]);

  const widthClass =
    maxWidth === "sm"
      ? "max-w-[400px]"
      : maxWidth === "lg"
        ? "max-w-[600px]"
        : "max-w-[480px]";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className={cn(
        "dash-popover-in fixed inset-0 m-auto max-h-[min(88vh,48rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-[var(--radius-dialog)] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text)] shadow-[var(--shadow-popover)]",
        widthClass
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-[var(--text)]">
            {title}
          </h2>
          {description && (
            <p id={descId} className="mt-1 text-[13px] text-[var(--text-muted)]">
              {description}
            </p>
          )}
        </div>
        <IconButton
          label={t("common.close")}
          tooltip={false}
          onClick={onClose}
          className="-me-1 -mt-1 shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>

      <div className="p-5">{children}</div>

      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
          {footer}
        </div>
      )}
    </dialog>
  );
}
