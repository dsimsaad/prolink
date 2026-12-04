"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function Drawer({
  open,
  onClose,
  title,
  children,
  visibleBelow = "sm",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  visibleBelow?: "sm" | "lg";
}) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;

    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(timer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      triggerRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex ${visibleBelow === "lg" ? "lg:hidden" : "sm:hidden"}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("nav.mainNavigation")}
    >
      <div
        className="fixed inset-0 bg-[var(--text)]/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between overflow-y-auto border-e border-[var(--border)] bg-[var(--sidebar-bg)] p-4 shadow-[var(--shadow-popover)]">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="min-w-0">{title}</div>
            <IconButton
              ref={closeBtnRef}
              label={t("nav.closeNavigation")}
              tooltip={false}
              onClick={onClose}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
