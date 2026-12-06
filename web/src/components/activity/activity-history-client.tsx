"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  BadgeCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  History,
  Repeat,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  X,
  XCircle,
} from "lucide-react";
import { formatKarachiDateTime, formatPkr } from "@/lib/customer/format";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/en";
import type {
  ActivityDateGroup,
  ActivityDateRange,
  ActivityFilterKey,
  ActivityHistoryItem,
  ActivityKind,
  ActivityPortal,
} from "@/lib/activity/types";
import {
  buildActivityCsv,
  computeActivitySummary,
  getActivityDateGroup,
  getExportFilename,
  matchesDateRange,
} from "@/lib/activity/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { Pagination } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/form-controls";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { SegmentedControl, Tabs, type TabItem } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

const PAGE_SIZE = 25;

const CUSTOMER_FILTER_KEYS: ActivityFilterKey[] = [
  "all",
  "jobs",
  "cancellations",
  "disputes",
  "reviews",
];

const PRO_FILTER_KEYS: ActivityFilterKey[] = [
  "all",
  "jobs",
  "offers",
  "cancellations",
  "disputes",
  "reviews",
];

const GROUP_ORDER: ActivityDateGroup[] = [
  "today",
  "yesterday",
  "this_week",
  "older",
];

const KIND_LABEL_KEYS: Record<ActivityKind, TranslationKey> = {
  job_created: "activity.kind.job_created",
  job_status_changed: "activity.kind.job_status_changed",
  job_completed: "activity.kind.job_completed",
  job_cancelled: "activity.kind.job_cancelled",
  job_disputed: "activity.kind.job_disputed",
  dispute_resolved: "activity.kind.dispute_resolved",
  offer_submitted: "activity.kind.offer_submitted",
  offer_received: "activity.kind.offer_received",
  offer_accepted: "activity.kind.offer_accepted",
  offer_rejected: "activity.kind.offer_rejected",
  offer_withdrawn: "activity.kind.offer_withdrawn",
  counter_offer: "activity.kind.counter_offer",
  review_submitted: "activity.kind.review_submitted",
  review_received: "activity.kind.review_received",
};

const GROUP_LABEL_KEYS: Record<ActivityDateGroup, TranslationKey> = {
  today: "activity.group.today",
  yesterday: "activity.group.yesterday",
  this_week: "activity.group.thisWeek",
  older: "activity.group.older",
};

const FILTER_LABEL_KEYS: Record<ActivityFilterKey, TranslationKey> = {
  all: "activity.filter.all",
  jobs: "activity.filter.jobs",
  offers: "activity.filter.offers",
  cancellations: "activity.filter.cancellations",
  disputes: "activity.filter.disputes",
  reviews: "activity.filter.reviews",
};

const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const BOILERPLATE_NOTE_PATTERNS: RegExp[] = [
  /^accepted offer/i,
  /^offer accepted/i,
  /^job (posted|published|created|saved as draft|started|completed|cancelled|marked)/i,
  /^direct (job )?request/i,
  /^customer (confirmed|posted|published|cancelled|accepted)/i,
  /^professional (started|marked|accepted|declined|submitted)/i,
  /^work (started|marked|completed)/i,
  /^cancelled by (customer|professional|admin|system)\.?$/i,
  /^status changed/i,
];

function getUsefulActivityNote(item: ActivityHistoryItem): string | null {
  const raw = item.note?.trim();
  if (!raw) return null;
  if (UUID_PATTERN.test(raw)) return null;
  if (BOILERPLATE_NOTE_PATTERNS.some((pattern) => pattern.test(raw))) {
    return null;
  }
  return raw;
}

