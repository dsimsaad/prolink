"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Banknote,
  Briefcase,
  CheckCircle2,
  Clock,
  Percent,
  PieChart as PieChartIcon,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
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
import type { ProAnalyticsData } from "@/lib/analytics/types";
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

type MonthWindow = "6m" | "12m";
type TrendMode = "earnings" | "activity";

const WINDOW_OPTIONS: readonly { key: MonthWindow; label: string }[] = [
  { key: "6m", label: "6M" },
  { key: "12m", label: "12M" },
];

const TREND_MODE_OPTIONS: readonly { key: TrendMode; label: string }[] = [
  { key: "earnings", label: "Revenue & Jobs" },
  { key: "activity", label: "Activity & Offers" },
];

export function ProAnalyticsSection({
  data,
  variant = "overview",
}: {
  data: ProAnalyticsData;
  variant?: "overview" | "full";
}) {
  const { pick } = useLanguage();
  const [monthWindow, setMonthWindow] = useState<MonthWindow>(
    variant === "full" ? "12m" : "6m"
  );
  const [trendMode, setTrendMode] = useState<TrendMode>("earnings");

  const visibleTrend = useMemo(
    () =>
      monthWindow === "6m" ? data.monthlyTrend.slice(-6) : data.monthlyTrend,
    [data.monthlyTrend, monthWindow]
  );

  const hasMonthlyActivity = visibleTrend.some(
    (point) =>
      point.earningsPkr > 0 ||
      point.completedJobs > 0 ||
      point.offersSent > 0 ||
      point.cancelledJobs > 0
  );

  const hasServiceDistribution = data.serviceDistribution.length > 0;
  const hasFunnelActivity = data.offerFunnel.some((stage) => stage.count > 0);
  const totalOutcomeCount = data.jobOutcomes.reduce((s, o) => s + o.count, 0);

  const mostProfitableCategories = useMemo(
    () =>
      [...data.serviceDistribution]
        .filter((item) => item.earningsPkr > 0)
        .sort((a, b) => b.earningsPkr - a.earningsPkr)
        .slice(0, 6),
    [data.serviceDistribution]
  );

  const topEarningCategory = mostProfitableCategories[0] ?? null;

  return (
    <section
      aria-label="Professional performance analytics"
      className="space-y-6"
    >
      {variant === "overview" && (
        <AnalyticsSectionHeader
          title={pick("Performance & earnings", "کارکردگی اور آمدنی")}
          subtitle={pick(
            "Completed job earnings, service category mix, monthly activity, and quote conversion.",
            "مکمل شدہ کاموں کی آمدنی، خدمات کی تقسیم، ماہانہ سرگرمی اور پیشکش منظوری کی شرح۔"
          )}
          action={
            <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
              <Link
                href="/pro/performance"
                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
              >
                {pick("Full analytics", "مکمل تجزیات")}
                <ArrowUpRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                ·
              </span>
              <Link
                href="/pro/insights"
                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
              >
                {pick("Market insights", "مارکیٹ بصیرت")}
                <ArrowUpRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          }
        />
      )}

      {/* KPI Strip */}
      <div
        className={
          variant === "full"
            ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        }
      >
        <AnalyticsKpiCard
          label={pick("Total earnings", "کل آمدنی")}
          value={formatPkrExact(data.totalEarningsPkr)}
          subtitle={
            data.completedJobs === 0
              ? pick("From completed jobs", "مکمل شدہ کاموں سے")
              : pick(
                  `${data.completedJobs} completed ${
                    data.completedJobs === 1 ? "job" : "jobs"
                  } · Avg ${formatPkrExact(data.avgEarningsPerJobPkr)}`,
                  `${data.completedJobs} مکمل کام · اوسط ${formatPkrExact(
                    data.avgEarningsPerJobPkr
                  )}`
                )
          }
          icon={<Wallet className="h-5 w-5" />}
          accent="emerald"
        />

        <AnalyticsKpiCard
          label={pick("Offer win rate", "پیشکش منظوری کی شرح")}
          value={`${data.offerWinRatePct}%`}
          subtitle={pick(
            `${formatNumberPk(data.offersAccepted)} of ${formatNumberPk(
              data.offersSent
            )} quotes accepted`,
            `${formatNumberPk(data.offersSent)} میں سے ${formatNumberPk(
              data.offersAccepted
            )} پیشکشیں منظور`
          )}
          icon={<Percent className="h-5 w-5" />}
          accent="teal"
        />

        <AnalyticsKpiCard
          label={pick("Pending earnings", "متوقع آمدنی")}
          value={formatPkrExact(data.pendingEarningsPkr)}
          subtitle={
            data.activeJobs === 0
              ? pick("No active jobs right now", "فی الحال کوئی فعال کام نہیں")
              : pick(
                  `Across ${data.activeJobs} active ${
                    data.activeJobs === 1 ? "job" : "jobs"
                  }`,
                  `${data.activeJobs} فعال کاموں سے`
                )
          }
          icon={<Clock className="h-5 w-5" />}
          accent="sky"
        />

        <AnalyticsKpiCard
          label={pick("Average rating", "اوسط ریٹنگ")}
          value={
            <span className="inline-flex items-center gap-1.5">
              <span>
                {data.averageRating !== null
                  ? data.averageRating.toFixed(1)
                  : "—"}
              </span>
              <Star
                className="h-5 w-5 fill-[#D97706] text-[#D97706]"
                aria-hidden="true"
              />
            </span>
          }
          subtitle={
            data.reviewCount === 0
              ? pick("No customer reviews yet", "ابھی کوئی صارف ریویو نہیں")
              : pick(
                  `${formatNumberPk(data.reviewCount)} verified ${
                    data.reviewCount === 1 ? "review" : "reviews"
                  }`,
                  `${formatNumberPk(data.reviewCount)} تصدیق شدہ ریویوز`
                )
          }
          icon={<Star className="h-5 w-5" />}
          accent="amber"
        />

        {variant === "full" && (
          <>
            <AnalyticsKpiCard
              label="Avg. earnings per job"
              value={formatPkrExact(data.avgEarningsPerJobPkr)}
              subtitle={
                topEarningCategory
                  ? `Top trade: ${topEarningCategory.categoryName}`
                  : "Based on completed jobs"
              }
              icon={<Banknote className="h-5 w-5" />}
              accent="violet"
            />

            <AnalyticsKpiCard
              label="Completion rate"
              value={
                data.completedJobs + data.cancelledJobs + data.disputedJobs > 0
                  ? `${data.completionRatePct}%`
                  : "—"
              }
              subtitle={
                data.cancelledJobs + data.disputedJobs > 0
                  ? `${data.completedJobs} completed · ${data.cancelledJobs} cancelled${
                      data.disputedJobs > 0
                        ? ` · ${data.disputedJobs} disputed`
                        : ""
                    }`
                  : data.completedJobs > 0
                    ? `${data.completedJobs} completed · 0 cancellations`
                    : "No finished jobs yet"
              }
              icon={<CheckCircle2 className="h-5 w-5" />}
              accent={data.cancellationRatePct >= 25 ? "rose" : "emerald"}
            />
          </>
        )}
      </div>

      {/* Row 1: Monthly Activity & Earnings Trend (Full-width in 'full', 7+5 with Service Distribution in 'overview') */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnalyticsChartCard
          title="Monthly activity & job trends"
          subtitle={
            trendMode === "earnings"
              ? `Monthly PKR earnings paired with completed jobs (${
                  monthWindow === "6m" ? "last 6 months" : "last 12 months"
                })`
              : `Monthly quotes sent, completed jobs, and cancellations (${
                  monthWindow === "6m" ? "last 6 months" : "last 12 months"
                })`
          }
          className={variant === "full" ? "lg:col-span-12" : "lg:col-span-7"}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <AnalyticsSegmentedFilter
                ariaLabel="Chart metric view"
                options={TREND_MODE_OPTIONS}
                value={trendMode}
                onChange={setTrendMode}
              />
              <AnalyticsSegmentedFilter
                ariaLabel="Monthly trend window"
                options={WINDOW_OPTIONS}
                value={monthWindow}
                onChange={setMonthWindow}
              />
            </div>
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AnalyticsLegend
                items={
                  trendMode === "earnings"
                    ? [
                        {
                          label: "Earnings (PKR)",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                        {
                          label: "Completed jobs",
                          color: ANALYTICS_COLORS.teal,
                          shape: "circle",
                        },
                      ]
                    : [
                        {
                          label: "Offers sent",
                          color: ANALYTICS_COLORS.sky,
                          shape: "square",
                        },
                        {
                          label: "Completed jobs",
                          color: ANALYTICS_COLORS.primary,
                          shape: "square",
                        },
                        {
                          label: "Cancelled",
                          color: ANALYTICS_COLORS.neutral,
                          shape: "square",
                        },
                      ]
                }
              />
              {data.mostActiveMonth && (
                <p className="text-xs text-[var(--text-muted)]">
                  Peak month:{" "}
                  <span className="font-semibold text-[var(--text)]">
                    {data.mostActiveMonth.fullLabel}
                  </span>{" "}
                  ({data.mostActiveMonth.completedJobs} completed ·{" "}
                  {data.mostActiveMonth.offersSent} quotes)
                </p>
              )}
            </div>
          }
        >
          {!hasMonthlyActivity ? (
            <AnalyticsEmptyChart
              icon={<TrendingUp className="h-5 w-5" />}
              title="No monthly activity recorded yet"
              description="Send quotes and complete customer jobs to unlock monthly workload, seasonal trends, and PKR revenue tracking."
            />
          ) : trendMode === "earnings" ? (
            <AnalyticsChartFrame height={variant === "full" ? 300 : 280}>
              <ComposedChart
                data={visibleTrend}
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
                  yAxisId="earnings"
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
                  cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                  content={
                    <AnalyticsTooltip
                      labelFormatter={(lbl) => {
                        const match = visibleTrend.find(
                          (m) => m.monthLabel === String(lbl)
                        );
                        return match?.fullLabel ?? String(lbl);
                      }}
                      valueFormatter={(val, key) =>
                        key === "earningsPkr"
                          ? formatPkrExact(val)
                          : `${val} ${val === 1 ? "job" : "jobs"}`
                      }
                    />
                  }
                />
                <Bar
                  yAxisId="earnings"
                  dataKey="earningsPkr"
                  name="Earnings"
                  fill={ANALYTICS_COLORS.primary}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
                <Line
                  yAxisId="jobs"
                  type="monotone"
                  dataKey="completedJobs"
                  name="Completed jobs"
                  stroke={ANALYTICS_COLORS.teal}
                  strokeWidth={2.5}
                  dot={{
                    r: 4,
                    fill: "#FFFFFF",
                    stroke: ANALYTICS_COLORS.teal,
                    strokeWidth: 2,
                  }}
                  activeDot={{ r: 5, fill: ANALYTICS_COLORS.teal }}
                />
              </ComposedChart>
            </AnalyticsChartFrame>
          ) : (
            <AnalyticsChartFrame height={variant === "full" ? 300 : 280}>
              <BarChart
                data={visibleTrend}
                margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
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
                  content={
                    <AnalyticsTooltip
                      labelFormatter={(lbl) => {
                        const match = visibleTrend.find(
                          (m) => m.monthLabel === String(lbl)
                        );
                        return match?.fullLabel ?? String(lbl);
                      }}
                    />
                  }
                />
                <Bar
                  dataKey="offersSent"
                  name="Offers sent"
                  fill={ANALYTICS_COLORS.sky}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="completedJobs"
                  name="Completed jobs"
                  fill={ANALYTICS_COLORS.primary}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="cancelledJobs"
                  name="Cancelled"
                  fill={ANALYTICS_COLORS.neutral}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </AnalyticsChartFrame>
          )}
        </AnalyticsChartCard>

        {/* Service Distribution (Donut Chart) */}
        <AnalyticsChartCard
          title="Service distribution"
          subtitle="Completed jobs breakdown by service category"
          className={variant === "full" ? "lg:col-span-5" : "lg:col-span-5"}
        >
          {!hasServiceDistribution ? (
            <AnalyticsEmptyChart
              icon={<PieChartIcon className="h-5 w-5" />}
              title="No completed service history yet"
              description="Once customers confirm completed jobs, your breakdown across service categories will appear here."
            />
          ) : (
            <div className="space-y-4">
              <div className="relative">
                <AnalyticsChartFrame height={235}>
                  <PieChart>
                    <Pie
                      data={data.serviceDistribution}
                      dataKey="completedJobs"
                      nameKey="categoryName"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={data.serviceDistribution.length > 1 ? 3 : 0}
                      strokeWidth={0}
                    >
                      {data.serviceDistribution.map((slice) => (
                        <Cell key={slice.categoryId} fill={slice.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val, _key, item) => {
                            const row = item.payload as
                              | { sharePct?: number; earningsPkr?: number }
                              | undefined;
                            const pct = row?.sharePct ?? 0;
                            const pkr = row?.earningsPkr
                              ? ` · ${formatPkrExact(row.earningsPkr)}`
                              : "";
                            return `${val} ${
                              val === 1 ? "job" : "jobs"
                            } (${pct}%)${pkr}`;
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
                    {formatNumberPk(data.completedJobs)}
                  </span>
                  <span className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">
                    Completed
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                {data.serviceDistribution.slice(0, 6).map((item) => (
                  <div
                    key={item.categoryId}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-[var(--text)]">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium">
                        {item.categoryName}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text)]">
                      <span className="font-semibold">
                        {item.completedJobs}
                      </span>{" "}
                      <span className="text-[var(--text-muted)]">
                        ({item.sharePct}%)
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </AnalyticsChartCard>

        {/* Full-mode: Most Profitable Service Categories (7 cols alongside Service Distribution) */}
        {variant === "full" && (
          <AnalyticsChartCard
            title="Most profitable service categories"
            subtitle="Total PKR earnings and average agreed value per completed job"
            className="lg:col-span-7"
          >
            {mostProfitableCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<Banknote className="h-5 w-5" />}
                title="No category revenue recorded yet"
                description="Complete jobs with accepted PKR quotes to compare which service categories generate the highest earnings."
              />
            ) : (
              <div className="space-y-4">
                <AnalyticsChartFrame height={250}>
                  <BarChart
                    data={mostProfitableCategories}
                    layout="vertical"
                    margin={{ top: 6, right: 18, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      type="number"
                      tickFormatter={(val) => formatPkrCompact(Number(val))}
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="categoryName"
                      width={120}
                      tickFormatter={(val) => truncateLabel(String(val), 16)}
                      tick={{
                        fontSize: 12,
                        fill: "#17221B",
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
                              | { completedJobs?: number; avgEarningsPkr?: number }
                              | undefined;
                            return `${formatPkrExact(val)} (${
                              row?.completedJobs ?? 0
                            } jobs · avg ${formatPkrExact(
                              row?.avgEarningsPkr ?? 0
                            )})`;
                          }}
                        />
                      }
                    />
                    <Bar
                      dataKey="earningsPkr"
                      name="Total earnings"
                      radius={[0, 8, 8, 0]}
                      barSize={24}
                    >
                      {mostProfitableCategories.map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </AnalyticsChartFrame>

                <div className="overflow-x-auto border-t border-[var(--border)] pt-3">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="text-[var(--text-muted)]">
                        <th className="pb-2 font-medium">Category</th>
                        <th className="pb-2 text-right font-medium">Jobs</th>
                        <th className="pb-2 text-right font-medium">
                          Avg / job
                        </th>
                        <th className="pb-2 text-right font-medium">
                          Total PKR
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {mostProfitableCategories.map((item) => (
                        <tr key={item.categoryId}>
                          <td className="py-2 font-medium text-[var(--text)]">
                            {item.categoryName}
                          </td>
                          <td className="py-2 text-right tabular-nums text-[var(--text-muted)]">
                            {item.completedJobs}
                          </td>
                          <td className="py-2 text-right tabular-nums text-[var(--text-muted)]">
                            {formatPkrExact(item.avgEarningsPkr)}
                          </td>
                          <td className="py-2 text-right font-semibold tabular-nums text-[var(--text)]">
                            {formatPkrExact(item.earningsPkr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </AnalyticsChartCard>
        )}
      </div>

      {/* Row 2: Offer Conversion Funnel (+ Job Outcomes Breakdown in full mode) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnalyticsChartCard
          title="Offer conversion funnel"
          subtitle="Progression from quotes sent to hired and completed jobs"
          className={variant === "full" ? "lg:col-span-6" : "lg:col-span-12"}
        >
          {!hasFunnelActivity ? (
            <AnalyticsEmptyChart
              icon={<Briefcase className="h-5 w-5" />}
              title="No offer activity yet"
              description="Send quotes on open customer opportunities to track how offers convert into completed work."
              height={220}
            />
          ) : (
            <div className="space-y-4">
              <AnalyticsChartFrame height={200}>
                <BarChart
                  data={data.offerFunnel}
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
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="stage"
                    width={92}
                    tick={{
                      fontSize: 12,
                      fill: "#17221B",
                      fontWeight: 500,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: ANALYTICS_COLORS.hoverFill, opacity: 0.6 }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val) => formatNumberPk(val)}
                      />
                    }
                  />
                  <Bar
                    dataKey="count"
                    name="Count"
                    radius={[0, 8, 8, 0]}
                    barSize={26}
                  >
                    {data.offerFunnel.map((entry) => (
                      <Cell key={entry.stage} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </AnalyticsChartFrame>

              <div className="grid grid-cols-3 gap-2.5 border-t border-[var(--border)] pt-3">
                {data.offerFunnel.map((step) => (
                  <div
                    key={step.stage}
                    className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-2.5 text-center"
                  >
                    <p className="truncate text-xs font-medium text-[var(--text-muted)]">
                      {step.stage}
                    </p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[var(--text)]">
                      {formatNumberPk(step.count)}
                      <span className="ml-1 text-xs font-medium text-[var(--text-muted)]">
                        ({step.conversionPct}%)
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </AnalyticsChartCard>

        {variant === "full" && (
          <AnalyticsChartCard
            title="Job completion vs. cancellation"
            subtitle="Lifecycle outcomes across all jobs assigned to you"
            className="lg:col-span-6"
          >
            {totalOutcomeCount === 0 ? (
              <AnalyticsEmptyChart
                icon={<CheckCircle2 className="h-5 w-5" />}
                title="No assigned jobs yet"
                description="Once a customer accepts one of your offers, job completion and cancellation outcomes will be tracked here."
                height={220}
              />
            ) : (
              <div className="space-y-5">
                {/* Proportional segmented progress bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>
                      Completion reliability:{" "}
                      <span className="font-semibold text-[var(--text)]">
                        {data.completedJobs +
                          data.cancelledJobs +
                          data.disputedJobs >
                        0
                          ? `${data.completionRatePct}%`
                          : "In progress"}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {totalOutcomeCount} total assigned{" "}
                      {totalOutcomeCount === 1 ? "job" : "jobs"}
                    </span>
                  </div>
                  <div
                    className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                    role="img"
                    aria-label="Job outcome distribution"
                  >
                    {data.jobOutcomes
                      .filter((slice) => slice.count > 0)
                      .map((slice) => (
                        <div
                          key={slice.status}
                          style={{
                            width: `${Math.max(
                              (slice.count / totalOutcomeCount) * 100,
                              4
                            )}%`,
                            backgroundColor: slice.color,
                          }}
                          title={`${slice.status}: ${slice.count} (${slice.pct}%)`}
                        />
                      ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {data.jobOutcomes.map((slice) => (
                    <div
                      key={slice.status}
                      className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/50 px-3.5 py-3"
                    >
                      <span className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span>{slice.status}</span>
                      </span>
                      <span className="text-sm font-bold tabular-nums text-[var(--text)]">
                        {slice.count}
                        <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                          ({slice.pct}%)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Completion rate compares confirmed completed jobs against
                  resolved jobs (completed, cancelled, or disputed). Active jobs
                  currently in progress are excluded until finished.
                </p>
              </div>
            )}
          </AnalyticsChartCard>
        )}
      </div>
    </section>
  );
}
