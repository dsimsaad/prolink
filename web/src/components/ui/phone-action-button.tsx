"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Phone } from "lucide-react";
import { formatPakistaniPhoneDisplay } from "@/lib/customer/format";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { cn } from "@/components/ui/cn";
import { useToast } from "@/components/ui/toast";

interface PhoneActionButtonProps {
  phone: string;
  label?: string;
  className?: string;
}

export function PhoneActionButton({
  phone,
  label,
  className,
}: PhoneActionButtonProps) {
  const { toast } = useToast();
  const { pick } = useLanguage();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const displayPhone = formatPakistaniPhoneDisplay(phone);
  const resolvedLabel = label ?? pick("Call phone", "فون کال کریں");

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(displayPhone);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
      toast({
        title: pick("Phone number copied", "فون نمبر کاپی ہو گیا"),
        tone: "success",
      });
    } catch {
      toast({
        title: pick("Could not copy number", "نمبر کاپی نہیں ہو سکا"),
        tone: "error",
      });
    }
  }

  return (
    <div
      className={cn(
        "flex w-full items-stretch overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_3px_color-mix(in_srgb,_var(--ink)_7%,_transparent)] transition-colors hover:border-[var(--brand-soft-border)]",
        className
      )}
    >
      <a
        href={`tel:${phone}`}
        className="flex min-h-[48px] flex-1 items-center gap-3 px-3.5 py-2 text-start transition-colors hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary)]"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
          <Phone className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-medium leading-tight text-[var(--text-muted)]">
            {resolvedLabel}
          </span>
          <span className="block truncate text-sm font-semibold tabular-nums tracking-tight text-[var(--text)]">
            {displayPhone}
          </span>
        </span>
      </a>

      <span className="my-2 w-px self-stretch bg-[var(--border)]" aria-hidden="true" />

      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={pick("Copy phone number", "فون نمبر کاپی کریں")}
        title={pick("Copy phone number", "فون نمبر کاپی کریں")}
        className="flex min-h-[48px] w-12 shrink-0 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-tint)] hover:text-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary)]"
      >
        {copied ? (
          <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
