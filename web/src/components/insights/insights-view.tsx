"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Briefcase,
  Calendar,
  Compass,
  Flame,
  Info,
  Layers,
  MapPin,
  Minus,
  PieChart as PieChartIcon,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CompetitionLevel,
  DemandTier,
  InsightsTimeframe,
  MarketplaceInsightsPayload,
} from "@/lib/insights/types";
import { computeInsightsViewModel } from "@/lib/insights/compute";
import { PageHeader } from "@/components/shell/page-header";
import { InlineAlert } from "@/components/ui/inline-alert";
import { cn } from "@/components/ui/cn";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  ANALYTICS_COLORS,
  AnalyticsChartCard,
  AnalyticsChartFrame,
  AnalyticsEmptyChart,
  AnalyticsKpiCard,
  AnalyticsLegend,
  AnalyticsSectionHeader,
  AnalyticsSegmentedFilter,
  AnalyticsTooltip,
  formatNumberPk,
  formatPkrCompact,
  formatPkrExact,
  truncateLabel,
} from "@/components/analytics/analytics-primitives";

const TIMEFRAME_OPTIONS: readonly { key: InsightsTimeframe; label: string }[] = [
  { key: "6m", label: "6M" },
  { key: "12m", label: "12M" },
  { key: "all", label: "All Time" },
];

const TIMEFRAME_LABELS: Record<InsightsTimeframe, string> = {
  "6m": "last 6 months",
  "12m": "last 12 months",
  all: "all recorded history",
};

const INSIGHT_CARD_ACCENTS = {
  emerald: {
    border: "border-[var(--brand-soft-border)]",
    tagBg: "bg-[var(--success-soft)]",
    tagText: "text-[var(--brand-deep)]",
    metricText: "text-[var(--brand-deep)]",
  },
  teal: {
    border: "border-[var(--brand-soft-border)]",
    tagBg: "bg-[var(--brand-soft)]",
    tagText: "text-[var(--brand-deep)]",
    metricText: "text-[var(--brand-deep)]",
  },
  sky: {
    border: "border-[var(--brand-soft-border)]",
    tagBg: "bg-[var(--tile-sky-bg)]",
    tagText: "text-[var(--tile-sky-fg)]",
    metricText: "text-[var(--tile-sky-fg)]",
  },
  amber: {
    border: "border-[var(--accent-border)]",
    tagBg: "bg-[var(--warning-soft)]",
    tagText: "text-[var(--warning)]",
    metricText: "text-[var(--warning)]",
  },
  violet: {
    border: "border-[var(--brand-soft-border)]",
    tagBg: "bg-[var(--brand-soft)]",
    tagText: "text-[var(--brand-deep)]",
    metricText: "text-[var(--brand-deep)]",
  },
  rose: {
    border: "border-[var(--danger-border)]",
    tagBg: "bg-[var(--danger-soft)]",
    tagText: "text-[var(--danger-fg-hover)]",
    metricText: "text-[var(--danger-fg-hover)]",
  },
} as const;

function TrendBadge({
  direction,
  growthPct,
}: {
  direction: "rising" | "steady" | "declining" | "insufficient";
  growthPct: number | null;
}) {
  if (direction === "insufficient" || growthPct === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
        <Minus className="h-3 w-3" aria-hidden="true" />
        Early data
      </span>
    );
  }
  if (direction === "rising") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--success)]">
        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />+{growthPct}%
      </span>
    );
  }
  if (direction === "declining") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--danger)]">
        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
        {growthPct}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
      {growthPct >= 0 ? `+${growthPct}%` : `${growthPct}%`}
    </span>
  );
}

function CompetitionBadge({ level }: { level: CompetitionLevel }) {
  const cls =
    level === "Low"
      ? "bg-[var(--success-soft)] text-[var(--success)]"
      : level === "Balanced"
        ? "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]"
        : "bg-[var(--warning-soft)] text-[var(--warning)]";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        cls
      )}
    >
      {level}
    </span>
  );
}

function DemandTierBadge({ tier }: { tier: DemandTier }) {
  const cls =
    tier === "High"
      ? "bg-[var(--success-soft)] text-[var(--brand-deep)]"
      : tier === "Moderate"
        ? "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]"
        : "bg-[var(--surface-muted)] text-[var(--text-muted)]";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        cls
      )}
    >
      {tier}
    </span>
  );
}

