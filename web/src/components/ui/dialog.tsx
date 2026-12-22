"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { IconButton } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => {
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.tabIndex < 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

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
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const backdropPointerDownRef = useRef(false);
  const titleId = useId();
  const descId = useId();
  const { t } = useLanguage();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const currentCount = Number(document.body.dataset.prolinkDialogCount ?? "0");
    if (currentCount === 0) {
      document.body.dataset.prolinkDialogPrevOverflow =
        document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    document.body.dataset.prolinkDialogCount = String(currentCount + 1);

    const frameId = window.requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab") {
        const panel = panelRef.current;
        if (!panel) return;
        const active = document.activeElement as HTMLElement | null;
        if (active?.closest('[role="listbox"], [role="menu"]')) {
          return;
        }

        const focusables = getFocusableElements(panel);
        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus({ preventScroll: true });
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!active || !panel.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (active === first || active === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frameId);
      document.removeEventListener("keydown", handleKeyDown);

      const nextCount = Math.max(
        0,
        Number(document.body.dataset.prolinkDialogCount ?? "1") - 1
      );
      if (nextCount === 0) {
        document.body.style.overflow =
          document.body.dataset.prolinkDialogPrevOverflow ?? "";
        delete document.body.dataset.prolinkDialogCount;
        delete document.body.dataset.prolinkDialogPrevOverflow;
      } else {
        document.body.dataset.prolinkDialogCount = String(nextCount);
      }

      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus();
      }
      triggerRef.current = null;
    };
  }, [open]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const widthClass =
    maxWidth === "sm"
      ? "max-w-[400px]"
      : maxWidth === "lg"
        ? "max-w-[600px]"
        : "max-w-[480px]";

  const portalRoot =
    document.querySelector<HTMLElement>(".portal-root") ?? document.body;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      style={{
        background: "color-mix(in srgb, var(--ink) 45%, transparent)",
      }}
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropPointerDownRef.current) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "dash-popover-in flex max-h-[min(88vh,48rem)] w-full flex-col overflow-hidden rounded-[var(--radius-dialog)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-popover)] focus:outline-none",
          widthClass
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="!m-0 !text-base font-semibold text-[var(--text)]"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descId}
                className="mt-1 text-[13px] text-[var(--text-muted)]"
              >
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

        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    portalRoot
  );
}
