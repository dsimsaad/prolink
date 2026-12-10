"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Layers,
  Percent,
  PieChart as PieChartIcon,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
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

  const platformRevenueSplit =
    data !== null
      ? [
          {
            name: pick(
              `ProLink Profit (${data.commissionRatePct}%)`,
              `پلیٹ فارم منافع (${data.commissionRatePct}%)`
            ),
            value: data.platformProfitPkr,
            pct: data.commissionRatePct,
            color: ANALYTICS_COLORS.primary,
          },
          {
            name: pick("Professional Profits (90%)", "پروفیشنلز کا حصہ (90%)"),
            value: data.proPayoutPkr,
            pct: 100 - data.commissionRatePct,
            color: ANALYTICS_COLORS.positive,
          },
        ]
      : [];

  const topProfitCategories =
    data !== null
      ? [...data.supplyVsDemand]
          .filter((c) => c.platformProfitPkr > 0)
          .sort((a, b) => b.platformProfitPkr - a.platformProfitPkr)
          .slice(0, 5)
      : [];

  return (
    <section aria-label="Platform analytics" className="space-y-6">
      {variant === "analytics" && (
        <AnalyticsSectionHeader
          title={pick("Marketplace KPIs & growth trends", "مارکیٹ پلیس KPIs اور ترقی کے رجحانات")}
          className="sm:items-center"
          action={
            <AnalyticsSegmentedFilter
              ariaLabel={pick("Analytics date range", "دورانیہ منتخب کریں")}
              options={RANGE_OPTIONS}
              value={range}
              onChange={handleRangeChange}
            />
          }
        />
      )}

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
          {variant === "analytics" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          )}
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
            {/* Compact Platform Profit Summary Strip (shown on the Admin Overview page) */}
            {variant === "overview" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <AnalyticsKpiCard
                  label={pick(
                    `ProLink profit (${data.commissionRatePct}% commission)`,
                    `ProLink منافع (${data.commissionRatePct}% کمیشن)`
                  )}
                  value={formatPkrExact(data.platformProfitPkr)}
                  icon={<Percent className="h-5 w-5" />}
                  accent="emerald"
                  href="/admin/analytics"
                />

                <AnalyticsKpiCard
                  label={pick("Gross job revenue (GMV)", "کل کام کی آمدنی (GMV)")}
                  value={formatPkrExact(data.totalGmvPkr)}
                  icon={<Banknote className="h-5 w-5" />}
                  accent="sky"
                  href="/admin/analytics"
                />

                <AnalyticsKpiCard
                  label={pick("Professional profits (90%)", "پروفیشنلز کا منافع (90%)")}
                  value={formatPkrExact(data.proPayoutPkr)}
                  icon={<Wallet className="h-5 w-5" />}
                  accent="teal"
                  href="/admin/analytics"
                />
              </div>
            )}

            {/* Modern KPI Cards (shown only on the dedicated Analytics page) */}
            {variant === "analytics" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <AnalyticsKpiCard
                  label={pick(
                    `ProLink profit (${data.commissionRatePct}% fee)`,
                    `ProLink منافع (${data.commissionRatePct}% کمیشن)`
                  )}
                  value={formatPkrExact(data.platformProfitPkr)}
                  icon={<Percent className="h-5 w-5" />}
                  accent="emerald"
                />

                <AnalyticsKpiCard
                  label={pick("Gross job revenue (GMV)", "کل آمدنی (GMV)")}
                  value={formatPkrExact(data.totalGmvPkr)}
                  icon={<Banknote className="h-5 w-5" />}
                  accent="teal"
                />

                <AnalyticsKpiCard
                  label={pick("Job fill rate", "کام تفویض شرح")}
                  value={`${data.jobFillRatePct}%`}
                  icon={<CheckCircle2 className="h-5 w-5" />}
                  accent="sky"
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
                  icon={<Users className="h-5 w-5" />}
                  accent="sky"
                  href="/admin/users"
                />

                <AnalyticsKpiCard
                  label={pick("Pending actions", "زیرِ التواء معاملات")}
                  value={formatNumberPk(data.pendingActionsCount)}
                  icon={<AlertTriangle className="h-5 w-5" />}
                  accent={data.pendingActionsCount > 0 ? "amber" : "emerald"}
                  href={
                    data.pendingVerificationsCount > 0
                      ? "/admin/applications"
                      : "/admin/disputes"
                  }
                  badge={
                    data.pendingActionsCount > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                        {pick("Needs review", "جائزہ درکار")}
                      </span>
                    ) : null
                  }
                />

                <AnalyticsKpiCard
                  label={pick("Pro engagement", "ماہرین کی سرگرمی")}
                  value={formatNumberPk(data.activeQuotingProsCount)}
                  icon={<UserCheck className="h-5 w-5" />}
                  accent="violet"
                />
              </div>
            )}

            {/* Charts Grid */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Overview mode: Short-term Platform Growth Trend (12 cols) */}
              {variant === "overview" && (
                <AnalyticsChartCard
                  title="Platform growth trend"
                  className="lg:col-span-12"
                  headerRight={
                    <div className="flex flex-wrap items-center gap-3">
                      <AnalyticsLegend
                        items={[
                          { label: "New jobs", color: ANALYTICS_COLORS.primary },
                          { label: "New users", color: ANALYTICS_COLORS.teal },
                        ]}
                      />
                      <AnalyticsSegmentedFilter
                        ariaLabel={pick("Analytics date range", "دورانیہ منتخب کریں")}
                        options={RANGE_OPTIONS}
                        value={range}
                        onChange={handleRangeChange}
                      />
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

              {/* NEW: Monthly ProLink Profit (10% Commission) Trend (7 cols) */}
              <AnalyticsChartCard
                title={pick(
                  `ProLink monthly profit (${data.commissionRatePct}% commission)`,
                  `ProLink ماہانہ منافع (${data.commissionRatePct}% کمیشن)`
                )}
                className="lg:col-span-7"
                headerRight={
                  <AnalyticsLegend
                    items={[
                      {
                        label: pick("ProLink profit (10%)", "پلیٹ فارم منافع (10%)"),
                        color: ANALYTICS_COLORS.primary,
                        shape: "square",
                      },
                      {
                        label: pick("Completed jobs", "مکمل کام"),
                        color: ANALYTICS_COLORS.teal,
                        shape: "circle",
                      },
                    ]}
                  />
                }
              >
                {!hasMonthlyRevData ? (
                  <AnalyticsEmptyChart
                    icon={<Percent className="h-5 w-5" />}
                    title="No platform profit recorded yet"
                    description="Once jobs are completed, ProLink's 10% monthly commission profit will chart here."
                  />
                ) : (
                  <AnalyticsChartFrame height={275}>
                    <ComposedChart
                      data={data.monthlyGrowth}
                      margin={{ top: 10, right: 8, left: -4, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="adminPlatformProfitFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor={ANALYTICS_COLORS.primary}
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="95%"
                            stopColor={ANALYTICS_COLORS.primary}
                            stopOpacity={0.02}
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
                        yAxisId="profit"
                        tickFormatter={(val) => formatPkrCompact(Number(val))}
                        tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                        axisLine={false}
                        tickLine={false}
                        width={48}
                      />
                      <YAxis
                        yAxisId="jobs"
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
                              return match
                                ? `${match.fullLabel} · GMV ${formatPkrExact(match.gmvPkr)}`
                                : String(lbl);
                            }}
                            valueFormatter={(val, key) =>
                              key === "platformProfitPkr"
                                ? formatPkrExact(val)
                                : `${formatNumberPk(val)} ${
                                    val === 1 ? "job" : "jobs"
                                  }`
                            }
                          />
                        }
                      />
                      <Area
                        yAxisId="profit"
                        type="monotone"
                        dataKey="platformProfitPkr"
                        name="ProLink profit (10%)"
                        stroke={ANALYTICS_COLORS.primary}
                        strokeWidth={2.5}
                        fill="url(#adminPlatformProfitFill)"
                        activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
                      />
                      <Line
                        yAxisId="jobs"
                        type="monotone"
                        dataKey="completedJobs"
                        name="Completed jobs"
                        stroke={ANALYTICS_COLORS.teal}
                        strokeWidth={2}
                        dot={{
                          r: 3.5,
                          fill: "var(--surface-white)",
                          stroke: ANALYTICS_COLORS.teal,
                          strokeWidth: 2,
                        }}
                        activeDot={{ r: 4, fill: ANALYTICS_COLORS.teal }}
                      />
                    </ComposedChart>
                  </AnalyticsChartFrame>
                )}
              </AnalyticsChartCard>

              {/* NEW: Revenue Split (10% ProLink Profit vs 90% Pro Payout) + Top Categories by Profit (5 cols) */}
              <AnalyticsChartCard
                title={pick("Platform profit share (10% / 90%)", "پلیٹ فارم منافع کی تقسیم (10% / 90%)")}
                className="lg:col-span-5"
              >
                {data.totalGmvPkr <= 0 ? (
                  <AnalyticsEmptyChart
                    icon={<PieChartIcon className="h-5 w-5" />}
                    title="No completed job revenue in this period"
                    description="Platform 10% profit and professional 90% share will display once jobs are completed."
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="relative">
                      <AnalyticsChartFrame height={205}>
                        <PieChart>
                          <Pie
                            data={platformRevenueSplit}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={58}
                            outerRadius={84}
                            paddingAngle={3}
                            strokeWidth={0}
                          >
                            {platformRevenueSplit.map((slice) => (
                              <Cell key={slice.name} fill={slice.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={
                              <AnalyticsTooltip
                                valueFormatter={(val, _key, item) => {
                                  const row = item.payload as { pct?: number } | undefined;
                                  return `${formatPkrExact(val)} (${row?.pct ?? 0}%)`;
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
                        <span className="text-xl font-bold tracking-tight tabular-nums text-[var(--text)]">
                          {formatPkrCompact(data.platformProfitPkr)}
                        </span>
                        <span className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                          {pick("10% Profit", "10% منافع")}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 border-t border-[var(--border)] pt-3 text-xs">
                      <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/50 px-3 py-2">
                        <span className="flex items-center gap-2 font-semibold text-[var(--text)]">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: ANALYTICS_COLORS.primary }}
                          />
                          {pick("ProLink profit (10%)", "ProLink منافع (10%)")}
                        </span>
                        <span className="font-bold tabular-nums text-[var(--brand-deep)]">
                          {formatPkrExact(data.platformProfitPkr)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2">
                        <span className="flex items-center gap-2 font-medium text-[var(--text-muted)]">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: ANALYTICS_COLORS.positive }}
                          />
                          {pick("Professionals share (90%)", "ماہرین کا حصہ (90%)")}
                        </span>
                        <span className="font-semibold tabular-nums text-[var(--text)]">
                          {formatPkrExact(data.proPayoutPkr)}
                        </span>
                      </div>
                      {topProfitCategories.length > 0 && (
                        <div className="pt-1.5">
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                            {pick("Top categories by 10% profit", "سب سے زیادہ منافع دینے والی کیٹیگریز")}
                          </p>
                          <div className="space-y-1">
                            {topProfitCategories.slice(0, 3).map((cat) => (
                              <div
                                key={cat.categoryId}
                                className="flex items-center justify-between px-1 text-xs"
                              >
                                <span className="truncate text-[var(--text-muted)]">
                                  {cat.categoryName}
                                </span>
                                <span className="font-semibold tabular-nums text-[var(--text)]">
                                  {formatPkrExact(cat.platformProfitPkr)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </AnalyticsChartCard>

              {/* Monthly GMV & Job Completion Trend (both views, expanded in analytics) */}
              <AnalyticsChartCard
                title="Monthly GMV, pro payouts & job activity"
                className={
                  variant === "analytics" ? "lg:col-span-7" : "lg:col-span-7"
                }
                headerRight={
                  <AnalyticsLegend
                    items={[
                      {
                        label: "Pro profit (90%)",
                        color: ANALYTICS_COLORS.positive,
                        shape: "square",
                      },
                      {
                        label: "ProLink profit (10%)",
                        color: ANALYTICS_COLORS.amber,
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
                    description="As jobs are posted and completed across months, platform GMV, 10% profit, and completion trends will display here."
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
                              return match
                                ? `${match.fullLabel} · GMV ${formatPkrExact(match.gmvPkr)}`
                                : String(lbl);
                            }}
                            valueFormatter={(val, key) =>
                              key === "gmvPkr" ||
                              key === "proPayoutPkr" ||
                              key === "platformProfitPkr"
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
                        dataKey="proPayoutPkr"
                        stackId="gmvStack"
                        name="Pro profit (90%)"
                        fill={ANALYTICS_COLORS.positive}
                        radius={[0, 0, 0, 0]}
                        maxBarSize={30}
                      />
                      <Bar
                        yAxisId="gmv"
                        dataKey="platformProfitPkr"
                        stackId="gmvStack"
                        name="ProLink profit (10%)"
                        fill={ANALYTICS_COLORS.amber}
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
                          fill: "var(--surface-white)",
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
                          <th className="py-2 px-2 text-right font-medium">
                            GMV (100%)
                          </th>
                          <th className="py-2 px-2 text-right font-medium">
                            Pro share (90%)
                          </th>
                          <th className="py-2 pl-2 text-right font-medium">
                            ProLink profit (10%)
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
                            <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[var(--text)]">
                              {row.gmvPkr > 0
                                ? formatPkrExact(row.gmvPkr)
                                : "—"}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[var(--text-muted)]">
                              {row.proPayoutPkr > 0
                                ? formatPkrExact(row.proPayoutPkr)
                                : "—"}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-[var(--brand-deep)]">
                              {row.platformProfitPkr > 0
                                ? formatPkrExact(row.platformProfitPkr)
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