function getActivityVisual(item: ActivityHistoryItem): {
  icon: typeof Briefcase;
  nodeClass: string;
  noteBorderClass: string;
} {
  switch (item.kind) {
    case "job_completed":
      return {
        icon: CheckCircle2,
        nodeClass: "bg-[var(--success-soft)] text-[var(--brand-deep)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--brand-highlight)] text-[var(--brand-deep)]",
      };
    case "job_cancelled":
      return {
        icon: XCircle,
        nodeClass: "bg-[var(--danger-soft)] text-[var(--danger-fg-hover)] ring-[var(--danger-border)]",
        noteBorderClass: "border-[var(--danger-border)] text-[var(--danger-fg-hover)]",
      };
    case "job_disputed":
      return {
        icon: AlertTriangle,
        nodeClass: "bg-[var(--danger-soft)] text-[var(--danger)] ring-[var(--danger-border)]",
        noteBorderClass: "border-[var(--danger-border)] text-[var(--danger-fg-hover)]",
      };
    case "dispute_resolved":
      return {
        icon: ShieldCheck,
        nodeClass: "bg-[var(--brand-soft)] text-[var(--brand-deep)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--brand-highlight)] text-[var(--brand-deep)]",
      };
    case "job_created":
      return {
        icon: Briefcase,
        nodeClass: "bg-[var(--brand-soft)] text-[var(--brand)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--border-strong)] text-[var(--text-muted)]",
      };
    case "offer_accepted":
      return {
        icon: BadgeCheck,
        nodeClass: "bg-[var(--success-soft)] text-[var(--brand-deep)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--brand-highlight)] text-[var(--text-muted)]",
      };
    case "counter_offer":
      return {
        icon: Repeat,
        nodeClass: "bg-[var(--warning-soft)] text-[var(--warning)] ring-[var(--accent-border)]",
        noteBorderClass: "border-[var(--accent-border)] text-[var(--warning)]",
      };
    case "offer_submitted":
    case "offer_received":
    case "offer_rejected":
    case "offer_withdrawn":
      return {
        icon: FileText,
        nodeClass: "bg-[var(--warning-soft)] text-[var(--warning)] ring-[var(--accent-border)]",
        noteBorderClass: "border-[var(--border-strong)] text-[var(--text-muted)]",
      };
    case "review_submitted":
    case "review_received":
      return {
        icon: Star,
        nodeClass: "bg-[var(--brand-soft)] text-[var(--brand-deep)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--brand-soft-border)] text-[var(--brand-deep)]",
      };
    default:
      return {
        icon: ArrowRightLeft,
        nodeClass: "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)] ring-[var(--brand-soft-border)]",
        noteBorderClass: "border-[var(--border-strong)] text-[var(--text-muted)]",
      };
  }
}

