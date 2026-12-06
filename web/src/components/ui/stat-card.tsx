import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import {
  GeckoMascot,
  GeckoSprite,
  type MascotPose,
  type SpriteMode,
} from "@/components/ui/gecko-mascot";

export type StatAccent =
  | "emerald"
  | "amber"
  | "sky"
  | "teal"
  | "violet"
  | "rose";

const STAT_ACCENT_STYLES: Record<
  StatAccent,
  {
    cardBg: string;
    cardBorder: string;
    valueText: string;
    labelText: string;
    iconBg: string;
    iconText: string;
    hoverBorder: string;
    mascotGlow: string;
  }
> = {
  emerald: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--brand-soft-border)]",
    valueText: "text-[var(--brand-deep)]",
    labelText: "text-[var(--brand)]",
    iconBg: "bg-[var(--brand-soft)]",
    iconText: "text-[var(--brand)]",
    hoverBorder: "hover:border-[var(--brand-highlight)]",
    mascotGlow: "bg-[var(--surface-tint)]",
  },
  sky: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--secondary-border)]",
    valueText: "text-[var(--secondary-ink)]",
    labelText: "text-[var(--secondary-ink)]",
    iconBg: "bg-[var(--secondary-soft)]",
    iconText: "text-[var(--secondary-ink)]",
    hoverBorder: "hover:border-[var(--secondary)]",
    mascotGlow: "bg-[var(--surface-blush)]",
  },
  amber: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--accent-border)]",
    valueText: "text-[var(--accent-badge-fg)]",
    labelText: "text-[var(--accent-ink)]",
    iconBg: "bg-[var(--accent-soft)]",
    iconText: "text-[var(--accent-badge-fg)]",
    hoverBorder: "hover:border-[var(--accent)]",
    mascotGlow: "bg-[var(--surface-cream)]",
  },
  teal: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--success-border)]",
    valueText: "text-[var(--tile-sage-fg)]",
    labelText: "text-[var(--success)]",
    iconBg: "bg-[var(--tile-sage-bg)]",
    iconText: "text-[var(--tile-sage-fg)]",
    hoverBorder: "hover:border-[var(--success)]",
    mascotGlow: "bg-[var(--success-soft)]",
  },
  violet: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--brand-soft-border)]",
    valueText: "text-[var(--tile-sky-fg)]",
    labelText: "text-[var(--tile-sky-fg)]",
    iconBg: "bg-[var(--tile-sky-bg)]",
    iconText: "text-[var(--tile-sky-fg)]",
    hoverBorder: "hover:border-[var(--tile-sky-fg)]",
    mascotGlow: "bg-[var(--tile-sky-bg)]",
  },
  rose: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[var(--danger-border)]",
    valueText: "text-[var(--danger-fg-hover)]",
    labelText: "text-[var(--danger)]",
    iconBg: "bg-[var(--danger-soft)]",
    iconText: "text-[var(--danger)]",
    hoverBorder: "hover:border-[var(--danger)]",
    mascotGlow: "bg-[var(--danger-soft)]",
  },
};

function resolveAccent(label: string, accent?: StatAccent): StatAccent {
  if (accent) return accent;
  const lower = label.toLowerCase();
  if (/offer|pending|wait|review|dispute|report|queue|flag|پیشکش|زیرِ التواء|زیرِ انتظار|تنازع|رپورٹ|ریویو/.test(lower)) {
    return "amber";
  }
  if (/progress|message|user|response|average|rate|جاری|پیغام|صارف|شرح|اوسط/.test(lower)) {
    return "sky";
  }
  if (/complete|verif|earn|revenue|rating|done|resolved|مکمل|تصدیق|آمدنی|ریٹنگ/.test(lower)) {
    return "teal";
  }
  if (/pro|categor|network|area|skill|کیٹیگری|نیٹ ورک|علاق|مہارت/.test(lower)) {
    return "violet";
  }
  if (/cancel|suspend|reject|decline|error|fail|منسوخ|معطل|مسترد/.test(lower)) {
    return "rose";
  }
  return "emerald";
}

export interface StatCardProps {
  label: string;
  value: string | number;
  caption?: string;
  icon?: ReactNode;
  mascotPose?: MascotPose;
  mascotSprite?: SpriteMode;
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
  icon,
  mascotPose,
  mascotSprite,
  href,
  accent,
  delta,
  className,
}: StatCardProps) {
  const theme = STAT_ACCENT_STYLES[resolveAccent(label, accent)];
  const hasMascot = Boolean(mascotPose || mascotSprite);

  const content = (
    <div className="relative flex h-full items-center justify-between gap-3 p-5 sm:p-6">
      <div className="relative z-10 min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span
            className={cn(
              "text-[40px] sm:text-[42px] leading-none font-bold tracking-tight tabular-nums",
              theme.valueText
            )}
          >
            {value}
          </span>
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
        </div>

        <p className={cn("mt-2 text-sm font-semibold", theme.labelText)}>
          {label}
        </p>
      </div>

      {!hasMascot && icon && (
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
            theme.iconBg,
            theme.iconText
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}

      {hasMascot && (
        <div
          aria-hidden="true"
          className="relative flex h-[78px] w-[78px] shrink-0 items-center justify-center"
        >
          <span
            className={cn(
              "absolute inset-1 rounded-full",
              theme.mascotGlow
            )}
          />
          <div className="relative z-10">
            {mascotSprite ? (
              <GeckoSprite mode={mascotSprite} size={70} />
            ) : (
              <GeckoMascot pose={mascotPose!} size={70} />
            )}
          </div>
        </div>
      )}
    </div>
  );

  const baseClass = cn(
    "group relative block overflow-hidden rounded-[var(--radius-surface)] border shadow-[0_6px_20px_-8px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]",
    theme.cardBg,
    theme.cardBorder,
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
