"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  FileText,
  Lock,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import {
  buildProfessionalChallenges,
  getProfessionalLevelInfo,
  LEVEL_RANK_MILESTONES,
  PROFESSIONAL_CHALLENGES,
  type ChallengeCategory,
  type ProfessionalChallengeMetrics,
} from "@/lib/levels/xp";
import {
  claimProfessionalChallengeClient,
  readLocalClaimedChallenges,
  recordProfessionalLoginDayClient,
} from "@/lib/levels/challenges-client";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { useToast } from "@/components/ui/toast";
import { useXpStarAnimation } from "@/components/ui/xp-star-popup";

type ChallengeFilter = "all" | ChallengeCategory;

function challengeIcon(category: ChallengeCategory) {
  switch (category) {
    case "logins":
      return CalendarCheck;
    case "jobs":
      return Briefcase;
    case "reviews":
      return Star;
    case "offers":
      return FileText;
  }
}

function challengeIconStyle(category: ChallengeCategory) {
  switch (category) {
    case "logins":
      return "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]";
    case "jobs":
      return "bg-[var(--success-soft)] text-[var(--success)]";
    case "reviews":
      return "bg-[var(--warning-soft)] text-[var(--accent-ink)]";
    case "offers":
      return "bg-[var(--brand-soft)] text-[var(--brand-deep)]";
  }
}

