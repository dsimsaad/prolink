import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export type StatAccent =
  | "emerald"
  | "amber"
  | "sky"
  | "teal"
  | "violet"
  | "rose";

const STAT_ACCENT_STYLES: Record<
  StatAccent,
  { bar: string; iconBg: string; iconText: string; hoverBorder: string }
> = {
  emerald: {
    bar: "from-[#0F6B3E] to-[#2FAE60]",
    iconBg: "bg-[#E7F7EE]",
    iconText: "text-[#0F6B3E]",
    hoverBorder: "hover:border-[#0F6B3E]/40",
  },
  amber: {
    bar: "from-[#D97706] to-[#F59E0B]",
    iconBg: "bg-[#FEF3DB]",
    iconText: "text-[#B45309]",
    hoverBorder: "hover:border-[#D97706]/40",
  },
  sky: {
    bar: "from-[#0284C7] to-[#38BDF8]",
    iconBg: "bg-[#E6F4FE]",
    iconText: "text-[#0B5C8F]",
    hoverBorder: "hover:border-[#0284C7]/40",
  },
  teal: {
    bar: "from-[#0D9488] to-[#2DD4BF]",
    iconBg: "bg-[#E2F7F5]",
    iconText: "text-[#0E645E]",
    hoverBorder: "hover:border-[#0D9488]/40",
  },
  violet: {
    bar: "from-[#7C3AED] to-[#A78BFA]",
    iconBg: "bg-[#F1ECFE]",
    iconText: "text-[#5B35A5]",
    hoverBorder: "hover:border-[#7C3AED]/40",
  },
  rose: {
    bar: "from-[#E11D48] to-[#FB7185]",
    iconBg: "bg-[#FDECEF]",
    iconText: "text-[#A62646]",
    hoverBorder: "hover:border-[#E11D48]/40",
  },
};

function resolveAccent(label: string, accent?: StatAccent): StatAccent {
  if (accent) return accent;
  const lower = label.toLowerCase();
  if (/offer|pending|wait|review|dispute|report|queue|flag/.test(lower)) {
    return "amber";
  }
  if (/progress|message|user|response|average|rate/.test(lower)) {
    return "sky";
  }
  if (/complete|verif|earn|revenue|rating|done|resolved/.test(lower)) {
    return "teal";
  }
  if (/pro|categor|network|area|skill/.test(lower)) {
    return "violet";
  }
  if (/cancel|suspend|reject|decline|error|fail/.test(lower)) {
    return "rose";
  }
  return "emerald";
}

export interface StatCardProps {
  label: string;
  value: string | number;
  caption?: string;
  icon?: ReactNode;
  href?: string;
  accent?: StatAccent;
  delta?: {
    text: string;
    direction: "up" | "down" | "neutral";
  };
  className?: string;
}

export function StatCard({
  label,
  value,
  caption,
  icon,
  href,
  accent,
  delta,
  className,
}: StatCardProps) {
  const theme = STAT_ACCENT_STYLES[resolveAccent(label, accent)];

  const content = (
    <>
      <div
        aria-hidden="true"
        className={cn("h-1 w-full bg-gradient-to-r", theme.bar)}
      />
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2.5">
          <span className="text-[13px] font-medium text-[var(--text-muted)]">
            {label}
          </span>
          {icon && (
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-110",
                theme.iconBg,
                theme.iconText
              )}
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="text-[28px] leading-tight font-semibold tabular-nums text-[var(--text)]">
            {value}
          </span>
          {delta && (
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                delta.direction === "up"
                  ? "bg-[#DCFCE7] text-[#166534]"
                  : delta.direction === "down"
                    ? "bg-[#FEE2E2] text-[#B91C1C]"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
              )}
            >
              {delta.text}
            </span>
          )}
        </div>
        {caption && (
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">{caption}</p>
        )}
      </div>
    </>
  );

  const baseClass = cn(
    "group relative block overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[0_6px_20px_-8px_rgba(12,42,27,0.08)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]",
    theme.hoverBorder,
    href &&
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
    className
  );

  if (href) {
    return (
      <Link href={href} className={baseClass}>
        {content}
      </Link>
    );
  }

  return <div className={baseClass}>{content}</div>;
}
