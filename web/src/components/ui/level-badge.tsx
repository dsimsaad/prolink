"use client";

import { Star } from "lucide-react";
import {
  getLevelTier,
  getProfessionalLevelInfo,
} from "@/lib/levels/xp";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { cn } from "@/components/ui/cn";

export function LevelBadge({
  xp,
  level: levelOverride,
  showTier = false,
  size = "sm",
  className,
}: {
  xp?: number;
  level?: number;
  showTier?: boolean;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const { t, lang } = useLanguage();
  const info = getProfessionalLevelInfo(xp ?? 0);
  const displayLevel = levelOverride && levelOverride > 0 ? levelOverride : info.level;
  const tier = getLevelTier(displayLevel);
  const tierLabel = lang === "ur" ? tier.labelUr : tier.labelEn;

  const sizeClasses =
    size === "xs"
      ? "px-2 py-0.5 text-[11px] gap-1"
      : size === "md"
        ? "px-3 py-1 text-xs gap-1.5"
        : "px-2.5 py-0.5 text-[11px] gap-1";

  const iconSize = size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";

  return (
    <span
      title={`${t("levels.levelNumber", { level: displayLevel })} · ${tierLabel}${
        typeof xp === "number" ? ` (${xp} XP)` : ""
      }`}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border font-semibold tabular-nums shadow-2xs",
        sizeClasses,
        tier.badgeBg,
        tier.badgeText,
        tier.badgeBorder,
        className
      )}
    >
      <Star
        className={cn(iconSize, "shrink-0")}
        style={{ fill: tier.starFill, color: tier.starFill }}
        aria-hidden="true"
      />
      <span>{t("levels.short", { level: displayLevel })}</span>
      {showTier && <span className="font-medium opacity-85">· {tierLabel}</span>}
    </span>
  );
}
