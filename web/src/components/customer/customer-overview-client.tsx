"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Plus,
  Search,
} from "lucide-react";
import type { CustomerJobRow } from "@/lib/customer/types";

interface CustomerRecentEvent {
  id: string;
  job_id: string;
  job_title: string;
  to_status: string;
  note: string | null;
  at: string;
}
import { formatKarachiDateTime } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { useCustomerProfileGate } from "@/components/customer/use-customer-profile-gate";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function CustomerOverviewClient({
  jobs,
  recentEvents,
}: {
  jobs: CustomerJobRow[];
  recentEvents: CustomerRecentEvent[];
}) {
  const { t, pick } = useLanguage();
  const { navigateToPostJob } = useCustomerProfileGate();

  const {
    activeJobsCount,
    offersWaitingCount,
    inProgressCount,
    completedCount,
    attentionItems,
  } = useMemo(() => {
    let active = 0;
    let offersWaiting = 0;
    let inProgress = 0;
    let completed = 0;

    const markedDone: Array<{
      id: string;
      title: string;
      status: string;
      statusLabel: string;
      reason: string;
      ctaLabel: string;
      href: string;
    }> = [];
    const offersPending: typeof markedDone = [];
    const underway: typeof markedDone = [];
    const reviewPending: typeof markedDone = [];
    const drafts: typeof markedDone = [];

    for (const j of jobs) {
      if (
        j.status === "Open" ||
        j.status === "Offers received" ||
        j.status === "Assigned" ||
        j.status === "In progress"
      ) {
        active += 1;
      }
      if (j.status === "Open" || j.status === "Offers received") {
        offersWaiting += j.pending_offer_count;
        if (j.pending_offer_count > 0) {
          offersPending.push({
            id: `offers-${j.id}`,
            title: j.title,
            status: j.status,
            statusLabel:
              j.pending_offer_count === 1
                ? t("customer.attention.offerSingular")
                : t("customer.attention.offerPlural", {
                    count: j.pending_offer_count,
                  }),
            reason: t("customer.attention.offersReason"),
            ctaLabel: t("common.review"),
            href: `/dashboard/jobs/${j.id}`,
          });
        }
      }
      if (j.status === "Assigned" || j.status === "In progress") {
        inProgress += 1;
      }
      if (j.status === "In progress") {
        if (j.professional_marked_done_at) {
          markedDone.push({
            id: `marked-done-${j.id}`,
            title: j.title,
            status: "In progress",
            statusLabel: t("customer.attention.markedDone"),
            reason: t("customer.attention.markedDoneReason"),
            ctaLabel: t("common.confirm"),
            href: `/dashboard/jobs/${j.id}`,
          });
        } else {
          underway.push({
            id: `progress-${j.id}`,
            title: j.title,
            status: j.status,
            statusLabel: t("status.In progress"),
            reason: t("customer.attention.inProgressReason"),
            ctaLabel: t("common.open"),
            href: `/dashboard/jobs/${j.id}`,
          });
        }
      } else if (j.status === "Completed") {
        completed += 1;
        if (!j.has_review) {
          reviewPending.push({
            id: `review-${j.id}`,
            title: j.title,
            status: j.status,
            statusLabel: t("customer.attention.reviewPending"),
            reason: t("customer.attention.reviewReason"),
            ctaLabel: t("common.review"),
            href: `/dashboard/jobs/${j.id}`,
          });
        }
      } else if (j.status === "Draft") {
        drafts.push({
          id: `draft-${j.id}`,
          title: j.title,
          status: j.status,
          statusLabel: t("status.Draft"),
          reason: t("customer.attention.draftReason"),
          ctaLabel: t("common.edit"),
          href: `/dashboard/jobs/${j.id}/edit`,
        });
      }
    }

    return {
      activeJobsCount: active,
      offersWaitingCount: offersWaiting,
      inProgressCount: inProgress,
      completedCount: completed,
      attentionItems: [
        ...markedDone,
        ...offersPending,
        ...underway,
        ...reviewPending,
        ...drafts,
      ],
    };
  }, [jobs, t]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("customer.overview.title")}
        secondaryAction={{
          label: t("customer.overview.findProfessionals"),
          href: "/dashboard/professionals",
          icon: <Search className="h-4 w-4" aria-hidden="true" />,
        }}
        primaryAction={{
          label: t("customer.overview.postJob"),
          onClick: navigateToPostJob,
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <section
        aria-label={t("customer.overview.metricsLabel")}
        className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <StatCard
          label={t("customer.stat.activeJobs")}
          value={activeJobsCount}
          caption={t("customer.stat.activeJobsCaption")}
          href="/dashboard/jobs?tab=open"
          accent="emerald"
          mascotSprite="wave"
        />
        <StatCard
          label={t("customer.stat.offersWaiting")}
          value={offersWaitingCount}
          caption={t("customer.stat.offersWaitingCaption")}
          href="/dashboard/jobs?tab=offers"
          accent="amber"
          mascotPose="thinking"
        />
        <StatCard
          label={t("customer.stat.inProgress")}
          value={inProgressCount}
          caption={t("customer.stat.inProgressCaption")}
          href="/dashboard/jobs?tab=in_progress"
          accent="sky"
          mascotSprite="run"
        />
        <StatCard
          label={t("customer.stat.completed")}
          value={completedCount}
          caption={t("customer.stat.completedCaption")}
          href="/dashboard/jobs?tab=completed"
          accent="teal"
          mascotPose="celebrate"
        />
      </section>

      {jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase className="h-6 w-6" />}
            title={t("customer.empty.noJobsTitle")}
            description={t("customer.empty.noJobsDesc")}
            action={
              <Button
                onClick={navigateToPostJob}
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                {t("customer.overview.postJob")}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="flex flex-col lg:col-span-7">
            <CardHeader
              title={t("customer.needsAttention.title")}
              action={
                <Link
                  href="/dashboard/jobs"
                  className="group inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] transition-colors hover:text-[var(--primary-hover)]"
                >
                  <span>{t("customer.needsAttention.allJobs")}</span>
                  <ArrowRight
                    className="rtl-flip h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1 rtl:group-hover:-translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              }
            />

            {attentionItems.length === 0 ? (
              <div className="flex flex-1 flex-col justify-center">
                <EmptyState
                  icon={<CheckCircle2 className="h-6 w-6" />}
                  title={t("customer.needsAttention.emptyTitle")}
                  description={t("customer.needsAttention.emptyDesc")}
                />
              </div>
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
                        <StatusChip
                          status={item.status}
                          label={item.statusLabel}
                        />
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

          <Card className="flex flex-col lg:col-span-5">
            <CardHeader
              title={t("customer.recentActivity.title")}
              action={
                <Link
                  href="/dashboard/activity"
                  className="group inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] transition-colors hover:text-[var(--primary-hover)]"
                >
                  <span>{pick("All activities", "تمام سرگرمیاں")}</span>
                  <ArrowRight
                    className="rtl-flip h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1 rtl:group-hover:-translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              }
            />

            {recentEvents.length === 0 ? (
              <div className="flex flex-1 flex-col justify-center">
                <EmptyState
                  icon={<Clock className="h-6 w-6" />}
                  title={t("customer.recentActivity.emptyTitle")}
                  description={t("customer.recentActivity.emptyDesc")}
                />
              </div>
            ) : (
              <div className="pt-4">
                <Timeline
                  items={recentEvents.slice(0, 5).map((ev) => ({
                    id: ev.id,
                    title: ev.job_title,
                    badge: <StatusChip status={ev.to_status} />,
                    note: ev.note,
                    timestamp: formatKarachiDateTime(ev.at),
                  }))}
                />
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