export function InsightsView({
  payload,
}: {
  payload: MarketplaceInsightsPayload;
}) {
  const { t } = useLanguage();
  const [timeframe, setTimeframe] = useState<InsightsTimeframe>("all");
  const [selectedCategory, setSelectedCategory] = useState<number | "all">(
    "all"
  );

  const vm = useMemo(
    () => computeInsightsViewModel(payload, timeframe, selectedCategory),
    [payload, timeframe, selectedCategory]
  );

  const isAdmin = payload.mode === "admin" && !payload.privacyRedacted;
  const selectedCategoryName =
    selectedCategory === "all"
      ? "All service categories"
      : (payload.categories.find((c) => c.id === selectedCategory)?.name ??
        "Selected category");

  const topDemand = vm.topDemandCategories[0] ?? null;
  const topRevenue = vm.topRevenueCategories[0] ?? null;
  const topTrending = vm.trendingCategories[0] ?? null;
  const topUnderserved = vm.underservedCategories[0] ?? null;
  const rangeLabel = TIMEFRAME_LABELS[timeframe];

  // Forecast comparison chart data:
  // - Admin sees actual monthly avg vs estimated next-month job count
  // - Pro sees normalized 0-100 Demand Index (recent avg vs estimated next month) — no raw counts
  const forecastChartData = useMemo(() => {
    if (!vm.hasSufficientForecastHistory) return [];
    const divisor = Math.max(1, Math.min(payload.distinctActiveMonths, 12));
    const sliced = vm.forecastCategories.slice(0, 7);

    if (isAdmin) {
      return sliced.map((cat) => {
        const recentAvg = Number(
          ((cat.recentPeriodJobs + cat.priorPeriodJobs) / divisor).toFixed(1)
        );
        return {
          categoryName: cat.categoryName,
          recentAvg,
          estimatedNextMonth: Number(
            (cat.projectedNextMonthJobs ?? 0).toFixed(1)
          ),
        };
      });
    }

    const rawPairs = sliced.map((cat) => ({
      categoryName: cat.categoryName,
      rawAvg: (cat.recentPeriodJobs + cat.priorPeriodJobs) / divisor,
      rawEst: cat.projectedNextMonthJobs ?? 0,
    }));
    const peak = rawPairs.reduce(
      (m, r) => Math.max(m, r.rawAvg, r.rawEst),
      0
    );

    return rawPairs.map((r) => ({
      categoryName: r.categoryName,
      recentAvg: peak > 0 ? Math.round((r.rawAvg / peak) * 100) : 0,
      estimatedNextMonth: peak > 0 ? Math.round((r.rawEst / peak) * 100) : 0,
    }));
  }, [
    vm.forecastCategories,
    vm.hasSufficientForecastHistory,
    payload.distinctActiveMonths,
    isAdmin,
  ]);

  // Supply vs demand chart data (top 8 categories with activity)
  const supplyDemandChartData = useMemo(
    () =>
      [...vm.categorySummaries]
        .filter((c) =>
          isAdmin
            ? c.totalJobs > 0 || c.approvedPros > 0
            : c.demandSharePct > 0 || c.supplySharePct > 0
        )
        .sort((a, b) =>
          isAdmin
            ? b.totalJobs + b.approvedPros - (a.totalJobs + a.approvedPros)
            : b.demandSharePct +
              b.supplySharePct -
              (a.demandSharePct + a.supplySharePct)
        )
        .slice(0, 8),
    [vm.categorySummaries, isAdmin]
  );

  // Geographic area demand (top 8 areas)
  const topAreaDemand = useMemo(
    () =>
      payload.areaDemand
        .filter((a) =>
          isAdmin
            ? a.totalJobs > 0 || a.approvedPros > 0
            : a.demandSharePct > 0 || a.supplySharePct > 0
        )
        .slice(0, 8),
    [payload.areaDemand, isAdmin]
  );

  const hasMonthlyData = vm.monthlySeries.length > 0;
  const hasMonthlyRevenue = vm.monthlySeries.some((m) => m.revenuePkr > 0);
  const hasAdminUserGrowth = Boolean(
    isAdmin &&
      payload.adminContext?.monthlyUserGrowth.some(
        (p) => p.newCustomers > 0 || p.newPros > 0
      )
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title={isAdmin ? t("admin.insights.title") : t("pro.insights.title")}
        description={
          isAdmin ? t("admin.insights.description") : t("pro.insights.description")
        }
        primaryAction={
          isAdmin
            ? {
                label: t("admin.applications.title"),
                href: "/admin/applications",
                icon: <Users className="h-4 w-4" aria-hidden="true" />,
              }
            : {
                label: t("pro.overview.browseOpportunities"),
                href: "/pro/opportunities",
                icon: <Compass className="h-4 w-4" aria-hidden="true" />,
              }
        }
      />

      {payload.dataScope === "limited_rls" && (
        <InlineAlert tone="info" title="Showing currently accessible market records">
          Full anonymized historical platform trends unlock once database
          migration{" "}
          <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-xs font-mono">
            027_marketplace_insights_rpc.sql
          </code>{" "}
          is applied. All trends below reflect live database records visible to
          your account with no fabricated values.
        </InlineAlert>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[0_6px_22px_-10px_color-mix(in_srgb,_var(--ink)_6%,_transparent)] sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="insights-category-filter"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              Trade focus:
            </label>
            <select
              id="insights-category-filter"
              value={
                selectedCategory === "all" ? "all" : String(selectedCategory)
              }
              onChange={(e) => {
                const v = e.target.value;
                setSelectedCategory(v === "all" ? "all" : Number(v));
              }}
              className="h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
            >
              <option value="all">All service categories</option>
              {payload.categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <span className="hidden text-xs text-[var(--text-muted)] md:inline">
            Showing{" "}
            <span className="font-semibold text-[var(--text)]">
              {selectedCategoryName}
            </span>{" "}
            ({rangeLabel})
          </span>
        </div>

        <AnalyticsSegmentedFilter
          ariaLabel="Insights timeframe"
          options={TIMEFRAME_OPTIONS}
          value={timeframe}
          onChange={setTimeframe}
        />
      </div>

      {/* Top KPI Strip */}
      <section
        aria-label="Market overview key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {isAdmin ? (
          <>
            <AnalyticsKpiCard
              label="Platform job demand"
              value={formatNumberPk(vm.filteredTotalJobs)}
              subtitle={`${formatNumberPk(
                vm.filteredOpenJobs
              )} open · ${formatNumberPk(
                vm.filteredCompletedJobs
              )} completed (${rangeLabel})`}
              icon={<Briefcase className="h-5 w-5" />}
              accent="emerald"
            />

            <AnalyticsKpiCard
              label="Platform agreed value"
              value={formatPkrExact(vm.filteredRevenuePkr)}
              subtitle={
                vm.filteredCompletedJobs > 0
                  ? `Platform-wide total · Avg ${formatPkrExact(
                      vm.filteredAvgJobValuePkr
                    )} / job`
                  : "Platform-wide completed job value"
              }
              icon={<Banknote className="h-5 w-5" />}
              accent="teal"
            />

            <AnalyticsKpiCard
              label="Most requested trade"
              value={
                topDemand ? (
                  <span className="block truncate text-[22px] sm:text-[24px]">
                    {truncateLabel(topDemand.categoryName, 18)}
                  </span>
                ) : (
                  "—"
                )
              }
              subtitle={
                topDemand
                  ? `${formatNumberPk(topDemand.totalJobs)} requests (${
                      topDemand.demandSharePct
                    }% of demand)`
                  : "No category requests recorded yet"
              }
              icon={<Flame className="h-5 w-5" />}
              accent="amber"
            />

            <AnalyticsKpiCard
              label="Marketplace fill rate"
              value={
                vm.filteredTotalJobs > 0 ? `${vm.filteredFillRatePct}%` : "—"
              }
              subtitle={`${formatNumberPk(
                payload.totals.totalAvailablePros
              )} of ${formatNumberPk(
                payload.totals.totalApprovedPros
              )} verified pros available`}
              icon={<Users className="h-5 w-5" />}
              accent="sky"
            />
          </>
        ) : (
          <>
            <AnalyticsKpiCard
              label="Most in-demand trade"
              value={
                topDemand ? (
                  <span className="block truncate text-[20px] sm:text-[22px]">
                    {truncateLabel(topDemand.categoryName, 18)}
                  </span>
                ) : (
                  "—"
                )
              }
              subtitle={
                topDemand
                  ? `${topDemand.demandSharePct}% share of platform demand (${rangeLabel})`
                  : "No category demand recorded yet"
              }
              icon={<Flame className="h-5 w-5" />}
              accent="emerald"
            />

            <AnalyticsKpiCard
              label="Top revenue share trade"
              value={
                topRevenue ? (
                  <span className="block truncate text-[20px] sm:text-[22px]">
                    {truncateLabel(topRevenue.categoryName, 18)}
                  </span>
                ) : (
                  "—"
                )
              }
              subtitle={
                topRevenue
                  ? `${topRevenue.revenueSharePct}% of platform value · ${topRevenue.earningsTier}`
                  : "Builds from completed marketplace work"
              }
              icon={<Banknote className="h-5 w-5" />}
              accent="teal"
            />

            <AnalyticsKpiCard
              label="Fastest-trending trade"
              value={
                topTrending ? (
                  <span className="block truncate text-[20px] sm:text-[22px]">
                    {truncateLabel(topTrending.categoryName, 18)}
                  </span>
                ) : (
                  "Steady"
                )
              }
              subtitle={
                topTrending && topTrending.growthPct !== null
                  ? `+${topTrending.growthPct}% recent demand momentum`
                  : "Tracking multi-month trend shifts"
              }
              icon={<TrendingUp className="h-5 w-5" />}
              accent="amber"
            />

            <AnalyticsKpiCard
              label="Best opportunity trade"
              value={
                topUnderserved ? (
                  <span className="block truncate text-[20px] sm:text-[22px]">
                    {truncateLabel(topUnderserved.categoryName, 18)}
                  </span>
                ) : (
                  "—"
                )
              }
              subtitle={
                topUnderserved
                  ? `${topUnderserved.competitionLevel} competition · ${topUnderserved.demandSharePct}% demand share`
                  : "Comparing demand vs. supply mix"
              }
              icon={<Layers className="h-5 w-5" />}
              accent="violet"
            />
          </>
        )}
      </section>

      {/* Pro-mode clarity banner: relative trends vs personal performance */}
      {!isAdmin && (
        <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-surface)] border border-[var(--brand-soft-border)] bg-[var(--surface)] px-5 py-3.5 shadow-[0_6px_20px_-10px_color-mix(in_srgb,_var(--ink)_6%,_transparent)] sm:flex-row sm:items-center">
          <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--text)]">
              Relative market intelligence:
            </span>{" "}
            Charts below reflect anonymized platform shares (%), normalized
            0–100 demand indices, and competition tiers rather than raw site
            totals.
          </p>
          <Link
            href="/pro/performance"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-1.5 text-xs font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--primary-soft)]"
          >
            My exact earnings & stats
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* ================================================================ */}
      {/* Actionable Business Recommendations                              */}
      {/* ================================================================ */}
      <section
        aria-label="Actionable business recommendations"
        className="space-y-4"
      >
        <AnalyticsSectionHeader
          title={
            isAdmin
              ? "Actionable marketplace recommendations"
              : "Actionable business recommendations"
          }
          subtitle={
            isAdmin
              ? "Data-backed priorities for professional recruitment, category focus, and geographic expansion."
              : "What current demand shares, competition levels, and seasonal trends mean for your service strategy."
          }
        />

        {vm.recommendations.length === 0 ? (
          <AnalyticsEmptyChart
            icon={<Info className="h-5 w-5" />}
            title="Not enough marketplace activity for recommendations yet"
            description="As customers post and complete jobs across trade categories, data-backed recommendations will automatically appear here."
            height={180}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {vm.recommendations.map((rec) => {
              const style = INSIGHT_CARD_ACCENTS[rec.accent];
              return (
                <article
                  key={rec.id}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-[var(--radius-surface)] border bg-[var(--surface)] p-5 shadow-[0_6px_20px_-10px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-10px_color-mix(in_srgb,_var(--brand)_12%,_transparent)]",
                    style.border
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          style.tagBg,
                          style.tagText
                        )}
                      >
                        {rec.tag}
                      </span>
                      <span
                        className={cn(
                          "text-xs font-semibold tabular-nums",
                          style.metricText
                        )}
                      >
                        {rec.metricLabel}
                      </span>
                    </div>
                    <h3 className="text-[15px] font-semibold text-[var(--text)]">
                      {rec.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
                      {rec.summary}
                    </p>
                  </div>

                  {rec.actionHref && rec.actionLabel && (
                    <div className="pt-1">
                      <Link
                        href={rec.actionHref}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        {rec.actionLabel}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* SECTION A: Service Demand Analysis                               */}
      {/* ================================================================ */}
      <section aria-label="Service demand analysis" className="space-y-5">
        <AnalyticsSectionHeader
          title="Service demand analysis"
          subtitle={
            isAdmin
              ? `Customer request volume, category demand share, and period-over-period momentum (${rangeLabel}).`
              : `Relative demand intensity, category distribution, and rising vs. slowing trade momentum (${rangeLabel}).`
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Demand Trend Over Time */}
          <AnalyticsChartCard
            title="Service demand trend over time"
            subtitle={
              isAdmin
                ? `Monthly jobs posted vs. completed for ${selectedCategoryName.toLowerCase()} (${rangeLabel})`
                : `Normalized monthly demand index (100 = peak month) for ${selectedCategoryName.toLowerCase()} (${rangeLabel})`
            }
            className="lg:col-span-12"
            headerRight={
              <AnalyticsLegend
                items={
                  isAdmin
                    ? [
                        {
                          label: "Total requests",
                          color: ANALYTICS_COLORS.primary,
                        },
                        {
                          label: "Completed jobs",
                          color: ANALYTICS_COLORS.teal,
                        },
                      ]
                    : [
                        {
                          label: "Demand index (0–100)",
                          color: ANALYTICS_COLORS.primary,
                        },
                        {
                          label: "Completion pace",
                          color: ANALYTICS_COLORS.teal,
                        },
                      ]
                }
              />
            }
          >
            {!hasMonthlyData ? (
              <AnalyticsEmptyChart
                icon={<TrendingUp className="h-5 w-5" />}
                title="No job demand recorded in this period"
                description="Try switching to All Time or selecting All service categories to view broader historical demand."
              />
            ) : (
              <AnalyticsChartFrame height={290}>
                <AreaChart
                  data={vm.monthlySeries}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="insightsDemandFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor={ANALYTICS_COLORS.primary}
                        stopOpacity={0.22}
                      />
                      <stop
                        offset="95%"
                        stopColor={ANALYTICS_COLORS.primary}
                        stopOpacity={0.01}
                      />
                    </linearGradient>
                    <linearGradient
                      id="insightsCompletedFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor={ANALYTICS_COLORS.teal}
                        stopOpacity={0.2}
                      />
                      <stop
                        offset="95%"
                        stopColor={ANALYTICS_COLORS.teal}
                        stopOpacity={0.01}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={isAdmin ? undefined : [0, 100]}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={38}
                  />
                  <Tooltip
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val) =>
                          isAdmin ? formatNumberPk(val) : `${val} / 100`
                        }
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey={isAdmin ? "totalJobs" : "demandIndex"}
                    name={isAdmin ? "Total requests" : "Demand index"}
                    stroke={ANALYTICS_COLORS.primary}
                    strokeWidth={2.5}
                    fill="url(#insightsDemandFill)"
                    activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
                  />
                  <Area
                    type="monotone"
                    dataKey={isAdmin ? "completedJobs" : "completedIndex"}
                    name={isAdmin ? "Completed jobs" : "Completion pace"}
                    stroke={ANALYTICS_COLORS.teal}
                    strokeWidth={2}
                    fill="url(#insightsCompletedFill)"
                    activeDot={{ r: 4, fill: ANALYTICS_COLORS.teal }}
                  />
                </AreaChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>

          {/* Most Requested Services (Horizontal Bar) */}
          <AnalyticsChartCard
            title="Most requested service categories"
            subtitle={
              isAdmin
                ? "Ranked by total customer job requests with trend momentum"
                : "Ranked by percentage share of customer demand with trend momentum"
            }
            className="lg:col-span-7"
          >
            {vm.topDemandCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<BarChart3 className="h-5 w-5" />}
                title="No category demand recorded yet"
                description="Once customer requests exist in active service categories, ranked demand will appear here."
              />
            ) : (
              <div className="space-y-4">
                <AnalyticsChartFrame height={260}>
                  <BarChart
                    data={vm.topDemandCategories.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tickFormatter={(v) => (isAdmin ? String(v) : `${v}%`)}
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="categoryName"
                      width={132}
                      tickFormatter={(v) => truncateLabel(String(v), 18)}
                      tick={{
                        fontSize: 12,
                        fill: "var(--text)",
                        fontWeight: 500,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val, _key, item) => {
                            const row = item.payload as
                              | {
                                  demandSharePct?: number;
                                  openJobs?: number;
                                  competitionLevel?: CompetitionLevel;
                                }
                              | undefined;
                            if (isAdmin) {
                              return `${formatNumberPk(val)} jobs (${
                                row?.demandSharePct ?? 0
                              }% share · ${row?.openJobs ?? 0} open)`;
                            }
                            return `${val}% of demand · ${
                              row?.competitionLevel ?? "Balanced"
                            } competition`;
                          }}
                        />
                      }
                    />
                    <Bar
                      dataKey={isAdmin ? "totalJobs" : "demandSharePct"}
                      name={isAdmin ? "Total requests" : "Demand share"}
                      radius={[0, 8, 8, 0]}
                      barSize={22}
                    >
                      {vm.topDemandCategories.slice(0, 8).map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </AnalyticsChartFrame>

                {/* Rising vs Declining Momentum Strip */}
                <div className="grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
                  {vm.topDemandCategories.slice(0, 6).map((cat) => (
                    <div
                      key={cat.categoryId}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-[var(--text)]">
                        {cat.categoryName}
                      </span>
                      <TrendBadge
                        direction={cat.trendDirection}
                        growthPct={cat.growthPct}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </AnalyticsChartCard>

          {/* Demand Distribution Donut */}
          <AnalyticsChartCard
            title="Job demand distribution"
            subtitle="Percentage share of each trade across total customer demand"
            className="lg:col-span-5"
          >
            {vm.topDemandCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<PieChartIcon className="h-5 w-5" />}
                title="No demand distribution available"
                description="Category shares appear automatically once jobs are posted."
              />
            ) : (
              <div className="space-y-4">
                <div className="relative">
                  <AnalyticsChartFrame height={240}>
                    <PieChart>
                      <Pie
                        data={vm.topDemandCategories}
                        dataKey={isAdmin ? "totalJobs" : "demandSharePct"}
                        nameKey="categoryName"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={94}
                        paddingAngle={vm.topDemandCategories.length > 1 ? 2 : 0}
                        strokeWidth={0}
                      >
                        {vm.topDemandCategories.map((entry) => (
                          <Cell key={entry.categoryId} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={
                          <AnalyticsTooltip
                            valueFormatter={(val, _key, item) => {
                              const row = item.payload as
                                | { demandSharePct?: number }
                                | undefined;
                              return isAdmin
                                ? `${formatNumberPk(val)} jobs (${
                                    row?.demandSharePct ?? 0
                                  }%)`
                                : `${row?.demandSharePct ?? val}% share`;
                            }}
                          />
                        }
                      />
                    </PieChart>
                  </AnalyticsChartFrame>

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
                  >
                    <span className="text-2xl font-bold tracking-tight tabular-nums text-[var(--text)]">
                      {isAdmin
                        ? formatNumberPk(
                            vm.topDemandCategories.reduce(
                              (s, c) => s + c.totalJobs,
                              0
                            )
                          )
                        : "100%"}
                    </span>
                    <span className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">
                      {isAdmin ? "Requests" : "Demand mix"}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                  {vm.topDemandCategories.slice(0, 6).map((cat) => (
                    <div
                      key={cat.categoryId}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-1.5 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-[var(--text)]">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="truncate font-medium">
                          {cat.categoryName}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text)]">
                        {isAdmin ? (
                          <>
                            <span className="font-semibold">
                              {formatNumberPk(cat.totalJobs)}
                            </span>{" "}
                            <span className="text-[var(--text-muted)]">
                              ({cat.demandSharePct}%)
                            </span>
                          </>
                        ) : (
                          <span className="font-semibold">
                            {cat.demandSharePct}%
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </AnalyticsChartCard>
        </div>
      </section>

      {/* ================================================================ */}
      {/* SECTION B: Historical Revenue Analysis                           */}
      {/* ================================================================ */}
      <section aria-label="Historical revenue analysis" className="space-y-5">
        <AnalyticsSectionHeader
          title={
            isAdmin
              ? "Historical platform revenue analysis"
              : "Historical earning share by trade"
          }
          subtitle={
            isAdmin
              ? "Platform-wide agreed job values on completed jobs across categories and years."
              : "Relative share of marketplace job value generated by each trade (separate from individual earnings)."
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Highest-Revenue Categories */}
          <AnalyticsChartCard
            title="Highest-earning service categories"
            subtitle={
              isAdmin
                ? `Total platform-wide agreed PKR value by category (${rangeLabel})`
                : `Share of marketplace earning potential by service category (${rangeLabel})`
            }
            className="lg:col-span-7"
          >
            {vm.topRevenueCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<Banknote className="h-5 w-5" />}
                title="No completed job revenue history yet"
                description="Once completed jobs with accepted quotes exist, category revenue rankings will appear here."
              />
            ) : (
              <div className="space-y-4">
                <AnalyticsChartFrame height={260}>
                  <BarChart
                    data={vm.topRevenueCategories.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      type="number"
                      tickFormatter={(v) =>
                        isAdmin ? formatPkrCompact(Number(v)) : `${v}%`
                      }
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="categoryName"
                      width={132}
                      tickFormatter={(v) => truncateLabel(String(v), 18)}
                      tick={{
                        fontSize: 12,
                        fill: "var(--text)",
                        fontWeight: 500,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val, _key, item) => {
                            const row = item.payload as
                              | {
                                  avgJobValuePkr?: number;
                                  completedJobs?: number;
                                  earningsTier?: string;
                                }
                              | undefined;
                            if (isAdmin) {
                              return `${formatPkrExact(val)} (${
                                row?.completedJobs ?? 0
                              } jobs · avg ${formatPkrExact(
                                row?.avgJobValuePkr ?? 0
                              )})`;
                            }
                            return `${val}% revenue share (${
                              row?.earningsTier ?? "Moderate"
                            })`;
                          }}
                        />
                      }
                    />
                    <Bar
                      dataKey={isAdmin ? "totalRevenuePkr" : "revenueSharePct"}
                      name={isAdmin ? "Platform revenue" : "Revenue share"}
                      radius={[0, 8, 8, 0]}
                      barSize={22}
                    >
                      {vm.topRevenueCategories.slice(0, 8).map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </AnalyticsChartFrame>

                <div className="overflow-x-auto border-t border-[var(--border)] pt-3">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="text-[var(--text-muted)]">
                        <th className="pb-2 font-medium">Service category</th>
                        {isAdmin ? (
                          <>
                            <th className="pb-2 text-right font-medium">
                              Completed
                            </th>
                            <th className="pb-2 text-right font-medium">
                              Avg job value
                            </th>
                            <th className="pb-2 text-right font-medium">
                              Platform total
                            </th>
                          </>
                        ) : (
                          <>
                            <th className="pb-2 text-right font-medium">
                              Demand share
                            </th>
                            <th className="pb-2 text-right font-medium">
                              Revenue share
                            </th>
                            <th className="pb-2 text-right font-medium">
                              Earnings tier
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {vm.topRevenueCategories.slice(0, 6).map((cat) => (
                        <tr key={cat.categoryId}>
                          <td className="py-2 font-medium text-[var(--text)]">
                            {cat.categoryName}
                          </td>
                          {isAdmin ? (
                            <>
                              <td className="py-2 text-right tabular-nums text-[var(--text-muted)]">
                                {formatNumberPk(cat.completedJobs)}
                              </td>
                              <td className="py-2 text-right tabular-nums text-[var(--text-muted)]">
                                {formatPkrExact(cat.avgJobValuePkr)}
                              </td>
                              <td className="py-2 text-right font-semibold tabular-nums text-[var(--text)]">
                                {formatPkrExact(cat.totalRevenuePkr)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2 text-right tabular-nums text-[var(--text-muted)]">
                                {cat.demandSharePct}%
                              </td>
                              <td className="py-2 text-right font-semibold tabular-nums text-[var(--text)]">
                                {cat.revenueSharePct}%
                              </td>
                              <td className="py-2 text-right text-[var(--text-muted)]">
                                {cat.earningsTier}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </AnalyticsChartCard>

          {/* Revenue Distribution Donut */}
          <AnalyticsChartCard
            title="Revenue share by service"
            subtitle="Percentage breakdown of completed value across categories"
            className="lg:col-span-5"
          >
            {vm.topRevenueCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<PieChartIcon className="h-5 w-5" />}
                title="No revenue share data yet"
                description="Revenue contribution by trade will display here once completed jobs are recorded."
              />
            ) : (
              <div className="space-y-4">
                <div className="relative">
                  <AnalyticsChartFrame height={240}>
                    <PieChart>
                      <Pie
                        data={vm.topRevenueCategories}
                        dataKey={
                          isAdmin ? "totalRevenuePkr" : "revenueSharePct"
                        }
                        nameKey="categoryName"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={94}
                        paddingAngle={
                          vm.topRevenueCategories.length > 1 ? 2 : 0
                        }
                        strokeWidth={0}
                      >
                        {vm.topRevenueCategories.map((entry) => (
                          <Cell key={entry.categoryId} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={
                          <AnalyticsTooltip
                            valueFormatter={(val, _key, item) => {
                              const row = item.payload as
                                | { revenueSharePct?: number }
                                | undefined;
                              return isAdmin
                                ? `${formatPkrExact(val)} (${
                                    row?.revenueSharePct ?? 0
                                  }%)`
                                : `${row?.revenueSharePct ?? val}% share`;
                            }}
                          />
                        }
                      />
                    </PieChart>
                  </AnalyticsChartFrame>

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
                  >
                    <span className="text-lg font-bold tracking-tight tabular-nums text-[var(--text)]">
                      {isAdmin
                        ? formatPkrCompact(
                            vm.topRevenueCategories.reduce(
                              (s, c) => s + c.totalRevenuePkr,
                              0
                            )
                          )
                        : "100%"}
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {isAdmin ? "PKR Total" : "Revenue mix"}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                  {vm.topRevenueCategories.slice(0, 6).map((cat) => (
                    <div
                      key={cat.categoryId}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-1.5 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-[var(--text)]">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="truncate font-medium">
                          {cat.categoryName}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text)]">
                        <span className="font-semibold">
                          {cat.revenueSharePct}%
                        </span>
                        {isAdmin && (
                          <span className="ml-1 text-[var(--text-muted)]">
                            ({formatPkrCompact(cat.totalRevenuePkr)})
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </AnalyticsChartCard>

          {/* Monthly Revenue Trend */}
          <AnalyticsChartCard
            title={
              isAdmin
                ? "Monthly platform revenue trend"
                : "Monthly market earnings trend"
            }
            subtitle={
              isAdmin
                ? `Completed agreed job value (PKR) for ${selectedCategoryName.toLowerCase()} (${rangeLabel})`
                : `Indexed monthly market earnings trajectory (100 = peak month) for ${selectedCategoryName.toLowerCase()}`
            }
            className="lg:col-span-7"
          >
            {!hasMonthlyRevenue ? (
              <AnalyticsEmptyChart
                icon={<Banknote className="h-5 w-5" />}
                title="No monthly revenue history in this period"
                description="Completed jobs generate monthly market earning trends here."
              />
            ) : (
              <AnalyticsChartFrame height={260}>
                <BarChart
                  data={vm.monthlySeries}
                  margin={{ top: 10, right: 12, left: -4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={isAdmin ? undefined : [0, 100]}
                    tickFormatter={(v) =>
                      isAdmin ? formatPkrCompact(Number(v)) : String(v)
                    }
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val) =>
                          isAdmin ? formatPkrExact(val) : `Index ${val} / 100`
                        }
                      />
                    }
                  />
                  <Bar
                    dataKey={isAdmin ? "revenuePkr" : "revenueIndex"}
                    name={isAdmin ? "Platform revenue" : "Earnings index"}
                    fill={ANALYTICS_COLORS.teal}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>

          {/* Historical Yearly Comparison */}
          <AnalyticsChartCard
            title="Year-over-year historical trend"
            subtitle={
              isAdmin
                ? "Annual platform-wide agreed job value comparison"
                : "Relative annual earning intensity (100 = peak year)"
            }
            className="lg:col-span-5"
          >
            {vm.yearlySummaries.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<Calendar className="h-5 w-5" />}
                title="No annual history recorded yet"
                description="Yearly comparisons build automatically as platform activity spans calendar years."
              />
            ) : (
              <div className="space-y-4">
                <AnalyticsChartFrame height={210}>
                  <BarChart
                    data={vm.yearlySummaries}
                    margin={{ top: 10, right: 12, left: -4, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      dataKey="year"
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={isAdmin ? undefined : [0, 100]}
                      tickFormatter={(v) =>
                        isAdmin ? formatPkrCompact(Number(v)) : String(v)
                      }
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip
                      cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val, _key, item) => {
                            if (isAdmin) {
                              const row = item.payload as
                                | { completedJobs?: number; totalJobs?: number }
                                | undefined;
                              return `${formatPkrExact(val)} (${
                                row?.completedJobs ?? 0
                              } completed of ${row?.totalJobs ?? 0} jobs)`;
                            }
                            return `Index ${val} / 100`;
                          }}
                        />
                      }
                    />
                    <Bar
                      dataKey={isAdmin ? "revenuePkr" : "revenueIndex"}
                      name={isAdmin ? "Annual revenue" : "Annual index"}
                      fill={ANALYTICS_COLORS.primary}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </AnalyticsChartFrame>

                {!vm.hasMultiYearHistory && (
                  <p className="rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs text-[var(--text-muted)]">
                    Currently reflecting{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {vm.yearlySummaries[0]?.year}
                    </span>{" "}
                    activity. Multi-year comparisons will appear automatically
                    once data spans multiple calendar years.
                  </p>
                )}
              </div>
            )}
          </AnalyticsChartCard>
        </div>
      </section>

      {/* ================================================================ */}
      {/* SECTION C: Future Demand, Seasonality & Market Opportunities     */}
      {/* ================================================================ */}
      <section
        aria-label="Future demand and market opportunities"
        className="space-y-5"
      >
        <AnalyticsSectionHeader
          title="Future demand, seasonal cycles & market opportunities"
          subtitle="Directional forecasts derived from historical demand patterns paired with supply-demand balance."
          action={
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--surface-cream)] px-3 py-1 text-xs font-medium text-[var(--warning)]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Forecasts are directional estimates, not guaranteed outcomes
            </span>
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Projected Next-Month Demand */}
          <AnalyticsChartCard
            title="Estimated upcoming demand by category"
            subtitle={
              isAdmin
                ? "Historical monthly average compared with linear trend estimate (actuals vs. forecast)"
                : "Recent demand intensity compared with directional next-month trend (0–100 index)"
            }
            className="lg:col-span-6"
            headerRight={
              <AnalyticsLegend
                items={[
                  {
                    label: isAdmin ? "Historical avg / mo" : "Recent baseline",
                    color: ANALYTICS_COLORS.primary,
                    shape: "square",
                  },
                  {
                    label: isAdmin ? "Estimated next mo" : "Projected trend",
                    color: ANALYTICS_COLORS.amber,
                    shape: "square",
                  },
                ]}
              />
            }
          >
            {!vm.hasSufficientForecastHistory ||
            forecastChartData.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<TrendingUp className="h-5 w-5" />}
                title="Insufficient multi-month history for demand forecasts"
                description={`At least 3 distinct months of platform job history are required before generating directional trend estimates (currently ${payload.distinctActiveMonths} active ${
                  payload.distinctActiveMonths === 1 ? "month" : "months"
                }).`}
              />
            ) : (
              <AnalyticsChartFrame height={270}>
                <BarChart
                  data={forecastChartData}
                  margin={{ top: 10, right: 10, left: -12, bottom: 4 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="categoryName"
                    tickFormatter={(v) => truncateLabel(String(v), 11)}
                    tick={{ fontSize: 11, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={isAdmin ? undefined : [0, 100]}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val, key) => {
                          if (isAdmin) {
                            return key === "estimatedNextMonth"
                              ? `~${val} jobs (estimate)`
                              : `${val} jobs / mo (actual avg)`;
                          }
                          return key === "estimatedNextMonth"
                            ? `Index ${val} / 100 (estimate)`
                            : `Index ${val} / 100 (baseline)`;
                        }}
                      />
                    }
                  />
                  <Bar
                    dataKey="recentAvg"
                    name={isAdmin ? "Historical avg / mo" : "Recent baseline"}
                    fill={ANALYTICS_COLORS.primary}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey="estimatedNextMonth"
                    name={isAdmin ? "Estimated next mo" : "Projected trend"}
                    fill={ANALYTICS_COLORS.amber}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                  />
                </BarChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>

          {/* Seasonal Demand Pattern */}
          <AnalyticsChartCard
            title="Seasonal demand patterns"
            subtitle={
              isAdmin
                ? "Average job demand by calendar month to anticipate peak workload periods"
                : "Relative seasonal demand index by month (100% = typical month)"
            }
            className="lg:col-span-6"
          >
            {!vm.hasSufficientSeasonalHistory ? (
              <AnalyticsEmptyChart
                icon={<Calendar className="h-5 w-5" />}
                title="Seasonal baseline still building"
                description="At least 4 distinct calendar months of recorded activity are needed to identify seasonal peaks reliably."
              />
            ) : (
              <AnalyticsChartFrame height={270}>
                <BarChart
                  data={vm.seasonalProfile}
                  margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 11, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickFormatter={(v) => (isAdmin ? String(v) : `${v}%`)}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val, _key, item) => {
                          const row = item.payload as
                            | {
                                relativeIndex?: number;
                                topCategoryName?: string | null;
                              }
                            | undefined;
                          const topCat = row?.topCategoryName
                            ? ` · Top: ${row.topCategoryName}`
                            : "";
                          if (isAdmin) {
                            const idxNote = row?.relativeIndex
                              ? ` (${row.relativeIndex}% of avg)`
                              : "";
                            return `${val} avg jobs${idxNote}${topCat}`;
                          }
                          return `${val}% of typical month${topCat}`;
                        }}
                      />
                    }
                  />
                  <Bar
                    dataKey={isAdmin ? "avgJobs" : "relativeIndex"}
                    name={isAdmin ? "Avg monthly jobs" : "Seasonal index"}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={24}
                  >
                    {vm.seasonalProfile.map((entry) => (
                      <Cell
                        key={entry.month}
                        fill={
                          entry.relativeIndex >= 115
                            ? ANALYTICS_COLORS.amber
                            : ANALYTICS_COLORS.sky
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>

          {/* Supply vs Demand & Underserved Opportunities */}
          <AnalyticsChartCard
            title={
              isAdmin
                ? "Supply vs. demand & underserved categories"
                : "Demand vs. competition balance by category"
            }
            subtitle={
              isAdmin
                ? "Comparing total customer demand against verified and currently available professionals"
                : "Comparing each trade's demand share (%) against professional supply share (%) to spot lower-competition opportunities"
            }
            className="lg:col-span-12"
            headerRight={
              <AnalyticsLegend
                items={
                  isAdmin
                    ? [
                        {
                          label: "Total job requests",
                          color: ANALYTICS_COLORS.teal,
                          shape: "square",
                        },
                        {
                          label: "Verified pros",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                        {
                          label: "Available pros",
                          color: ANALYTICS_COLORS.sky,
                          shape: "square",
                        },
                      ]
                    : [
                        {
                          label: "Demand share (%)",
                          color: ANALYTICS_COLORS.teal,
                          shape: "square",
                        },
                        {
                          label: "Pro supply share (%)",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                      ]
                }
              />
            }
          >
            {supplyDemandChartData.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<Layers className="h-5 w-5" />}
                title="No supply or demand records yet"
                description="Once active categories have customer jobs or verified professionals, supply-demand balance will appear here."
              />
            ) : (
              <div className="space-y-5">
                <AnalyticsChartFrame height={270}>
                  <BarChart
                    data={supplyDemandChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                    barGap={4}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      dataKey="categoryName"
                      tickFormatter={(v) => truncateLabel(String(v), 13)}
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickFormatter={(v) => (isAdmin ? String(v) : `${v}%`)}
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                      width={40}
                    />
                    <Tooltip
                      cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val) =>
                            isAdmin ? formatNumberPk(val) : `${val}%`
                          }
                        />
                      }
                    />
                    <Bar
                      dataKey={isAdmin ? "totalJobs" : "demandSharePct"}
                      name={isAdmin ? "Total requests" : "Demand share"}
                      fill={ANALYTICS_COLORS.teal}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={22}
                    />
                    <Bar
                      dataKey={isAdmin ? "approvedPros" : "supplySharePct"}
                      name={isAdmin ? "Verified pros" : "Pro supply share"}
                      fill={ANALYTICS_COLORS.primary}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={22}
                    />
                    {isAdmin && (
                      <Bar
                        dataKey="availablePros"
                        name="Available pros"
                        fill={ANALYTICS_COLORS.sky}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={22}
                      />
                    )}
                  </BarChart>
                </AnalyticsChartFrame>

                {/* Detailed Opportunity Table */}
                <div className="overflow-x-auto border-t border-[var(--border)] pt-3">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                        <th className="py-2 pr-3 font-medium">Category</th>
                        {isAdmin ? (
                          <>
                            <th className="py-2 px-2 text-right font-medium">
                              Requests
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Open now
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Verified pros
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Available
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Jobs / pro
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Avg ticket
                            </th>
                            <th className="py-2 pl-2 text-right font-medium">
                              Momentum
                            </th>
                          </>
                        ) : (
                          <>
                            <th className="py-2 px-2 text-right font-medium">
                              Demand share
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Supply share
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Revenue share
                            </th>
                            <th className="py-2 px-2 text-right font-medium">
                              Competition
                            </th>
                            <th className="py-2 pl-2 text-right font-medium">
                              Momentum
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {vm.categorySummaries.map((cat) => (
                        <tr
                          key={cat.categoryId}
                          className="hover:bg-[var(--surface-muted)]/40"
                        >
                          <td className="py-2.5 pr-3 font-medium text-[var(--text)]">
                            <span className="inline-flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: cat.color }}
                              />
                              {cat.categoryName}
                            </span>
                          </td>
                          {isAdmin ? (
                            <>
                              <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                                {formatNumberPk(cat.totalJobs)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                                {formatNumberPk(cat.openJobs)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text)]">
                                {formatNumberPk(cat.approvedPros)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                                {formatNumberPk(cat.availablePros)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums">
                                {cat.demandToSupplyRatio !== null ? (
                                  <span
                                    className={cn(
                                      "font-semibold",
                                      cat.demandToSupplyRatio >= 2
                                        ? "text-[var(--accent-ink)]"
                                        : "text-[var(--text)]"
                                    )}
                                  >
                                    {cat.demandToSupplyRatio.toFixed(1)}x
                                  </span>
                                ) : (
                                  <span className="text-[var(--text-muted)]">
                                    —
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                                {cat.avgJobValuePkr > 0
                                  ? formatPkrExact(cat.avgJobValuePkr)
                                  : "—"}
                              </td>
                              <td className="py-2.5 pl-2 text-right">
                                <TrendBadge
                                  direction={cat.trendDirection}
                                  growthPct={cat.growthPct}
                                />
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                                {cat.demandSharePct}%
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                                {cat.supplySharePct}%
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text)]">
                                {cat.revenueSharePct}%
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                <CompetitionBadge level={cat.competitionLevel} />
                              </td>
                              <td className="py-2.5 pl-2 text-right">
                                <TrendBadge
                                  direction={cat.trendDirection}
                                  growthPct={cat.growthPct}
                                />
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </AnalyticsChartCard>
        </div>
      </section>

      {/* ================================================================ */}
      {/* SECTION E: Geographic Service Demand & Supply                    */}
      {/* ================================================================ */}
      <section aria-label="Geographic demand distribution" className="space-y-5">
        <AnalyticsSectionHeader
          title="Geographic demand hotspots"
          subtitle={
            isAdmin
              ? "Service areas ranked by job volume alongside verified professional coverage."
              : "Lahore service areas ranked by share of customer demand and local competition level."
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <AnalyticsChartCard
            title={
              isAdmin
                ? "Demand vs. professionals by service area"
                : "Top service areas by demand share"
            }
            subtitle={
              isAdmin
                ? "Top service areas comparing total job requests against verified professionals"
                : "Share of customer requests (%) across Lahore neighborhoods"
            }
            className="lg:col-span-7"
            headerRight={
              <AnalyticsLegend
                items={
                  isAdmin
                    ? [
                        {
                          label: "Total jobs",
                          color: ANALYTICS_COLORS.sky,
                          shape: "square",
                        },
                        {
                          label: "Verified pros",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                      ]
                    : [
                        {
                          label: "Demand share (%)",
                          color: ANALYTICS_COLORS.sky,
                          shape: "square",
                        },
                        {
                          label: "Pro coverage share (%)",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                      ]
                }
              />
            }
          >
            {topAreaDemand.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<MapPin className="h-5 w-5" />}
                title="No geographic area activity yet"
                description="Service area demand and coverage charts appear once jobs or professionals are assigned to areas."
              />
            ) : (
              <AnalyticsChartFrame height={270}>
                <BarChart
                  data={topAreaDemand}
                  margin={{ top: 10, right: 10, left: -12, bottom: 4 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="areaName"
                    tickFormatter={(v) => truncateLabel(String(v), 12)}
                    tick={{ fontSize: 11, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickFormatter={(v) => (isAdmin ? String(v) : `${v}%`)}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val) =>
                          isAdmin ? formatNumberPk(val) : `${val}%`
                        }
                      />
                    }
                  />
                  <Bar
                    dataKey={isAdmin ? "totalJobs" : "demandSharePct"}
                    name={isAdmin ? "Total jobs" : "Demand share"}
                    fill={ANALYTICS_COLORS.sky}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey={isAdmin ? "approvedPros" : "supplySharePct"}
                    name={isAdmin ? "Verified pros" : "Pro coverage share"}
                    fill={ANALYTICS_COLORS.primary}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                  />
                </BarChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>

          <AnalyticsChartCard
            title="Area demand directory"
            subtitle={
              isAdmin
                ? "Recent 90-day demand, open jobs, and pro coverage"
                : "Highest-demand neighborhoods and local competition level"
            }
            className="lg:col-span-5"
          >
            {topAreaDemand.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<MapPin className="h-5 w-5" />}
                title="No area records"
                description="Service area statistics will display here as jobs are posted."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-2 pr-2 font-medium">Area</th>
                      {isAdmin ? (
                        <>
                          <th className="py-2 px-2 text-right font-medium">
                            Jobs
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            90d
                          </th>
                          <th className="py-2 pl-2 text-right font-medium">
                            Pros
                          </th>
                        </>
                      ) : (
                        <>
                          <th className="py-2 px-2 text-right font-medium">
                            Share
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            Demand
                          </th>
                          <th className="py-2 pl-2 text-right font-medium">
                            Competition
                          </th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {topAreaDemand.map((area) => (
                      <tr
                        key={area.areaId}
                        className="hover:bg-[var(--surface-muted)]/40"
                      >
                        <td className="py-2.5 pr-2 font-medium text-[var(--text)]">
                          {area.areaName}
                        </td>
                        {isAdmin ? (
                          <>
                            <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                              {formatNumberPk(area.totalJobs)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                              {formatNumberPk(area.jobsLast90d)}
                            </td>
                            <td className="py-2.5 pl-2 text-right tabular-nums text-[var(--text)]">
                              {formatNumberPk(area.approvedPros)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                              {area.demandSharePct}%
                            </td>
                            <td className="py-2.5 px-2 text-right">
                              <DemandTierBadge tier={area.demandTier} />
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <CompetitionBadge level={area.competitionLevel} />
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AnalyticsChartCard>
        </div>
      </section>

      {/* ================================================================ */}
      {/* ADMIN-ONLY SECTION: Platform User & Supply Growth                */}
      {/* ================================================================ */}
      {isAdmin && payload.adminContext && (
        <section
          aria-label="Platform user and supply growth"
          className="space-y-5"
        >
          <AnalyticsSectionHeader
            title="Marketplace acquisition & growth"
            subtitle="Monthly customer versus verified professional registration trends across the last 12 months."
          />

          <AnalyticsChartCard
            title="Customer vs. professional monthly signups"
            subtitle="Tracks how platform demand (customers) scales alongside service supply (approved professionals)"
            headerRight={
              <AnalyticsLegend
                items={[
                  {
                    label: "Customers",
                    color: ANALYTICS_COLORS.sky,
                    shape: "square",
                  },
                  {
                    label: "Approved professionals",
                    color: ANALYTICS_COLORS.primary,
                    shape: "square",
                  },
                ]}
              />
            }
            footer={
              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
                <span>
                  Total accounts:{" "}
                  <strong className="tabular-nums text-[var(--text)]">
                    {formatNumberPk(payload.adminContext.totalUsers)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Customers:{" "}
                  <strong className="tabular-nums text-[var(--text)]">
                    {formatNumberPk(payload.adminContext.totalCustomers)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Approved pros:{" "}
                  <strong className="tabular-nums text-[var(--text)]">
                    {formatNumberPk(payload.adminContext.totalApprovedPros)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Pending review:{" "}
                  <strong className="tabular-nums text-[var(--text)]">
                    {formatNumberPk(payload.adminContext.pendingApplications)}
                  </strong>
                </span>
              </div>
            }
          >
            {!hasAdminUserGrowth ? (
              <AnalyticsEmptyChart
                icon={<Users className="h-5 w-5" />}
                title="No user signups recorded in the last 12 months"
                description="Monthly customer and professional registration trends will appear here as new accounts join."
              />
            ) : (
              <AnalyticsChartFrame height={270}>
                <BarChart
                  data={payload.adminContext.monthlyUserGrowth}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ANALYTICS_COLORS.grid}
                  />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={<AnalyticsTooltip />}
                  />
                  <Bar
                    dataKey="newCustomers"
                    name="Customers"
                    fill={ANALYTICS_COLORS.sky}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="newPros"
                    name="Approved professionals"
                    fill={ANALYTICS_COLORS.primary}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>
        </section>
      )}
    </div>
  );
}
