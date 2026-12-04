"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Briefcase,
  CheckCircle2,
  Layers,
  PieChart as PieChartIcon,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AdminAnalyticsData,
  AdminAnalyticsRange,
} from "@/lib/analytics/types";
import { cn } from "@/components/ui/cn";
import { ErrorState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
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
import { useLanguage } from "@/lib/i18n/LanguageContext";

const RANGE_OPTIONS: readonly { key: AdminAnalyticsRange; label: string }[] = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "all", label: "All Time" },
];

const RANGE_LABELS: Record<AdminAnalyticsRange, string> = {
  "7d": "last 7 days",
  "30d": "last 30 days",
  all: "all time",
};

export function AdminAnalyticsSection({
  variant = "overview",
}: {
  variant?: "overview" | "analytics";
}) {
  const { pick } = useLanguage();
  const [range, setRange] = useState<AdminAnalyticsRange>(
    variant === "analytics" ? "all" : "30d"
  );
  const [reloadToken, setReloadToken] = useState(0);
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleRangeChange = useCallback(
    (nextRange: AdminAnalyticsRange) => {
      if (nextRange === range) return;
      setLoading(true);
      setError(null);
      setRange(nextRange);
    },
    [range]
  );

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          `/api/admin/analytics?range=${encodeURIComponent(range)}`,
          { cache: "no-store", signal: controller.signal }
        );
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          throw new Error(
            body?.error ?? `Failed to load analytics (${response.status}).`
          );
        }
        const payload = (await response.json()) as AdminAnalyticsData;
        if (!controller.signal.aborted) {
          setData(payload);
          setError(null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load platform analytics."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [range, reloadToken]);

  const hasGrowthData =
    data !== null &&
    data.growthTrend.some((p) => p.newJobs > 0 || p.newUsers > 0);
  const hasMonthlyRegData =
    data !== null &&
    data.monthlyGrowth.some((p) => p.newCustomers > 0 || p.newPros > 0);
  const hasMonthlyRevData =
    data !== null &&
    data.monthlyGrowth.some(
      (p) => p.gmvPkr > 0 || p.completedJobs > 0 || p.newJobs > 0
    );
  const hasSupplyDemandData =
    data !== null && data.supplyVsDemand.length > 0;
  const hasCategoryJobActivity =
    data !== null && data.supplyVsDemand.some((c) => c.totalJobs > 0);
  const hasStatusData =
    data !== null && data.totalJobsInBreakdown > 0;
  const nonZeroStatusSlices =
    data?.jobStatusBreakdown.filter((s) => s.count > 0) ?? [];

  const rangeSubtitle = RANGE_LABELS[range];

  return (
    <section aria-label="Platform analytics" className="space-y-6">
      <AnalyticsSectionHeader
        title={
          variant === "analytics"
            ? pick("Marketplace KPIs & growth trends", "مارکیٹ پلیس KPIs اور ترقی کے رجحانات")
            : pick("Platform analytics", "پلیٹ فارم تجزیات")
        }
        subtitle={pick(
          `Marketplace GMV, job fill efficiency, user acquisition, and category balance (${rangeSubtitle}).`,
          "مارکیٹ پلیس کل حجم، کاموں کی تکمیل، نئے صارفین اور کیٹیگری کارکردگی۔"
        )}
        action={
          <div className="flex flex-wrap items-center gap-3">
            {variant === "overview" && (
              <div className="hidden items-center gap-2.5 text-xs font-medium sm:flex">
                <Link
                  href="/admin/analytics"
                  className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                >
                  {pick("Full analytics", "مکمل تجزیات")}
                  <ArrowUpRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span aria-hidden="true" className="text-[var(--border-strong)]">
                  ·
                </span>
                <Link
                  href="/admin/insights"
                  className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                >
                  {pick("Insights", "بصیرت")}
                  <ArrowUpRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
            <AnalyticsSegmentedFilter
              ariaLabel={pick("Analytics date range", "دورانیہ منتخب کریں")}
              options={RANGE_OPTIONS}
              value={range}
              onChange={handleRangeChange}
            />
          </div>
        }
      />

      {error && (
        <ErrorState
          title="Could not load platform analytics"
          message={error}
          onRetry={handleRetry}
        />
      )}

      {/* Initial loading skeleton */}
      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[340px] animate-pulse rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] lg:col-span-12" />
            <div className="h-[340px] animate-pulse rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] lg:col-span-7" />
            <div className="h-[340px] animate-pulse rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] lg:col-span-5" />
          </div>
        </div>
      ) : (
        data && (
          <div
            className={cn(
              "space-y-6 transition-opacity duration-150",
              loading ? "opacity-65" : "opacity-100"
            )}
          >
            {/* Modern KPI Cards matching StatCard design language */}
            <div
              className={
                variant === "analytics"
                  ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              }
            >
              <AnalyticsKpiCard
                label={pick("Total GMV (PKR)", "کل حجم (روپے)")}
                value={formatPkrExact(data.totalGmvPkr)}
                subtitle={
                  data.completedJobsCount > 0
                    ? pick(
                        `${formatNumberPk(data.completedJobsCount)} completed · Avg ${formatPkrExact(
                          data.avgJobValuePkr
                        )}`,
                        `${formatNumberPk(data.completedJobsCount)} مکمل · اوسط ${formatPkrExact(
                          data.avgJobValuePkr
                        )}`
                      )
                    : pick(`0 completed jobs (${rangeSubtitle})`, "0 مکمل کام")
                }
                icon={<Banknote className="h-5 w-5" />}
                accent="emerald"
              />

              <AnalyticsKpiCard
                label={pick("Job fill rate", "کام تفویض شرح")}
                value={`${data.jobFillRatePct}%`}
                subtitle={pick(
                  `${formatNumberPk(
                    data.filledJobsCount
                  )} of ${formatNumberPk(data.postedJobsCount)} posted filled · ${
                    data.completionRatePct
                  }% completed`,
                  `${formatNumberPk(data.postedJobsCount)} میں سے ${formatNumberPk(
                    data.filledJobsCount
                  )} تفویض · ${data.completionRatePct}% مکمل`
                )}
                icon={<CheckCircle2 className="h-5 w-5" />}
                accent="teal"
              />

              <AnalyticsKpiCard
                label={pick("Marketplace users", "پلیٹ فارم صارفین")}
                value={
                  <span className="inline-flex flex-wrap items-baseline gap-1.5">
                    <span>{formatNumberPk(data.verifiedProsCount)}</span>
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      {pick("Pros", "ماہرین")}
                    </span>
                    <span className="text-[var(--border-strong)]">/</span>
                    <span>{formatNumberPk(data.activeCustomersCount)}</span>
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      {pick("Cust.", "صارفین")}
                    </span>
                  </span>
                }
                subtitle={pick(
                  `+${formatNumberPk(
                    data.newUsersInRange
                  )} signups (${data.newCustomersInRange} cust · ${
                    data.newProsInRange
                  } pros)`,
                  `+${formatNumberPk(data.newUsersInRange)} نئے اکاؤنٹس`
                )}
                icon={<Users className="h-5 w-5" />}
                accent="sky"
                href="/admin/users"
              />

              <AnalyticsKpiCard
                label={pick("Pending actions", "زیرِ التواء معاملات")}
                value={formatNumberPk(data.pendingActionsCount)}
                subtitle={
                  data.pendingActionsCount === 0
                    ? pick("All moderation queues clear", "کوئی زیرِ التواء معاملہ نہیں")
                    : pick(
                        `${data.pendingVerificationsCount} applications · ${
                          data.disputedJobsCount + data.openReportsCount
                        } disputes/reports`,
                        `${data.pendingVerificationsCount} درخواستیں · ${
                          data.disputedJobsCount + data.openReportsCount
                        } تنازعات/رپورٹس`
                      )
                }
                icon={<AlertTriangle className="h-5 w-5" />}
                accent={data.pendingActionsCount > 0 ? "amber" : "emerald"}
                href={
                  data.pendingVerificationsCount > 0
                    ? "/admin/applications"
                    : "/admin/disputes"
                }
                badge={
                  data.pendingActionsCount > 0 ? (
                    <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
                      {pick("Needs review", "جائزہ درکار")}
                    </span>
                  ) : null
                }
              />

              {variant === "analytics" && (
                <>
                  <AnalyticsKpiCard
                    label="Pro engagement"
                    value={formatNumberPk(data.activeQuotingProsCount)}
                    subtitle={`Active quoting pros · Avg ${data.avgOffersPerJob} offers / posted job`}
                    icon={<UserCheck className="h-5 w-5" />}
                    accent="violet"
                  />

                  <AnalyticsKpiCard
                    label="Avg. completed job value"
                    value={
                      data.completedJobsCount > 0
                        ? formatPkrExact(data.avgJobValuePkr)
                        : "—"
                    }
                    subtitle={`Across ${formatNumberPk(
                      data.completedJobsCount
                    )} completed jobs (${rangeSubtitle})`}
                    icon={<Briefcase className="h-5 w-5" />}
                    accent="emerald"
                  />
                </>
              )}
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Overview mode: Short-term Platform Growth Trend (12 cols) */}
              {variant === "overview" && (
                <AnalyticsChartCard
                  title="Platform growth trend"
                  subtitle={
                    data.growthTrendGranularity === "daily"
                      ? "Daily new jobs posted and new user signups over the last 7 days"
                      : "Weekly new jobs posted and new user signups across the platform"
                  }
                  className="lg:col-span-12"
                  headerRight={
                    <AnalyticsLegend
                      items={[
                        { label: "New jobs", color: ANALYTICS_COLORS.primary },
                        { label: "New users", color: ANALYTICS_COLORS.teal },
                      ]}
                    />
                  }
                >
                  {!hasGrowthData ? (
                    <AnalyticsEmptyChart
                      icon={<TrendingUp className="h-5 w-5" />}
                      title="No platform growth activity in this period"
                      description="New job postings and user registrations for the selected timeframe will appear here."
                    />
                  ) : (
                    <AnalyticsChartFrame height={270}>
                      <AreaChart
                        data={data.growthTrend}
                        margin={{ top: 10, right: 12, left: -14, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="prolinkJobsFill"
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
                            id="prolinkUsersFill"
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
                          dataKey="label"
                          tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                          axisLine={false}
                          tickLine={false}
                          width={38}
                        />
                        <Tooltip content={<AnalyticsTooltip />} />
                        <Area
                          type="monotone"
                          dataKey="newJobs"
                          name="New jobs"
                          stroke={ANALYTICS_COLORS.primary}
                          strokeWidth={2.5}
                          fill="url(#prolinkJobsFill)"
                          activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
                        />
                        <Area
                          type="monotone"
                          dataKey="newUsers"
                          name="New users"
                          stroke={ANALYTICS_COLORS.teal}
                          strokeWidth={2}
                          fill="url(#prolinkUsersFill)"
                          activeDot={{ r: 4, fill: ANALYTICS_COLORS.teal }}
                        />
                      </AreaChart>
                    </AnalyticsChartFrame>
                  )}
                </AnalyticsChartCard>
              )}

              {/* Monthly GMV & Job Completion Trend (both views, expanded in analytics) */}
              <AnalyticsChartCard
                title="Monthly GMV & job activity"
                subtitle="12-month platform revenue (PKR) paired with posted and completed job volume"
                className={
                  variant === "analytics" ? "lg:col-span-7" : "lg:col-span-7"
                }
                headerRight={
                  <AnalyticsLegend
                    items={[
                      {
                        label: "GMV (PKR)",
                        color: ANALYTICS_COLORS.primary,
                        shape: "square",
                      },
                      {
                        label: "Jobs posted",
                        color: ANALYTICS_COLORS.sky,
                        shape: "circle",
                      },
                      {
                        label: "Completed",
                        color: ANALYTICS_COLORS.teal,
                        shape: "circle",
                      },
                    ]}
                  />
                }
              >
                {!hasMonthlyRevData ? (
                  <AnalyticsEmptyChart
                    icon={<Banknote className="h-5 w-5" />}
                    title="No monthly job or GMV history yet"
                    description="As jobs are posted and completed across months, platform GMV and completion trends will display here."
                  />
                ) : (
                  <AnalyticsChartFrame height={275}>
                    <ComposedChart
                      data={data.monthlyGrowth}
                      margin={{ top: 10, right: 8, left: -4, bottom: 0 }}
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
                        yAxisId="gmv"
                        tickFormatter={(val) => formatPkrCompact(Number(val))}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        width={48}
                      />
                      <YAxis
                        yAxisId="count"
                        orientation="right"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        width={30}
                      />
                      <Tooltip
                        cursor={{
                          fill: ANALYTICS_COLORS.hoverFill,
                          opacity: 0.6,
                        }}
                        content={
                          <AnalyticsTooltip
                            labelFormatter={(lbl) => {
                              const match = data.monthlyGrowth.find(
                                (m) => m.monthLabel === String(lbl)
                              );
                              return match?.fullLabel ?? String(lbl);
                            }}
                            valueFormatter={(val, key) =>
                              key === "gmvPkr"
                                ? formatPkrExact(val)
                                : `${formatNumberPk(val)} ${
                                    val === 1 ? "job" : "jobs"
                                  }`
                            }
                          />
                        }
                      />
                      <Bar
                        yAxisId="gmv"
                        dataKey="gmvPkr"
                        name="GMV"
                        fill={ANALYTICS_COLORS.primary}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={30}
                      />
                      <Line
                        yAxisId="count"
                        type="monotone"
                        dataKey="newJobs"
                        name="Jobs posted"
                        stroke={ANALYTICS_COLORS.sky}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4, fill: ANALYTICS_COLORS.sky }}
                      />
                      <Line
                        yAxisId="count"
                        type="monotone"
                        dataKey="completedJobs"
                        name="Completed"
                        stroke={ANALYTICS_COLORS.teal}
                        strokeWidth={2.5}
                        dot={{
                          r: 3.5,
                          fill: "#FFFFFF",
                          stroke: ANALYTICS_COLORS.teal,
                          strokeWidth: 2,
                        }}
                        activeDot={{ r: 5, fill: ANALYTICS_COLORS.teal }}
                      />
                    </ComposedChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* Job Status Breakdown Donut (5 cols) */}
              <AnalyticsChartCard
                title="Job status breakdown"
                subtitle={`Distribution across lifecycle states (${rangeSubtitle})`}
                className="lg:col-span-5"
              >
                {!hasStatusData ? (
                  <AnalyticsEmptyChart
                    icon={<PieChartIcon className="h-5 w-5" />}
                    title="No posted jobs in this period"
                    description="Posted jobs categorized as Open, In Progress, Completed, or Cancelled will appear here."
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="relative">
                      <AnalyticsChartFrame height={225}>
                        <PieChart>
                          <Pie
                            data={nonZeroStatusSlices}
                            dataKey="count"
                            nameKey="status"
                            cx="50%"
                            cy="50%"
                            innerRadius={62}
                            outerRadius={90}
                            paddingAngle={nonZeroStatusSlices.length > 1 ? 3 : 0}
                            strokeWidth={0}
                          >
                            {nonZeroStatusSlices.map((slice) => (
                              <Cell key={slice.status} fill={slice.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={
                              <AnalyticsTooltip
                                valueFormatter={(val) => {
                                  const pct =
                                    data.totalJobsInBreakdown > 0
                                      ? Math.round(
                                          (val / data.totalJobsInBreakdown) * 100
                                        )
                                      : 0;
                                  return `${formatNumberPk(val)} (${pct}%)`;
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
                          {formatNumberPk(data.totalJobsInBreakdown)}
                        </span>
                        <span className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">
                          Total jobs
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
                      {data.jobStatusBreakdown.map((slice) => {
                        const pct =
                          data.totalJobsInBreakdown > 0
                            ? Math.round(
                                (slice.count / data.totalJobsInBreakdown) * 100
                              )
                            : 0;
                        return (
                          <div
                            key={slice.status}
                            className="flex items-center justify-between rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2 text-[var(--text-muted)]">
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: slice.color }}
                              />
                              <span className="truncate font-medium text-[var(--text)]">
                                {slice.status}
                              </span>
                            </span>
                            <span className="font-semibold tabular-nums text-[var(--text)]">
                              {slice.count}
                              <span className="ml-1 font-normal text-[var(--text-muted)]">
                                ({pct}%)
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </AnalyticsChartCard>

              {/* Monthly User Registrations: Customers vs. Professionals */}
              <AnalyticsChartCard
                title="Monthly user growth: customers vs. pros"
                subtitle="12-month registration trend separating customer demand from verified professional supply"
                className="lg:col-span-6"
                headerRight={
                  <AnalyticsLegend
                    items={[
                      {
                        label: "Customers",
                        color: ANALYTICS_COLORS.sky,
                        shape: "square",
                      },
                      {
                        label: "Verified pros",
                        color: ANALYTICS_COLORS.primary,
                        shape: "square",
                      },
                    ]}
                  />
                }
              >
                {!hasMonthlyRegData ? (
                  <AnalyticsEmptyChart
                    icon={<Users className="h-5 w-5" />}
                    title="No registrations recorded in the last 12 months"
                    description="Customer and professional monthly registration bars will populate as users sign up."
                  />
                ) : (
                  <AnalyticsChartFrame height={260}>
                    <BarChart
                      data={data.monthlyGrowth}
                      margin={{ top: 10, right: 8, left: -14, bottom: 0 }}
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
                        cursor={{
                          fill: ANALYTICS_COLORS.hoverFill,
                          opacity: 0.6,
                        }}
                        content={
                          <AnalyticsTooltip
                            labelFormatter={(lbl) => {
                              const match = data.monthlyGrowth.find(
                                (m) => m.monthLabel === String(lbl)
                              );
                              return match?.fullLabel ?? String(lbl);
                            }}
                          />
                        }
                      />
                      <Bar
                        dataKey="newCustomers"
                        name="Customers"
                        fill={ANALYTICS_COLORS.sky}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={20}
                      />
                      <Bar
                        dataKey="newPros"
                        name="Verified pros"
                        fill={ANALYTICS_COLORS.primary}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={20}
                      />
                    </BarChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* Supply vs. Demand by Category */}
              <AnalyticsChartCard
                title="Supply vs. demand by category"
                subtitle={
                  variant === "analytics"
                    ? `Total jobs, completed jobs, and verified pros across top trades (${rangeSubtitle})`
                    : `Open jobs compared against verified professionals across active categories (${rangeSubtitle})`
                }
                className="lg:col-span-6"
                headerRight={
                  <AnalyticsLegend
                    items={
                      variant === "analytics"
                        ? [
                            {
                              label: "Total jobs",
                              color: ANALYTICS_COLORS.teal,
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
                              label: "Open jobs",
                              color: ANALYTICS_COLORS.teal,
                              shape: "square",
                            },
                            {
                              label: "Verified pros",
                              color: ANALYTICS_COLORS.primary,
                              shape: "square",
                            },
                          ]
                    }
                  />
                }
              >
                {!hasSupplyDemandData ? (
                  <AnalyticsEmptyChart
                    icon={<Layers className="h-5 w-5" />}
                    title="No category supply or demand data yet"
                    description="Once verified professionals or jobs exist in active trade categories, the comparison will appear here."
                  />
                ) : (
                  <AnalyticsChartFrame height={260}>
                    <BarChart
                      data={data.supplyVsDemand}
                      margin={{ top: 10, right: 8, left: -14, bottom: 4 }}
                      barGap={4}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={ANALYTICS_COLORS.grid}
                      />
                      <XAxis
                        dataKey="categoryName"
                        tickFormatter={(val) => truncateLabel(String(val), 11)}
                        tick={{ fontSize: 11, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        width={36}
                      />
                      <Tooltip
                        cursor={{
                          fill: ANALYTICS_COLORS.hoverFill,
                          opacity: 0.6,
                        }}
                        content={<AnalyticsTooltip />}
                      />
                      <Bar
                        dataKey={
                          variant === "analytics" ? "totalJobs" : "openJobs"
                        }
                        name={
                          variant === "analytics" ? "Total jobs" : "Open jobs"
                        }
                        fill={ANALYTICS_COLORS.teal}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={22}
                      />
                      <Bar
                        dataKey="verifiedPros"
                        name="Verified pros"
                        fill={ANALYTICS_COLORS.primary}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={22}
                      />
                    </BarChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* Analytics page extra: Category Activity & Revenue Table */}
              {variant === "analytics" && hasCategoryJobActivity && (
                <AnalyticsChartCard
                  title="Category activity & GMV breakdown"
                  subtitle={`Most active service categories with job volume, completions, and agreed PKR value (${rangeSubtitle})`}
                  className="lg:col-span-12"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                          <th className="py-2 pr-3 font-medium">Category</th>
                          <th className="py-2 px-2 text-right font-medium">
                            Total jobs
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            Open
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            Completed
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            Verified pros
                          </th>
                          <th className="py-2 pl-2 text-right font-medium">
                            GMV (PKR)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {data.supplyVsDemand.map((row) => (
                          <tr
                            key={row.categoryId}
                            className="hover:bg-[var(--surface-muted)]/40"
                          >
                            <td className="py-2.5 pr-3 font-medium text-[var(--text)]">
                              {row.categoryName}
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                              {formatNumberPk(row.totalJobs)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                              {formatNumberPk(row.openJobs)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text)]">
                              {formatNumberPk(row.completedJobs)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text)]">
                              {formatNumberPk(row.verifiedPros)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-[var(--text)]">
                              {row.gmvPkr > 0
                                ? formatPkrExact(row.gmvPkr)
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </AnalyticsChartCard>
              )}
            </div>
          </div>
        )
      )}
    </section>
  );
}