export function ActivityHistoryClient({
  portal,
  items,
}: {
  portal: ActivityPortal;
  items: ActivityHistoryItem[];
}) {
  const { t, translateCategory } = useLanguage();
  const { toast } = useToast();

  const [activeFilter, setActiveFilter] = useState<ActivityFilterKey>("all");
  const [dateRange, setDateRange] = useState<ActivityDateRange>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const rangeItems = useMemo(() => {
    const now = new Date();
    return items.filter((item) => matchesDateRange(item.occurredAt, dateRange, now));
  }, [items, dateRange]);

  const summary = useMemo(
    () => computeActivitySummary(rangeItems, portal),
    [rangeItems, portal]
  );

  const filterKeys =
    portal === "professional" ? PRO_FILTER_KEYS : CUSTOMER_FILTER_KEYS;

  const tabItems: TabItem<ActivityFilterKey>[] = useMemo(() => {
    const counts: Record<ActivityFilterKey, number> = {
      all: rangeItems.length,
      jobs: 0,
      offers: 0,
      cancellations: 0,
      disputes: 0,
      reviews: 0,
    };
    for (const item of rangeItems) {
      counts[item.category] += 1;
    }
    return filterKeys.map((key) => ({
      key,
      label: t(FILTER_LABEL_KEYS[key]),
      count: counts[key],
    }));
  }, [rangeItems, filterKeys, t]);

  const resolveEventLabel = useCallback(
    (item: ActivityHistoryItem): string => {
      return t(KIND_LABEL_KEYS[item.kind]);
    },
    [t]
  );

  const resolveActorLabel = useCallback(
    (item: ActivityHistoryItem): string => {
      switch (item.actorRole) {
        case "you":
          return t("activity.actor.you");
        case "admin":
          return t("activity.actor.admin");
        case "professional":
          return item.actorName
            ? `${t("activity.actor.professional")}: ${item.actorName}`
            : t("activity.actor.professional");
        case "customer":
          return item.actorName
            ? `${t("activity.actor.customer")}: ${item.actorName}`
            : t("activity.actor.customer");
        default:
          return t("activity.actor.system");
      }
    },
    [t]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rangeItems.filter((item) => {
      if (activeFilter !== "all" && item.category !== activeFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.jobTitle,
        item.categoryName ?? "",
        item.areaName ?? "",
        item.note ?? "",
        item.fromStatus ?? "",
        item.toStatus ?? "",
        item.counterpartName ?? "",
        item.actorName ?? "",
        resolveEventLabel(item),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rangeItems, activeFilter, searchQuery, resolveEventLabel]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const groupedPageItems = useMemo(() => {
    const now = new Date();
    const groups: Record<ActivityDateGroup, ActivityHistoryItem[]> = {
      today: [],
      yesterday: [],
      this_week: [],
      older: [],
    };
    for (const item of paginatedItems) {
      const group = getActivityDateGroup(item.occurredAt, now);
      groups[group].push(item);
    }
    return GROUP_ORDER.filter((key) => groups[key].length > 0).map((key) => ({
      key,
      label: t(GROUP_LABEL_KEYS[key]),
      items: groups[key],
    }));
  }, [paginatedItems, t]);

  const hasActiveFilters =
    activeFilter !== "all" ||
    dateRange !== "all" ||
    searchQuery.trim().length > 0;

  function handleResetFilters() {
    setActiveFilter("all");
    setDateRange("all");
    setSearchQuery("");
    setPage(1);
  }

  function handleExportCsv() {
    if (filteredItems.length === 0) return;
    const csv = buildActivityCsv(
      filteredItems,
      resolveEventLabel,
      resolveActorLabel
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = getExportFilename(portal);
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    toast({
      tone: "success",
      title: t("activity.export.successTitle"),
      description: t("activity.export.successDesc", {
        count: filteredItems.length,
      }),
    });
  }

  const offersDelta =
    portal === "professional" && summary.offersAccepted > 0
      ? {
          text: t("activity.stat.acceptedDelta", {
            count: summary.offersAccepted,
          }),
          direction: "up" as const,
        }
      : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity history"
        titleKey="activity.title"
        description={
          portal === "customer"
            ? t("activity.description.customer")
            : t("activity.description.professional")
        }
        primaryAction={{
          label: t("activity.export.button"),
          icon: <Download className="h-4 w-4 shrink-0" aria-hidden="true" />,
          onClick: handleExportCsv,
          disabled: filteredItems.length === 0,
        }}
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("activity.stat.total")}
          value={summary.total}
          accent="emerald"
          icon={<History className="h-5 w-5" />}
        />
        <StatCard
          label={t("activity.stat.completed")}
          value={summary.completed}
          accent="teal"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label={t("activity.stat.cancelled")}
          value={summary.cancelled}
          accent="rose"
          icon={<XCircle className="h-5 w-5" />}
        />
        {portal === "professional" ? (
          <StatCard
            label={t("activity.stat.offersSent")}
            value={summary.offersCount}
            accent="amber"
            delta={offersDelta}
            icon={<FileText className="h-5 w-5" />}
          />
        ) : (
          <StatCard
            label={t("activity.stat.jobsPosted")}
            value={summary.jobsPosted}
            accent="sky"
            icon={<Briefcase className="h-5 w-5" />}
          />
        )}
      </div>

      {/* Filters & Search Card */}
      <Card className="space-y-4">
        <Tabs
          items={tabItems}
          value={activeFilter}
          accent="coral"
          onChange={(next) => {
            setActiveFilter(next);
            setPage(1);
          }}
          ariaLabel={t("activity.filter.ariaLabel")}
        />

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t("activity.search.placeholder")}
              aria-label={t("activity.search.placeholder")}
              className="ps-10 pe-9"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setPage(1);
                }}
                aria-label={t("activity.search.clear")}
                className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <Calendar
                className="hidden h-4 w-4 text-[var(--text-muted)] sm:block"
                aria-hidden="true"
              />
              <SegmentedControl<ActivityDateRange>
                ariaLabel={t("activity.range.ariaLabel")}
                value={dateRange}
                onChange={(next) => {
                  setDateRange(next);
                  setPage(1);
                }}
                options={[
                  { key: "7d", label: t("activity.range.7d") },
                  { key: "30d", label: t("activity.range.30d") },
                  { key: "all", label: t("activity.range.all") },
                ]}
              />
            </div>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {t("activity.filter.reset")}
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-muted)]">
          <span>
            {t("activity.showingCount", {
              shown: filteredItems.length,
              total: items.length,
            })}
          </span>
          {filteredItems.length > 0 && (
            <span className="tabular-nums">
              {t("activity.timezoneHint")}
            </span>
          )}
        </div>
      </Card>

      {/* Date-grouped Timeline */}
      {items.length === 0 ? (
        <Card>
          <EmptyState
            mascotPose="checklist"
            title={t("activity.empty.title")}
            description={
              portal === "customer"
                ? t("activity.empty.customerDesc")
                : t("activity.empty.proDesc")
            }
            action={
              <ButtonLink
                href={
                  portal === "customer"
                    ? "/dashboard/jobs/new"
                    : "/pro/opportunities"
                }
                variant="primary"
              >
                {portal === "customer"
                  ? t("activity.empty.customerCta")
                  : t("activity.empty.proCta")}
              </ButtonLink>
            }
          />
        </Card>
      ) : filteredItems.length === 0 ? (
        <Card>
          <EmptyState
            mascotPose="search"
            title={t("activity.emptyFiltered.title")}
            description={t("activity.emptyFiltered.desc")}
            action={
              <Button
                variant="secondary"
                onClick={handleResetFilters}
                icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
              >
                {t("activity.filter.reset")}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groupedPageItems.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`activity-group-${group.key}`}
              className="space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <h2
                  id={`activity-group-${group.key}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-0.5 text-xs font-semibold tracking-wide text-[var(--text)] shadow-2xs"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>{group.label}</span>
                  <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                    {group.items.length}
                  </span>
                </h2>
                <div
                  className="h-px flex-1 bg-[var(--border)]"
                  aria-hidden="true"
                />
              </div>

              <Card padding="none" className="p-3 sm:p-4">
                <ol className="relative ms-3 space-y-2.5 border-s-2 border-[var(--border)] ps-5">
                  {group.items.map((item) => {
                    const visual = getActivityVisual(item);
                    const Icon = visual.icon;
                    const eventTitle = resolveEventLabel(item);
                    const usefulNote = getUsefulActivityNote(item);
                    const showActor =
                      item.actorRole !== "you" && item.actorRole !== "system";
                    const compactActor = showActor
                      ? item.actorName || resolveActorLabel(item)
                      : null;

                    return (
                      <li key={item.id} className="relative">
                        {/* Timeline Node Icon */}
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -start-[33px] top-2.5 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-[var(--surface)]",
                            visual.nodeClass
                          )}
                        >
                          <Icon className="h-3 w-3" strokeWidth={2} />
                        </span>

                        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 transition-colors duration-150 hover:border-[var(--secondary-border)] hover:bg-[var(--surface-blush)]/45">
                          {/* Row 1: Action title, key badges, status chip + Timestamp */}
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="text-[13px] font-semibold text-[var(--text)]">
                                {eventTitle}
                              </span>
                              {item.toStatus && (
                                <StatusChip status={item.toStatus} />
                              )}
                              {item.rating !== null && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)] tabular-nums">
                                  <Star
                                    className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]"
                                    aria-hidden="true"
                                  />
                                  <span>{item.rating}/5</span>
                                </span>
                              )}
                              {item.amountPkr !== null && (
                                <span className="inline-flex items-center rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand)] tabular-nums">
                                  {formatPkr(item.amountPkr)}
                                </span>
                              )}
                            </div>

                            <time
                              dateTime={item.occurredAt}
                              className="shrink-0 text-[11px] font-medium tabular-nums text-[var(--text-muted)]"
                            >
                              {formatKarachiDateTime(item.occurredAt)}
                            </time>
                          </div>

                          {/* Row 2: Job title link + concise inline context */}
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                            <Link
                              href={item.jobHref}
                              className="group/link inline-flex max-w-full items-center gap-1 font-medium text-[var(--primary)] transition-colors hover:underline hover:decoration-[var(--secondary)] focus-visible:outline-[var(--secondary)]"
                            >
                              <span className="truncate">{item.jobTitle}</span>
                              <ArrowUpRight
                                className="rtl-flip h-3 w-3 shrink-0 transition-transform duration-150 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5"
                                aria-hidden="true"
                              />
                            </Link>

                            {item.categoryName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{translateCategory(item.categoryName)}</span>
                              </>
                            )}

                            {item.areaName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.areaName}</span>
                              </>
                            )}

                            {compactActor && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{compactActor}</span>
                              </>
                            )}
                          </div>

                          {/* Optional Row 3: Meaningful user-written note only */}
                          {usefulNote && (
                            <p
                              className={cn(
                                "mt-1.5 line-clamp-2 border-s-2 ps-2.5 text-xs leading-relaxed",
                                visual.noteBorderClass
                              )}
                            >
                              {usefulNote}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </Card>
            </section>
          ))}

          {filteredItems.length > PAGE_SIZE && (
            <Pagination
              page={safePage}
              pageSize={PAGE_SIZE}
              totalCount={filteredItems.length}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                if (typeof window !== "undefined") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              itemLabel={t("activity.paginationLabel")}
            />
          )}
        </div>
      )}
    </div>
  );
}