export function ProLevelClient({
  userId,
  initialXp,
  xpFromDb,
  initialMetrics,
  initialClaimedChallengeIds,
}: {
  userId: string;
  initialXp: number;
  xpFromDb: boolean;
  initialMetrics: ProfessionalChallengeMetrics;
  initialClaimedChallengeIds: string[];
}) {
  const router = useRouter();
  const { t, lang } = useLanguage();
  const { toast } = useToast();
  const triggerXpAnimation = useXpStarAnimation();

  const [xp, setXp] = useState(initialXp);
  const [loginDays, setLoginDays] = useState(initialMetrics.loginDays);
  const [claimedIds, setClaimedIds] = useState<string[]>(
    initialClaimedChallengeIds
  );
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ChallengeFilter>("all");

  // Record today's login day and merge any local fallback claims
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const localClaimed = readLocalClaimedChallenges(userId);
      if (localClaimed.length > 0) {
        const merged = Array.from(
          new Set([...initialClaimedChallengeIds, ...localClaimed])
        );
        setClaimedIds(merged);
        if (!xpFromDb) {
          const localOnlyXp = localClaimed
            .filter((id) => !initialClaimedChallengeIds.includes(id))
            .reduce((sum, id) => {
              const def = PROFESSIONAL_CHALLENGES.find((c) => c.id === id);
              return sum + (def?.xpReward ?? 0);
            }, 0);
          if (localOnlyXp > 0) {
            setXp(initialXp + localOnlyXp);
          }
        }
      }
    }, 0);

    void recordProfessionalLoginDayClient(userId).then((count) => {
      if (active && count > 0) {
        setLoginDays((prev) => Math.max(prev, count));
      }
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [userId, initialClaimedChallengeIds, initialXp, xpFromDb]);

  const metrics: ProfessionalChallengeMetrics = useMemo(
    () => ({
      ...initialMetrics,
      loginDays,
    }),
    [initialMetrics, loginDays]
  );

  const levelInfo = useMemo(() => getProfessionalLevelInfo(xp), [xp]);
  const tierLabel =
    lang === "ur" ? levelInfo.tier.labelUr : levelInfo.tier.labelEn;

  const claimedSet = useMemo(() => new Set(claimedIds), [claimedIds]);
  const challenges = useMemo(
    () => buildProfessionalChallenges(metrics, claimedSet),
    [metrics, claimedSet]
  );

  const visibleChallenges = useMemo(() => {
    const filtered =
      activeTab === "all"
        ? challenges
        : challenges.filter((c) => c.category === activeTab);
    // Sort claimable first, then in-progress (highest % first), then completed
    return [...filtered].sort((a, b) => {
      if (a.canClaim !== b.canClaim) return a.canClaim ? -1 : 1;
      if (a.isClaimed !== b.isClaimed) return a.isClaimed ? 1 : -1;
      return b.progressPercent - a.progressPercent;
    });
  }, [challenges, activeTab]);

  const unlockedBadgesCount = LEVEL_RANK_MILESTONES.filter(
    (m) => levelInfo.level >= m.minLevel
  ).length;
  const completedChallengesCount = challenges.filter((c) => c.isClaimed).length;

  async function handleClaimChallenge(challengeId: string) {
    if (claimingId) return;
    const target = challenges.find((c) => c.id === challengeId);
    if (!target || !target.canClaim) return;

    setClaimingId(challengeId);
    try {
      const result = await claimProfessionalChallengeClient({
        userId,
        challengeId,
        currentXp: xp,
      });

      setClaimedIds((prev) =>
        prev.includes(challengeId) ? prev : [...prev, challengeId]
      );
      setXp(result.xpAfter);

      if (result.claimed && result.xpDelta > 0) {
        triggerXpAnimation({
          eventKey: `challenge:${challengeId}:${userId}`,
          eventType: "challenge_completed",
          xpDelta: result.xpDelta,
          xpAfter: result.xpAfter,
          levelBefore: result.levelBefore,
          levelAfter: result.levelAfter,
          jobTitle: lang === "ur" ? target.titleUr : target.titleEn,
        });
      }
      router.refresh();
    } catch (err) {
      toast({
        tone: "error",
        title: "Could not claim challenge reward",
        description:
          err instanceof Error ? err.message : "Please try again in a moment.",
      });
    } finally {
      setClaimingId(null);
    }
  }

  const tabs: { key: ChallengeFilter; label: string }[] = [
    { key: "all", label: t("levels.challengesTab.all") },
    { key: "logins", label: t("levels.challengesTab.logins") },
    { key: "jobs", label: t("levels.challengesTab.jobs") },
    { key: "reviews", label: t("levels.challengesTab.reviews") },
    { key: "offers", label: t("levels.challengesTab.offers") },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Current Level & XP Progress Summary */}
      <section className="rounded-[var(--radius-dialog)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {/* Star Level Emblem */}
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)]">
            <Star
              className="h-16 w-16"
              style={{ fill: "var(--accent)", color: "var(--accent)" }}
              aria-hidden="true"
            />
            <span className="absolute inset-0 flex items-center justify-center pt-1 text-xl font-extrabold tabular-nums text-[var(--ink)]">
              {levelInfo.level}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                    {t("levels.levelNumber", { level: levelInfo.level })}
                  </h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--secondary-border)] bg-[var(--secondary-soft)] px-3 py-0.5 text-xs font-semibold text-[var(--secondary-ink)]">
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tierLabel}</span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-1 w-8 rounded-full bg-[var(--brand)]" />
                  <span className="h-1 w-4 rounded-full bg-[var(--secondary)]" />
                  <span className="h-1 w-1.5 rounded-full bg-[var(--accent)]" />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--text)]">
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 tabular-nums">
                  <Trophy className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  <span>
                    {t("levels.badgesCount", {
                      unlocked: unlockedBadgesCount,
                      total: LEVEL_RANK_MILESTONES.length,
                    })}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--secondary-border)] bg-[var(--secondary-soft)] px-2.5 py-1 tabular-nums text-[var(--secondary-ink)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t("levels.challengesCount", {
                      done: completedChallengesCount,
                      total: challenges.length,
                    })}
                  </span>
                </span>
              </div>
            </div>

            {/* XP Progress Bar */}
            <div className="space-y-1.5">
              <div
                role="progressbar"
                aria-valuenow={levelInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("levels.proLevel")}
                className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--secondary)] transition-all duration-500"
                  style={{
                    width: `${Math.max(levelInfo.xp > 0 ? 5 : 2, levelInfo.progressPercent)}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-semibold tabular-nums text-[var(--text)]">
                  {levelInfo.xp} / {levelInfo.nextLevelXp} XP
                </span>
                <span className="font-medium tabular-nums text-[var(--secondary-ink)]">
                  {t("levels.xpToNext", {
                    xp: levelInfo.xpNeededForNext,
                    level: levelInfo.level + 1,
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Rank Badges Grid */}
      <Card className="space-y-4">
        <CardHeader
          title={t("levels.badgesTitle")}
          description={t("levels.badgesDesc")}
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LEVEL_RANK_MILESTONES.map((milestone) => {
            const unlocked = levelInfo.level >= milestone.minLevel;
            const isCurrent = levelInfo.tier.key === milestone.tier.key;
            const title =
              lang === "ur" ? milestone.tier.labelUr : milestone.tier.labelEn;
            const desc = lang === "ur" ? milestone.descUr : milestone.descEn;

            return (
              <div
                key={milestone.tier.key}
                className={cn(
                  "flex items-center gap-3.5 rounded-2xl border p-3.5 transition-colors",
                  isCurrent
                    ? "border-[var(--accent)] bg-[var(--surface-cream)] ring-2 ring-[var(--accent)]/20"
                    : unlocked
                      ? "border-[var(--border)] bg-[var(--surface)]"
                      : "border-dashed border-[var(--border)] bg-[var(--surface-muted)]/40 opacity-75"
                )}
              >
                <div
                  className={cn(
                    "relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border",
                    unlocked
                      ? `${milestone.tier.badgeBg} ${milestone.tier.badgeBorder}`
                      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"
                  )}
                >
                  {unlocked ? (
                    <Star
                      className="h-6 w-6"
                      style={{
                        fill: milestone.tier.starFill,
                        color: milestone.tier.starFill,
                      }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Lock className="h-5 w-5 opacity-60" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-[var(--text)]">
                      {title}
                    </p>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        isCurrent
                          ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                          : unlocked
                            ? "bg-[var(--success-soft)] text-[var(--success)]"
                            : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                      )}
                    >
                      {isCurrent
                        ? t("levels.badgeCurrent")
                        : unlocked
                          ? t("levels.badgeUnlocked")
                          : t("levels.badgeLocked", {
                              level: milestone.minLevel,
                            })}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-muted)]">
                    {desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Challenges Section */}
      <Card className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <CardHeader
            title={t("levels.challengesTitle")}
            description={t("levels.challengesDesc")}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => {
              const selected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                    selected
                      ? "bg-[var(--brand)] text-[var(--surface-white)]"
                      : "bg-[var(--surface-muted)] text-[var(--text-muted)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {visibleChallenges.map((challenge) => {
            const Icon = challengeIcon(challenge.category);
            const title =
              lang === "ur" ? challenge.titleUr : challenge.titleEn;
            const desc = lang === "ur" ? challenge.descUr : challenge.descEn;
            const unit = lang === "ur" ? challenge.unitUr : challenge.unitEn;

            return (
              <div
                key={challenge.id}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors",
                  challenge.canClaim
                    ? "border-[var(--accent)] bg-[var(--surface-cream)] ring-1 ring-[var(--accent)]/25"
                    : challenge.isClaimed
                      ? "border-[var(--brand-soft-border)] bg-[var(--surface-tint)]/60"
                      : "border-[var(--border)] bg-[var(--surface)]"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                        challengeIconStyle(challenge.category)
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-[var(--text)]">
                        {title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {desc}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--warning-soft)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--warning)]">
                    <Star
                      className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span>+{challenge.xpReward} XP</span>
                  </span>
                </div>

                {/* Progress bar + Status / Claim */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium tabular-nums text-[var(--text)]">
                      {challenge.current} / {challenge.target} {unit}
                    </span>

                    {challenge.canClaim ? (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={claimingId === challenge.id}
                        disabled={claimingId !== null}
                        onClick={() => void handleClaimChallenge(challenge.id)}
                      >
                        {claimingId === challenge.id
                          ? t("levels.claiming")
                          : t("levels.claimXp", { xp: challenge.xpReward })}
                      </Button>
                    ) : challenge.isClaimed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t("levels.claimed")}</span>
                      </span>
                    ) : (
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {challenge.progressPercent}%
                      </span>
                    )}
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500",
                        challenge.isClaimed
                          ? "bg-[var(--success)]"
                          : challenge.canClaim
                            ? "bg-[var(--accent)]"
                            : "bg-[var(--brand)]"
                      )}
                      style={{
                        width: `${Math.max(challenge.current > 0 ? 6 : 0, challenge.progressPercent)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
