"use client";

import { useCallback, useEffect, useState } from "react";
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
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Layers,
  PieChart as PieChartIcon,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import type {
  AdminAnalyticsData,
  AdminAnalyticsRange,
} from "@/lib/analytics/types";
import { cn } from "@/components/ui/cn";
import {
  ANALYTICS_COLORS,
  AnalyticsChartCard,
  AnalyticsChartFrame,
  AnalyticsEmptyChart,
  AnalyticsKpiCard,
  AnalyticsSectionHeader,
  AnalyticsTooltip,
  formatPkrExact,
} from "@/components/analytics/analytics-primitives";

const RANGE_OPTIONS: { key: AdminAnalyticsRange; label: string }[] = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "all", label: "All Time" },
];

const RANGE_LABELS: Record<AdminAnalyticsRange, string> = {
  "7d": "last 7 days",
  "30d": "last 30 days",
  all: "all time",
};

function truncateCategory(name: string, maxLen = 12): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

export function AdminAnalyticsSection() {
  const [range, setRange] = useState<AdminAnalyticsRange>("30d");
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
  const hasSupplyDemandData =
    data !== null && data.supplyVsDemand.length > 0;
  const hasStatusData =
    data !== null && data.totalJobsInBreakdown > 0;
  const nonZeroStatusSlices =
    data?.jobStatusBreakdown.filter((s) => s.count > 0) ?? [];

  const rangeSubtitle = RANGE_LABELS[range];

  return (
    <section
      aria-label="Platform analytics"
      className="space-y-5 rounded-2xl border border-gray-200/70 bg-[#F8FAF9] p-4 sm:p-5"
    >
      <AnalyticsSectionHeader
        title="Platform Analytics"
        subtitle={`Marketplace GMV, job fill efficiency, category balance, and growth (${rangeSubtitle}).`}
        action={
          <div
            role="group"
            aria-label="Analytics date range"
            className="inline-flex items-center rounded-full bg-gray-100 p-1"
          >
            {RANGE_OPTIONS.map((option) => {
              const active = range === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleRangeChange(option.key)}
                  className={cn(
                    "min-h-[32px] rounded-full px-3.5 text-xs whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5D3B]",
                    active
                      ? "bg-white font-semibold text-[#0B5D3B] shadow-sm"
                      : "font-medium text-gray-500 hover:text-gray-900"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-gray-200/80 bg-white p-5 sm:flex-row sm:items-center"
        >
          <div>
            <p className="text-sm font-semibold text-gray-900">
              Could not load analytics
            </p>
            <p className="mt-0.5 text-xs text-gray-500">{error}</p>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton on initial fetch */}
      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[132px] animate-pulse rounded-2xl border border-gray-200/80 bg-white p-5"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[360px] animate-pulse rounded-2xl border border-gray-200/80 bg-white lg:col-span-12" />
            <div className="h-[360px] animate-pulse rounded-2xl border border-gray-200/80 bg-white lg:col-span-7" />
            <div className="h-[360px] animate-pulse rounded-2xl border border-gray-200/80 bg-white lg:col-span-5" />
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
            {/* 4 KPI Number Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <AnalyticsKpiCard
                label="Total GMV (PKR)"
                value={formatPkrExact(data.totalGmvPkr)}
                subtitle={`${data.completedJobsCount} completed ${
                  data.completedJobsCount === 1 ? "job" : "jobs"
                } (${rangeSubtitle})`}
                icon={<Banknote className="h-4 w-4" />}
              />

              <AnalyticsKpiCard
                label="Job Fill Rate"
                value={`${data.jobFillRatePct}%`}
                subtitle={`${data.filledJobsCount} of ${data.postedJobsCount} posted jobs filled`}
                icon={<CheckCircle2 className="h-4 w-4" />}
                tone={data.jobFillRatePct > 0 ? "positive" : "default"}
              />

              <AnalyticsKpiCard
                label="Users Split"
                value={
                  <span className="inline-flex items-baseline gap-1.5">
                    <span>{data.verifiedProsCount.toLocaleString("en-PK")}</span>
                    <span className="text-xs font-medium text-gray-400">
                      Pros
                    </span>
                    <span className="text-gray-300">/</span>
                    <span>
                      {data.activeCustomersCount.toLocaleString("en-PK")}
                    </span>
                    <span className="text-xs font-medium text-gray-400">
                      Cust.
                    </span>
                  </span>
                }
                subtitle={`+${data.newUsersInRange} new user ${
                  data.newUsersInRange === 1 ? "signup" : "signups"
                } (${rangeSubtitle})`}
                icon={<Users className="h-4 w-4" />}
              />

              <AnalyticsKpiCard
                label="Pending Actions"
                value={data.pendingActionsCount.toLocaleString("en-PK")}
                subtitle={
                  data.pendingActionsCount === 0
                    ? "All queues clear"
                    : `${data.pendingVerificationsCount} verifications · ${
                        data.disputedJobsCount + data.openReportsCount
                      } disputes/reports`
                }
                icon={<AlertTriangle className="h-4 w-4" />}
                tone={data.pendingActionsCount > 0 ? "amber" : "default"}
                badge={
                  data.pendingActionsCount > 0 ? (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Needs review
                    </span>
                  ) : null
                }
              />
            </div>

            {/* 3 Charts Grid */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Platform Growth Trend (12 cols) */}
              <AnalyticsChartCard
                title="Platform Growth Trend"
                subtitle={
                  data.growthTrendGranularity === "daily"
                    ? "Daily new jobs posted and new user signups over the last 7 days"
                    : "Weekly new jobs posted and new user signups across the platform"
                }
                className="lg:col-span-12"
                headerRight={
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#0B5D3B]" />
                      New Jobs
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                      New Users
                    </span>
                  </div>
                }
              >
                {!hasGrowthData ? (
                  <AnalyticsEmptyChart
                    icon={<TrendingUp className="h-5 w-5" />}
                    title="No platform growth activity in this period"
                    description="New job postings and user registrations for the selected timeframe will appear here."
                  />
                ) : (
                  <AnalyticsChartFrame>
                    <AreaChart
                      data={data.growthTrend}
                      margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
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
                            stopOpacity={0.24}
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
                            stopColor={ANALYTICS_COLORS.positive}
                            stopOpacity={0.2}
                          />
                          <stop
                            offset="95%"
                            stopColor={ANALYTICS_COLORS.positive}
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
                        width={40}
                      />
                      <Tooltip content={<AnalyticsTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="newJobs"
                        name="New Jobs"
                        stroke={ANALYTICS_COLORS.primary}
                        strokeWidth={2.5}
                        fill="url(#prolinkJobsFill)"
                        activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
                      />
                      <Area
                        type="monotone"
                        dataKey="newUsers"
                        name="New Users"
                        stroke={ANALYTICS_COLORS.positive}
                        strokeWidth={2}
                        fill="url(#prolinkUsersFill)"
                        activeDot={{ r: 4, fill: ANALYTICS_COLORS.positive }}
                      />
                    </AreaChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* Supply vs. Demand by Category (7 cols) */}
              <AnalyticsChartCard
                title="Supply vs. Demand by Category"
                subtitle="Open jobs compared against verified professionals across top categories"
                className="lg:col-span-7"
                headerRight={
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#22C55E]" />
                      Open Jobs
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#0B5D3B]" />
                      Verified Pros
                    </span>
                  </div>
                }
              >
                {!hasSupplyDemandData ? (
                  <AnalyticsEmptyChart
                    icon={<Layers className="h-5 w-5" />}
                    title="No category supply or demand data yet"
                    description="Once verified professionals or open jobs exist in active trade categories, the comparison will appear here."
                  />
                ) : (
                  <AnalyticsChartFrame>
                    <BarChart
                      data={data.supplyVsDemand}
                      margin={{ top: 10, right: 8, left: -16, bottom: 4 }}
                      barGap={4}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={ANALYTICS_COLORS.grid}
                      />
                      <XAxis
                        dataKey="categoryName"
                        tickFormatter={(val) => truncateCategory(String(val))}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        width={40}
                      />
                      <Tooltip
                        cursor={{ fill: "#F8FAF9" }}
                        content={<AnalyticsTooltip />}
                      />
                      <Bar
                        dataKey="openJobs"
                        name="Open Jobs"
                        fill={ANALYTICS_COLORS.positive}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        dataKey="verifiedPros"
                        name="Verified Pros"
                        fill={ANALYTICS_COLORS.primary}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                    </BarChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* Job Status Breakdown (5 cols - Donut PieChart) */}
              <AnalyticsChartCard
                title="Job Status Breakdown"
                subtitle={`Distribution across job lifecycle states (${rangeSubtitle})`}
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
                      <AnalyticsChartFrame>
                        <PieChart>
                          <Pie
                            data={nonZeroStatusSlices}
                            dataKey="count"
                            nameKey="status"
                            cx="50%"
                            cy="50%"
                            innerRadius={68}
                            outerRadius={98}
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
                                  return `${val.toLocaleString("en-PK")} (${pct}%)`;
                                }}
                              />
                            }
                          />
                        </PieChart>
                      </AnalyticsChartFrame>

                      {/* Centered total inside Donut ring */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
                      >
                        <span className="text-3xl font-bold tracking-tight tabular-nums text-gray-900">
                          {data.totalJobsInBreakdown.toLocaleString("en-PK")}
                        </span>
                        <span className="mt-0.5 text-xs font-medium text-gray-500">
                          Total Jobs
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-gray-100 pt-3">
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
                            className="flex items-center justify-between rounded-xl bg-[#F8FAF9] px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2 text-gray-600">
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: slice.color }}
                              />
                              <span className="truncate">{slice.status}</span>
                            </span>
                            <span className="font-semibold tabular-nums text-gray-900">
                              {slice.count}
                              <span className="ml-1 font-normal text-gray-400">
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
            </div>
          </div>
        )
      )}
    </section>
  );
}
