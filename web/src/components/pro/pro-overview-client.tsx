"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Compass } from "lucide-react";
import type {
  OpportunityJobRow,
  ProfessionalAssignedJobRow,
  ProfessionalOfferRow,
  ProfessionalProfileFullData,
} from "@/lib/pro/types";
import type { ProAnalyticsData } from "@/lib/analytics/types";
import {
  computeProOverviewAnalyticsForPeriod,
  type ProOverviewPeriod,
} from "@/lib/pro/analytics-compute";
import { formatNumberPk, formatPkrCompact } from "@/lib/analytics/format";

const ProAnalyticsSection = dynamic(
  () =>
    import("@/components/analytics/pro-analytics-section").then(
      (m) => m.ProAnalyticsSection
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="h-[320px] rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]"
      />
    ),
  }
);
import { formatPkr } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { SegmentedControl } from "@/components/ui/tabs";
import { DeferUntilVisible } from "@/components/ui/defer-until-visible";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function ProOverviewClient({
  profile,
  opportunities,
  offers,
  assignedJobs,
  analytics,
  nowIso,
}: {
  profile: ProfessionalProfileFullData;
  opportunities: OpportunityJobRow[];
  offers: ProfessionalOfferRow[];
  assignedJobs: ProfessionalAssignedJobRow[];
  analytics: ProAnalyticsData;
  nowIso?: string;
}) {
  const { t, pick, translateCategory } = useLanguage();
  const [period, setPeriod] = useState<ProOverviewPeriod>("monthly");

  const referenceNow = useMemo(
    () => (nowIso ? new Date(nowIso) : new Date()),
    [nowIso]
  );

  const periodAnalytics = useMemo(
    () =>
      computeProOverviewAnalyticsForPeriod({
        period,
        offers,
        assignedJobs,
        fallbackAnalytics: analytics,
        now: referenceNow,
      }),
    [period, offers, assignedJobs, analytics, referenceNow]
  );

  const {
    missingItems,
    completedChecklistSteps,
    totalChecklistSteps,
    attentionItems,
  } = useMemo(() => {
    const myCategorySet = new Set(profile.category_ids);
    const myAreaSet = new Set(profile.area_ids);

    const matched: OpportunityJobRow[] = [];
    for (const o of opportunities) {
      if (
        !o.my_offer &&
        (myCategorySet.size === 0 || myCategorySet.has(o.category_id)) &&
        (myAreaSet.size === 0 || myAreaSet.has(o.area_id))
      ) {
        matched.push(o);
      }
    }

    const readyToStart: Array<{
      id: string;
      title: string;
      status: string;
      statusLabel: string;
      reason: string;
      ctaLabel: string;
      href: string;
    }> = [];
    const inProgress: typeof readyToStart = [];

    for (const j of assignedJobs) {
      if (j.status === "Assigned") {
        readyToStart.push({
          id: `start-${j.id}`,
          title: j.title,
          status: "Assigned",
          statusLabel: t("pro.attention.readyToStart"),
          reason: t("pro.attention.acceptedReason", {
            name: j.customer_name,
            price: j.agreed_price
              ? t("pro.attention.acceptedPrice", {
                  price: formatPkr(j.agreed_price),
                })
              : "",
          }),
          ctaLabel: t("pro.attention.openJob"),
          href: `/pro/jobs/${j.id}`,
        });
      } else if (j.status === "In progress") {
        inProgress.push({
          id: `progress-${j.id}`,
          title: j.title,
          status: "In progress",
          statusLabel: j.professional_marked_done_at
            ? t("pro.attention.awaitingConfirmation")
            : t("status.In progress"),
          reason: j.professional_marked_done_at
            ? t("pro.attention.markedDoneReason")
            : t("pro.attention.underwayReason", {
                name: j.customer_name,
                area: j.area_name,
              }),
          ctaLabel: t("common.manage"),
          href: `/pro/jobs/${j.id}`,
        });
      }
    }

    const missing: string[] = [];
    if (!profile.gender) missing.push(t("gender.checklistItem"));
    if (profile.bio.trim().length < 30) missing.push(t("pro.checklist.bio"));
    if (profile.category_ids.length === 0) missing.push(t("pro.checklist.category"));
    if (profile.area_ids.length === 0) missing.push(t("pro.checklist.area"));
    if (!profile.base_location && profile.default_area_id === null) {
      missing.push(t("pro.checklist.location"));
    }
    if (!profile.phone.trim()) missing.push(t("pro.checklist.phone"));

    const totalSteps = 6;
    const matchItems = matched.slice(0, 3).map((opp) => ({
      id: `match-${opp.id}`,
      title: opp.title,
      status: "Open",
      statusLabel: t("pro.attention.newMatch"),
      reason: t("pro.attention.matchReason", {
        category: translateCategory(opp.category_name),
        area: opp.area_name,
      }),
      ctaLabel: t("common.view"),
      href: `/pro/opportunities/${opp.id}`,
    }));

    return {
      missingItems: missing,
      completedChecklistSteps: totalSteps - missing.length,
      totalChecklistSteps: totalSteps,
      attentionItems: [...readyToStart, ...inProgress, ...matchItems],
    };
  }, [profile, opportunities, assignedJobs, t, translateCategory]);

  const isFirstTimePro = offers.length === 0 && assignedJobs.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("pro.overview.title")}
        actions={
          <SegmentedControl
            ariaLabel={pick("Overview time period", "جائزے کی مدت")}
            value={period}
            onChange={setPeriod}
            options={[
              { key: "monthly", label: pick("Monthly", "ماہانہ") },
              { key: "yearly", label: pick("Yearly", "سالانہ") },
              { key: "lifetime", label: pick("Lifetime", "مجموعی") },
            ]}
          />
        }
        primaryAction={{
          label: t("pro.overview.browseOpportunities"),
          href: "/pro/opportunities",
          icon: <Compass className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      {missingItems.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1 space-y-2">
              <Progress
                value={completedChecklistSteps}
                max={totalChecklistSteps}
                label={t("pro.overview.profileCompleteness")}
              />
              <p className="text-[13px] text-[var(--text-muted)]">
                {t("pro.overview.remaining", {
                  items: missingItems.join(" · "),
                })}
              </p>
            </div>
            <ButtonLink href="/pro/profile" variant="secondary" size="sm">
              {t("pro.overview.completeProfile")}
            </ButtonLink>
          </div>
        </Card>
      )}

      <section
        aria-label={t("pro.overview.metricsLabel")}
        className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <StatCard
          label={pick("Revenue", "آمدنی")}
          value={formatPkrCompact(periodAnalytics.totalRevenuePkr)}
          href="/pro/performance"
          accent="emerald"
          mascotPose="confident"
        />
        <StatCard
          label={pick("Profit", "منافع")}
          value={formatPkrCompact(periodAnalytics.netProfitPkr)}
          href="/pro/performance"
          accent="amber"
          mascotPose="checklist"
        />
        <StatCard
          label={pick("Jobs completed", "مکمل کام")}
          value={formatNumberPk(periodAnalytics.completedJobs)}
          href="/pro/jobs?tab=completed"
          accent="teal"
          mascotPose="celebrate"
        />
        <StatCard
          label={t("pro.stat.activeJobs")}
          value={formatNumberPk(periodAnalytics.activeJobs)}
          href="/pro/jobs"
          accent="sky"
          mascotSprite="run"
        />
      </section>

      <Card>
        <CardHeader
          title={t("pro.needsAttention.title")}
          description={t("pro.needsAttention.desc")}
          action={
            <Link
              href="/pro/jobs"
              className="text-sm font-medium text-[var(--primary)] hover:underline"
            >
              {t("pro.needsAttention.allJobs")}
            </Link>
          }
        />

        {attentionItems.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6" />}
            title={t("pro.needsAttention.emptyTitle")}
            description={t("pro.needsAttention.emptyDesc")}
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {attentionItems.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={item.href}
                      className="truncate text-sm font-medium text-[var(--text)] hover:text-[var(--primary)]"
                    >
                      {item.title}
                    </Link>
                    <StatusChip status={item.status} label={item.statusLabel} />
                  </div>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {item.reason}
                  </p>
                </div>
                <ButtonLink
                  href={item.href}
                  variant="secondary"
                  size="sm"
                  className="self-start sm:self-auto"
                  icon={
                    <ArrowRight
                      className="rtl-flip h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  }
                >
                  {item.ctaLabel}
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isFirstTimePro && (
        <Card>
          <EmptyState
            icon={<Compass className="h-6 w-6" />}
            title={t("pro.firstTime.title")}
            description={t("pro.firstTime.desc")}
            action={
              <ButtonLink
                href="/pro/opportunities"
                icon={<Compass className="h-4 w-4" aria-hidden="true" />}
              >
                {t("pro.overview.browseOpportunities")}
              </ButtonLink>
            }
          />
        </Card>
      )}

      <DeferUntilVisible
        minHeight={320}
        rootMargin="220px 0px"
        idleFallbackMs={3000}
        fallback={
          <div
            aria-hidden="true"
            className="h-[320px] rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]"
          />
        }
      >
        <ProAnalyticsSection data={periodAnalytics} period={period} />
      </DeferUntilVisible>
    </div>
  );
}
