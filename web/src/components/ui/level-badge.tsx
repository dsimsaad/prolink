"use client";

import {
  Award,
  CheckCircle2,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import {
  getLevelTier,
  getProfessionalLevelInfo,
  XP_REWARDS,
  type ProfessionalXpEvent,
} from "@/lib/levels/xp";
import { formatKarachiDate } from "@/lib/customer/format";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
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

export function ProfessionalLevelCard({
  xp,
  recentEvents = [],
  compact = false,
}: {
  xp: number;
  recentEvents?: ProfessionalXpEvent[];
  compact?: boolean;
}) {
  const { t, lang } = useLanguage();
  const info = getProfessionalLevelInfo(xp);
  const tierLabel = lang === "ur" ? info.tier.labelUr : info.tier.labelEn;

  return (
    <Card className="space-y-4">
      <CardHeader
        title={t("levels.cardTitle")}
        description={compact ? undefined : t("levels.cardDesc")}
        action={
          compact ? (
            <ButtonLink href="/pro/profile" variant="ghost" size="sm">
              {t("levels.viewProfile")}
            </ButtonLink>
          ) : (
            <LevelBadge xp={info.xp} level={info.level} showTier size="md" />
          )
        }
      />

      {/* Star Emblem + Progress Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent-border)]/60 bg-[var(--accent-soft)] shadow-xs">
          <Star
            className="h-11 w-11 drop-shadow-xs"
            style={{ fill: "var(--accent)", color: "var(--accent-ink)" }}
            aria-hidden="true"
          />
          <span className="absolute inset-0 flex items-center justify-center pt-0.5 text-sm font-extrabold tabular-nums text-[var(--surface-white)] drop-shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_40%,_transparent)]">
            {info.level}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[var(--text)]">
                {t("levels.levelNumber", { level: info.level })}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                  info.tier.badgeBg,
                  info.tier.badgeText,
                  info.tier.badgeBorder
                )}
              >
                <Award className="h-3 w-3" aria-hidden="true" />
                <span>{tierLabel}</span>
              </span>
            </div>

            <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              {info.xp} / {info.nextLevelXp} XP
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={info.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("levels.cardTitle")}
            className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                info.tier.barGradient
              )}
              style={{ width: `${Math.max(info.xp > 0 ? 6 : 2, info.progressPercent)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span className="tabular-nums">
              {t("levels.totalXp", { xp: info.xp })}
            </span>
            <span className="font-medium tabular-nums text-[var(--primary)]">
              {t("levels.xpToNext", {
                xp: info.xpNeededForNext,
                level: info.level + 1,
              })}
            </span>
          </div>
        </div>
      </div>

      {/* XP Rules Pills */}
      {!compact && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {t("levels.howItWorks")}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--success-border)] bg-[var(--success-soft)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("levels.rule.jobDone")}</span>
              </span>
              <span className="font-bold tabular-nums text-[var(--success)]">
                +{XP_REWARDS.JOB_COMPLETED} XP
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--surface-cream)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--warning)]">
                <ThumbsUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("levels.rule.goodReview")}</span>
              </span>
              <span className="font-bold tabular-nums text-[var(--accent-ink)]">
                +{XP_REWARDS.REVIEW_4_STAR}/+{XP_REWARDS.REVIEW_5_STAR} XP
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--danger-fg-hover)]">
                <ThumbsDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("levels.rule.badReview")}</span>
              </span>
              <span className="font-bold tabular-nums text-[var(--danger)]">
                {XP_REWARDS.REVIEW_1_STAR}/{XP_REWARDS.REVIEW_2_STAR} XP
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Recent XP Events */}
      {!compact && recentEvents.length > 0 && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {t("levels.recentActivity")}
          </p>
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg)]/50">
            {recentEvents.slice(0, 5).map((ev) => {
              const isPositive = ev.xp_delta > 0;
              const eventLabel =
                ev.event_type === "job_completed"
                  ? t("levels.event.jobCompleted")
                  : ev.event_type === "review_good"
                    ? t("levels.event.goodReview", { rating: ev.rating ?? 5 })
                    : t("levels.event.badReview", { rating: ev.rating ?? 1 });

              return (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--text)]">
                      {eventLabel}
                      {ev.job_title ? ` · ${ev.job_title}` : ""}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {formatKarachiDate(ev.created_at)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-bold tabular-nums",
                      isPositive
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : "bg-[var(--danger-soft)] text-[var(--danger)]"
                    )}
                  >
                    {isPositive ? `+${ev.xp_delta}` : ev.xp_delta} XP
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
