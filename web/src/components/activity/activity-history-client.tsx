"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  BadgeCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  History,
  MapPin,
  MessageSquareQuote,
  Repeat,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  User,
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

function getActivityVisual(item: ActivityHistoryItem): {
  icon: typeof Briefcase;
  nodeClass: string;
  noteClass: string;
} {
  switch (item.kind) {
    case "job_completed":
      return {
        icon: CheckCircle2,
        nodeClass: "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]",
        noteClass: "border-[#A7F3D0] bg-[#ECFDF5]/60 text-[#065F46]",
      };
    case "job_cancelled":
      return {
        icon: XCircle,
        nodeClass: "bg-[#FFE4E6] text-[#9F1239] ring-[#FECDD3]",
        noteClass: "border-[#FECDD3] bg-[#FFF1F2]/75 text-[#881337]",
      };
    case "job_disputed":
      return {
        icon: AlertTriangle,
        nodeClass: "bg-[var(--danger-soft)] text-[var(--danger)] ring-[#FCA5A5]",
        noteClass: "border-[#FECACA] bg-[#FEF2F2]/80 text-[#991B1B]",
      };
    case "dispute_resolved":
      return {
        icon: ShieldCheck,
        nodeClass: "bg-[#CCFBF1] text-[#115E59] ring-[#99F6E4]",
        noteClass: "border-[#99F6E4] bg-[#F0FDFA]/75 text-[#115E59]",
      };
    case "job_created":
      return {
        icon: Briefcase,
        nodeClass: "bg-[#E6F4EA] text-[#0F6B3E] ring-[#B7E4C7]",
        noteClass: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)]",
      };
    case "offer_accepted":
      return {
        icon: BadgeCheck,
        nodeClass: "bg-[#D1FAE5] text-[#065F46] ring-[#A7F3D0]",
        noteClass: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)]",
      };
    case "counter_offer":
      return {
        icon: Repeat,
        nodeClass: "bg-[#FEF3C7] text-[#92400E] ring-[#FDE68A]",
        noteClass: "border-[#FDE68A] bg-[#FFFBEB]/80 text-[#92400E]",
      };
    case "offer_submitted":
    case "offer_received":
    case "offer_rejected":
    case "offer_withdrawn":
      return {
        icon: FileText,
        nodeClass: "bg-[#FEF3C7] text-[#92400E] ring-[#FDE68A]",
        noteClass: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)]",
      };
    case "review_submitted":
    case "review_received":
      return {
        icon: Star,
        nodeClass: "bg-[#EDE9FE] text-[#5B21B6] ring-[#DDD6FE]",
        noteClass: "border-[#DDD6FE] bg-[#F5F3FF]/75 text-[#4C1D95]",
      };
    default:
      return {
        icon: ArrowRightLeft,
        nodeClass: "bg-[#E0F2FE] text-[#075985] ring-[#BAE6FD]",
        noteClass: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)]",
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
        <div className="space-y-6">
          {groupedPageItems.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`activity-group-${group.key}`}
              className="space-y-3"
            >
              <div className="flex items-center gap-3">
                <h2
                  id={`activity-group-${group.key}`}
                  className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1 text-xs font-semibold tracking-wide text-[var(--text)] shadow-xs"
                >
                  <span
                    className="h-2 w-2 rounded-full bg-[var(--primary)]"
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

              <Card padding="none" className="p-4 sm:p-5">
                <ol className="relative ms-4 space-y-5 border-s-2 border-[var(--border)] ps-6">
                  {group.items.map((item) => {
                    const visual = getActivityVisual(item);
                    const Icon = visual.icon;
                    const eventTitle = resolveEventLabel(item);
                    const actorLabel = resolveActorLabel(item);

                    return (
                      <li key={item.id} className="relative">
                        {/* Timeline Node Icon */}
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -start-[39px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-[var(--surface)]",
                            visual.nodeClass
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                        </span>

                        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors duration-150 hover:border-[#B7E4C7] hover:bg-[#FAFDFB] sm:p-4">
                          {/* Top row: Action title + Timestamp */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--text)]">
                                  {eventTitle}
                                </span>
                                {item.rating !== null && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E] tabular-nums">
                                    <Star
                                      className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]"
                                      aria-hidden="true"
                                    />
                                    <span>{item.rating}/5</span>
                                  </span>
                                )}
                                {item.amountPkr !== null && (
                                  <span className="inline-flex items-center rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-xs font-semibold text-[#0F6B3E] tabular-nums">
                                    {formatPkr(item.amountPkr)}
                                    {item.inspectionFeePkr
                                      ? ` (+${formatPkr(item.inspectionFeePkr)} ${t("activity.meta.inspection")})`
                                      : ""}
                                  </span>
                                )}
                              </div>

                              <Link
                                href={item.jobHref}
                                className="group/link inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] hover:underline"
                              >
                                <span className="line-clamp-1">{item.jobTitle}</span>
                                <ArrowUpRight
                                  className="rtl-flip h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            </div>

                            <time
                              dateTime={item.occurredAt}
                              className="shrink-0 text-xs font-medium tabular-nums text-[var(--text-muted)]"
                            >
                              {formatKarachiDateTime(item.occurredAt)}
                            </time>
                          </div>

                          {/* Exact Status Transition Row */}
                          {(item.fromStatus || item.toStatus) && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              {item.fromStatus && (
                                <>
                                  <StatusChip status={item.fromStatus} />
                                  <ArrowRight
                                    className="rtl-flip h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                                    aria-hidden="true"
                                  />
                                </>
                              )}
                              {item.toStatus && (
                                <StatusChip status={item.toStatus} />
                              )}
                            </div>
                          )}

                          {/* Optional Note / Reason Callout */}
                          {item.note && (
                            <div
                              className={cn(
                                "mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px] leading-relaxed",
                                visual.noteClass
                              )}
                            >
                              <MessageSquareQuote
                                className="mt-0.5 h-4 w-4 shrink-0 opacity-80"
                                aria-hidden="true"
                              />
                              <p className="min-w-0 break-words">{item.note}</p>
                            </div>
                          )}

                          {/* Metadata footer */}
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-muted)]">
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{actorLabel}</span>
                            </span>

                            {item.categoryName && (
                              <span className="inline-flex items-center gap-1">
                                <Briefcase
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{translateCategory(item.categoryName)}</span>
                              </span>
                            )}

                            {item.areaName && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{item.areaName}</span>
                              </span>
                            )}
                          </div>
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
