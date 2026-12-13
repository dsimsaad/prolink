"use client";

import { cn } from "@/components/ui/cn";
import { useLanguage } from "@/lib/i18n/LanguageContext";

type ChipTone = {
  bg: string;
  text: string;
  dot: string;
  defaultLabel?: string;
};

const STATUS_MAP: Record<string, ChipTone> = {
  // Jobs
  Draft: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
  },
  Open: {
    bg: "bg-[var(--info-soft)]",
    text: "text-[var(--info)]",
    dot: "bg-[var(--info)]",
  },
  "Offers received": {
    bg: "bg-[var(--info-soft)]",
    text: "text-[var(--info)]",
    dot: "bg-[var(--info)]",
  },
  Assigned: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--primary)]",
  },
  "In progress": {
    bg: "bg-[var(--warning-soft)]",
    text: "text-[var(--warning)]",
    dot: "bg-[var(--warning)]",
  },
  Completed: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
  },
  Cancelled: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
  },
  Expired: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
  },
  Disputed: {
    bg: "bg-[var(--danger-soft)]",
    text: "text-[var(--danger)]",
    dot: "bg-[var(--danger)]",
  },

  // Offers
  pending: {
    bg: "bg-[var(--info-soft)]",
    text: "text-[var(--info)]",
    dot: "bg-[var(--info)]",
    defaultLabel: "Pending",
  },
  accepted: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
    defaultLabel: "Accepted",
  },
  rejected: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "Rejected",
  },
  withdrawn: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "Withdrawn",
  },

  // Professional status
  approved: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
    defaultLabel: "Approved",
  },
  suspended: {
    bg: "bg-[var(--danger-soft)]",
    text: "text-[var(--danger)]",
    dot: "bg-[var(--danger)]",
    defaultLabel: "Suspended",
  },

  // Reports
  open: {
    bg: "bg-[var(--danger-soft)]",
    text: "text-[var(--danger)]",
    dot: "bg-[var(--danger)]",
    defaultLabel: "Open",
  },
  reviewing: {
    bg: "bg-[var(--warning-soft)]",
    text: "text-[var(--warning)]",
    dot: "bg-[var(--warning)]",
    defaultLabel: "Reviewing",
  },
  resolved: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
    defaultLabel: "Resolved",
  },
  confirmed: {
    bg: "bg-[var(--info-soft)]",
    text: "text-[var(--info)]",
    dot: "bg-[var(--info)]",
    defaultLabel: "Confirmed",
  },
  dismissed: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "Dismissed",
  },

  // Review queue kinds
  dispute: {
    bg: "bg-[var(--danger-soft)]",
    text: "text-[var(--danger)]",
    dot: "bg-[var(--danger)]",
    defaultLabel: "Dispute",
  },
  report: {
    bg: "bg-[var(--warning-soft)]",
    text: "text-[var(--warning)]",
    dot: "bg-[var(--warning)]",
    defaultLabel: "Report",
  },
  anomaly: {
    bg: "bg-[var(--warning-soft)]",
    text: "text-[var(--warning)]",
    dot: "bg-[var(--accent)]",
    defaultLabel: "Signal",
  },
  application: {
    bg: "bg-[var(--info-soft)]",
    text: "text-[var(--info)]",
    dot: "bg-[var(--info)]",
    defaultLabel: "Application",
  },

  // Account & catalog statuses
  active: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
    defaultLabel: "Active",
  },
  inactive: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "Inactive",
  },
  admin: {
    bg: "bg-[var(--primary-soft)]",
    text: "text-[var(--primary)]",
    dot: "bg-[var(--primary)]",
    defaultLabel: "Admin",
  },
  user: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "User",
  },
  available: {
    bg: "bg-[var(--success-soft)]",
    text: "text-[var(--success)]",
    dot: "bg-[var(--success)]",
    defaultLabel: "Available",
  },
  busy: {
    bg: "bg-[var(--warning-soft)]",
    text: "text-[var(--warning)]",
    dot: "bg-[var(--warning)]",
    defaultLabel: "Busy",
  },
  offline: {
    bg: "bg-[var(--neutral-soft)]",
    text: "text-[var(--neutral)]",
    dot: "bg-[var(--neutral)]",
    defaultLabel: "Offline",
  },
  direct: {
    bg: "bg-[var(--primary-soft)]",
    text: "text-[var(--primary)]",
    dot: "bg-[var(--primary)]",
    defaultLabel: "Direct request",
  },
};

const FALLBACK_TONE: ChipTone = {
  bg: "bg-[var(--neutral-soft)]",
  text: "text-[var(--neutral)]",
  dot: "bg-[var(--neutral)]",
};

export function StatusChip({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const { translateStatus } = useLanguage();
  const tone = STATUS_MAP[status] ?? FALLBACK_TONE;
  const translated = translateStatus(status);
  const text =
    label ??
    (translated !== status ? translated : tone.defaultLabel ?? status);

  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium",
        tone.bg,
        tone.text,
        className
      )}
    >
      <span
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)}
        aria-hidden="true"
      />
      <span>{text}</span>
    </span>
  );
}

export function UrgentMarker({ className }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--accent-text)]",
        className
      )}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
        aria-hidden="true"
      />
      <span>{t("common.urgent")}</span>
    </span>
  );
}
