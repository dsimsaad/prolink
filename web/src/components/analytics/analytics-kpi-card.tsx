"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import type { StatAccent } from "@/components/ui/stat-card";

const KPI_ACCENT_STYLES: Record<
  StatAccent,
  {
    cardBorder: string;
    hoverBorder: string;
    valueText: string;
    labelText: string;
    iconBg: string;
    iconText: string;
  }
> = {
  emerald: {
    cardBorder: "border-[var(--brand-soft-border)]",
    hoverBorder: "hover:border-[var(--brand-highlight)]",
    valueText: "text-[var(--brand-deep)]",
    labelText: "text-[var(--brand)]",
    iconBg: "bg-[var(--brand-soft)]",
    iconText: "text-[var(--brand)]",
  },
  sky: {
    cardBorder: "border-[var(--secondary-border)]",
    hoverBorder: "hover:border-[var(--secondary)]",
    valueText: "text-[var(--secondary-ink)]",
    labelText: "text-[var(--secondary-ink)]",
    iconBg: "bg-[var(--secondary-soft)]",
    iconText: "text-[var(--secondary-ink)]",
  },
  amber: {
    cardBorder: "border-[var(--accent-border)]",
    hoverBorder: "hover:border-[var(--accent)]",
    valueText: "text-[var(--accent-badge-fg)]",
    labelText: "text-[var(--accent-ink)]",
    iconBg: "bg-[var(--accent-soft)]",
    iconText: "text-[var(--accent-badge-fg)]",
  },
  teal: {
    cardBorder: "border-[var(--success-border)]",
    hoverBorder: "hover:border-[var(--success)]",
    valueText: "text-[var(--tile-sage-fg)]",
    labelText: "text-[var(--success)]",
    iconBg: "bg-[var(--tile-sage-bg)]",
    iconText: "text-[var(--tile-sage-fg)]",
  },
  violet: {
    cardBorder: "border-[var(--brand-soft-border)]",
    hoverBorder: "hover:border-[var(--tile-sky-fg)]",
    valueText: "text-[var(--tile-sky-fg)]",
    labelText: "text-[var(--tile-sky-fg)]",
    iconBg: "bg-[var(--tile-sky-bg)]",
    iconText: "text-[var(--tile-sky-fg)]",
  },
  rose: {
    cardBorder: "border-[var(--danger-border)]",
    hoverBorder: "hover:border-[var(--danger)]",
    valueText: "text-[var(--danger-fg-hover)]",
    labelText: "text-[var(--danger)]",
    iconBg: "bg-[var(--danger-soft)]",
    iconText: "text-[var(--danger)]",
  },
};

function mapToneToAccent(
  tone?: "default" | "positive" | "amber",
  accent?: StatAccent
): StatAccent {
  if (accent) return accent;
  if (tone === "amber") return "amber";
  if (tone === "positive") return "teal";
  return "emerald";
}

export function AnalyticsSectionHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 sm:flex-row sm:items-end",
        className
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-4 w-1 shrink-0 rounded-full bg-[var(--secondary)]"
          />
          <h2 className="text-base font-semibold tracking-tight text-[var(--text)]">
            {title}
          </h2>
        </div>
        {subtitle && (
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/**
 * Modern ProLink KPI card matching the visual hierarchy, soft colored borders,
 * circular icon badge, elevation, and hover micro-interaction of StatCard.
 */
export function AnalyticsKpiCard({
  label,
  value,
  subtitle,
  icon,
  accent,
  tone,
  badge,
  delta,
  href,
  className,
}: {
  label: string;
  value: ReactNode;
  subtitle?: string;
  icon: ReactNode;
  accent?: StatAccent;
  tone?: "default" | "positive" | "amber";
  badge?: ReactNode;
  delta?: {
    text: string;
    direction: "up" | "down" | "neutral";
  };
  href?: string;
  className?: string;
}) {
  const resolvedAccent = mapToneToAccent(tone, accent);
  const theme = KPI_ACCENT_STYLES[resolvedAccent];

  const inner = (
    <div className="relative flex h-full items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <div
            className={cn(
              "text-[20px] sm:text-[22px] leading-snug font-bold tracking-tight tabular-nums",
              theme.valueText
            )}
          >
            {value}
          </div>
          {delta && (
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                delta.direction === "up"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : delta.direction === "down"
                    ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
              )}
            >
              {delta.text}
            </span>
          )}
          {badge}
        </div>

        <p className={cn("mt-0.5 text-[13px] leading-snug font-semibold", theme.labelText)}>
          {label}
        </p>

        {subtitle && (
          <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
            {subtitle}
          </p>
        )}
      </div>

      <span
        aria-hidden="true"
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
          theme.iconBg,
          theme.iconText
        )}
      >
        {icon}
      </span>
    </div>
  );

  const cardClasses = cn(
    "group relative block min-w-0 overflow-hidden rounded-[var(--radius-surface)] border bg-[var(--surface)] shadow-[0_6px_20px_-8px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]",
    theme.cardBorder,
    theme.hoverBorder,
    href &&
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
    className
  );

  if (href) {
    return (
      <Link href={href} className={cardClasses}>
        {inner}
      </Link>
    );
  }

  return <div className={cardClasses}>{inner}</div>;
}
