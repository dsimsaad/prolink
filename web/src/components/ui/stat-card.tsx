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
    cardBorder: "border-[#A7F3D0]",
    valueText: "text-[#065F46]",
    labelText: "text-[#047857]",
    iconBg: "bg-[#D1FAE5]",
    iconText: "text-[#065F46]",
    hoverBorder: "hover:border-[#34D399]",
    mascotGlow: "bg-[#ECFDF5]",
  },
  amber: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[#FDE68A]",
    valueText: "text-[#92400E]",
    labelText: "text-[#B45309]",
    iconBg: "bg-[#FEF3C7]",
    iconText: "text-[#92400E]",
    hoverBorder: "hover:border-[#FBBF24]",
    mascotGlow: "bg-[#FFFBEB]",
  },
  sky: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[#BAE6FD]",
    valueText: "text-[#075985]",
    labelText: "text-[#0369A1]",
    iconBg: "bg-[#E0F2FE]",
    iconText: "text-[#075985]",
    hoverBorder: "hover:border-[#38BDF8]",
    mascotGlow: "bg-[#F0F9FF]",
  },
  teal: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[#99F6E4]",
    valueText: "text-[#115E59]",
    labelText: "text-[#0F766E]",
    iconBg: "bg-[#CCFBF1]",
    iconText: "text-[#115E59]",
    hoverBorder: "hover:border-[#2DD4BF]",
    mascotGlow: "bg-[#F0FDFA]",
  },
  violet: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[#DDD6FE]",
    valueText: "text-[#5B21B6]",
    labelText: "text-[#6D28D9]",
    iconBg: "bg-[#EDE9FE]",
    iconText: "text-[#5B21B6]",
    hoverBorder: "hover:border-[#A78BFA]",
    mascotGlow: "bg-[#F5F3FF]",
  },
  rose: {
    cardBg: "bg-[var(--surface)]",
    cardBorder: "border-[#FECDD3]",
    valueText: "text-[#9F1239]",
    labelText: "text-[#BE123C]",
    iconBg: "bg-[#FFE4E6]",
    iconText: "text-[#9F1239]",
    hoverBorder: "hover:border-[#FB7185]",
    mascotGlow: "bg-[#FFF1F2]",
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

        <p className={cn("mt-2 text-sm font-semibold", theme.labelText)}>
          {label}
        </p>
      </div>

      {!hasMascot && icon && (
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-110",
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
              "absolute inset-1 rounded-full transition-transform duration-300 group-hover:scale-105",
              theme.mascotGlow
            )}
          />
          <div className="relative z-10 transition-transform duration-300 group-hover:-translate-y-1">
            {mascotSprite ? (
              <GeckoSprite
                mode={mascotSprite}
                size={74}
                showShadow={false}
                showDust={mascotSprite === "run"}
              />
            ) : (
              <GeckoMascot
                pose={mascotPose!}
                animation="breathe"
                size={70}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );

  const baseClass = cn(
    "group relative block overflow-hidden rounded-[var(--radius-surface)] border shadow-[0_6px_20px_-8px_rgba(12,42,27,0.08)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]",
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
