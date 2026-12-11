"use client";

import { useMemo, useState } from "react";
import {
  Banknote,
  Briefcase,
  CheckCircle2,
  Percent,
  PieChart as PieChartIcon,
  TrendingUp,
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
  AnalyticsSegmentedFilter,
  AnalyticsTooltip,
  InteractiveDonutChart,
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
  { key: "earnings", label: "Revenue & Profit" },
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

  const revenueSplitSlices = useMemo(
    () => [
      {
        name: pick("Your Net Profit (90%)", "آپ کا خالص منافع (90%)"),
        value: data.netProfitPkr,
        pct: 90,
        color: ANALYTICS_COLORS.positive,
      },
      {
        name: pick("Platform Fee (10%)", "پلیٹ فارم کمیشن (10%)"),
        value: data.platformFeePkr,
        pct: data.commissionRatePct,
        color: ANALYTICS_COLORS.amber,
      },
    ],
    [data.netProfitPkr, data.platformFeePkr, data.commissionRatePct, pick]
  );

  return (
    <section
      aria-label="Professional performance analytics"
      className="space-y-6"
    >
      {/* KPI Strip (shown only on the dedicated Performance page) */}
      {variant === "full" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AnalyticsKpiCard
            label={pick("Total revenue (100%)", "کل آمدنی (100%)")}
            value={formatPkrExact(data.totalRevenuePkr)}
            icon={<Banknote className="h-5 w-5" />}
            accent="emerald"
          />

          <AnalyticsKpiCard
            label={pick("Your net profit (90%)", "آپ کا خالص منافع (90%)")}
            value={formatPkrExact(data.netProfitPkr)}
            icon={<Wallet className="h-5 w-5" />}
            accent="teal"
          />

          <AnalyticsKpiCard
            label={pick("Offer win rate", "پیشکش منظوری کی شرح")}
            value={`${data.offerWinRatePct}%`}
            icon={<TrendingUp className="h-5 w-5" />}
            accent="violet"
          />
        </div>
      )}

      {/* Row 1: Monthly Revenue, Profit & Activity Trend + Revenue Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AnalyticsChartCard
          title={pick("Monthly revenue, profit & job trends", "ماہانہ آمدنی، خالص منافع اور کاموں کے رجحانات")}
          className={variant === "full" ? "lg:col-span-8" : "lg:col-span-7"}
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
                          label: pick("Your net profit (90%)", "آپ کا خالص منافع (90%)"),
                          color: ANALYTICS_COLORS.positive,
                          shape: "square",
                        },
                        {
                          label: pick("Platform fee (10%)", "پلیٹ فارم فیس (10%)"),
                          color: ANALYTICS_COLORS.amber,
                          shape: "square",
                        },
                        {
                          label: pick("Completed jobs", "مکمل کام"),
                          color: ANALYTICS_COLORS.primary,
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
              description="Send quotes and complete customer jobs to unlock monthly gross revenue, 90% net profit, and 10% platform fee tracking."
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
                        return match
                          ? `${match.fullLabel} · Total ${formatPkrExact(match.earningsPkr)}`
                          : String(lbl);
                      }}
                      valueFormatter={(val, key) =>
                        key === "netProfitPkr" ||
                        key === "platformFeePkr" ||
                        key === "earningsPkr"
                          ? formatPkrExact(val)
                          : `${val} ${val === 1 ? "job" : "jobs"}`
                      }
                    />
                  }
                />
                <Bar
                  yAxisId="earnings"
                  dataKey="netProfitPkr"
                  stackId="revenue"
                  name="Your net profit (90%)"
                  fill={ANALYTICS_COLORS.positive}
                  radius={[0, 0, 0, 0]}
                  maxBarSize={36}
                />
                <Bar
                  yAxisId="earnings"
                  dataKey="platformFeePkr"
                  stackId="revenue"
                  name="Platform fee (10%)"
                  fill={ANALYTICS_COLORS.amber}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
                <Line
                  yAxisId="jobs"
                  type="monotone"
                  dataKey="completedJobs"
                  name="Completed jobs"
                  stroke={ANALYTICS_COLORS.primary}
                  strokeWidth={2.5}
                  dot={{
                    r: 4,
                    fill: "var(--surface-white)",
                    stroke: ANALYTICS_COLORS.primary,
                    strokeWidth: 2,
                  }}
                  activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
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

        {/* Revenue vs. Net Profit Split Donut (90% Pro / 10% Platform) */}
        <AnalyticsChartCard
          title={pick("Revenue & profit split", "آمدنی اور منافع کی تقسیم")}
          className={variant === "full" ? "lg:col-span-4" : "lg:col-span-5"}
        >
          {data.totalRevenuePkr <= 0 ? (
            <AnalyticsEmptyChart
              icon={<Percent className="h-5 w-5" />}
              title={pick("No completed revenue yet", "ابھی کوئی مکمل آمدنی نہیں")}
              description={pick(
                `Once you complete jobs, you'll see your gross revenue, ${data.commissionRatePct}% platform fee, and 90% net profit split here.`,
                `کام مکمل ہونے پر آپ کی کل آمدنی، ${data.commissionRatePct}% پلیٹ فارم فیس اور 90% خالص منافع یہاں ظاہر ہوگا۔`
              )}
              height={230}
            />
          ) : (
            <InteractiveDonutChart
              height={225}
              innerRadius={62}
              outerRadius={88}
              defaultCenterValue={formatPkrCompact(data.netProfitPkr)}
              defaultCenterLabel={pick("Your Profit", "خالص منافع")}
              slices={revenueSplitSlices.map((slice, idx) => ({
                id: idx === 0 ? "net-profit" : "platform-fee",
                name: slice.name,
                value: slice.value,
                color: slice.color,
                centerValue: formatPkrCompact(slice.value),
                centerSublabel: `${slice.pct}%`,
                listValue:
                  idx === 0 ? (
                    <span className="font-bold text-[var(--success)]">
                      {formatPkrExact(slice.value)}
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--warning)]">
                      − {formatPkrExact(slice.value)}
                    </span>
                  ),
              }))}
              summaryRow={
                <div className="flex items-center justify-between rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs">
                  <span className="font-medium text-[var(--text-muted)]">
                    {pick("Total revenue (100%)", "کل آمدنی (100%)")}
                  </span>
                  <span className="font-semibold tabular-nums text-[var(--text)]">
                    {formatPkrExact(data.totalRevenuePkr)}
                  </span>
                </div>
              }
            />
          )}
        </AnalyticsChartCard>

        {/* Full-mode: Gross Revenue vs. Net Profit Comparison Area Chart */}
        {variant === "full" && (
          <AnalyticsChartCard
            title={pick("Total revenue vs. your net profit", "کل آمدنی بمقابلہ آپ کا خالص منافع")}
            className="lg:col-span-12"
            headerRight={
              <AnalyticsLegend
                items={[
                  {
                    label: pick("Total revenue (100%)", "کل آمدنی (100%)"),
                    color: ANALYTICS_COLORS.primary,
                    shape: "circle",
                  },
                  {
                    label: pick("Your net profit (90%)", "خالص منافع (90%)"),
                    color: ANALYTICS_COLORS.positive,
                    shape: "square",
                  },
                  {
                    label: pick("Platform fee (10%)", "پلیٹ فارم فیس (10%)"),
                    color: ANALYTICS_COLORS.amber,
                    shape: "circle",
                  },
                ]}
              />
            }
          >
            {!hasMonthlyActivity ? (
              <AnalyticsEmptyChart
                icon={<Wallet className="h-5 w-5" />}
                title="No revenue history yet"
                description="Complete jobs to compare your monthly gross revenue against your 90% net profit and 10% platform commission."
                height={240}
              />
            ) : (
              <AnalyticsChartFrame height={260}>
                <AreaChart
                  data={visibleTrend}
                  margin={{ top: 10, right: 12, left: -4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="proNetProfitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={ANALYTICS_COLORS.positive} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={ANALYTICS_COLORS.positive} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="proGrossRevFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={ANALYTICS_COLORS.primary} stopOpacity={0.14} />
                      <stop offset="95%" stopColor={ANALYTICS_COLORS.primary} stopOpacity={0.01} />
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
                    tickFormatter={(val) => formatPkrCompact(Number(val))}
                    tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    content={
                      <AnalyticsTooltip
                        labelFormatter={(lbl) => {
                          const match = visibleTrend.find(
                            (m) => m.monthLabel === String(lbl)
                          );
                          return match?.fullLabel ?? String(lbl);
                        }}
                        valueFormatter={(val) => formatPkrExact(val)}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="earningsPkr"
                    name="Total revenue (100%)"
                    stroke={ANALYTICS_COLORS.primary}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    fill="url(#proGrossRevFill)"
                    activeDot={{ r: 4, fill: ANALYTICS_COLORS.primary }}
                  />
                  <Area
                    type="monotone"
                    dataKey="netProfitPkr"
                    name="Your net profit (90%)"
                    stroke={ANALYTICS_COLORS.positive}
                    strokeWidth={2.5}
                    fill="url(#proNetProfitFill)"
                    activeDot={{ r: 5, fill: ANALYTICS_COLORS.positive }}
                  />
                  <Area
                    type="monotone"
                    dataKey="platformFeePkr"
                    name="Platform fee (10%)"
                    stroke={ANALYTICS_COLORS.amber}
                    strokeWidth={2}
                    fillOpacity={0}
                    activeDot={{ r: 4, fill: ANALYTICS_COLORS.amber }}
                  />
                </AreaChart>
              </AnalyticsChartFrame>
            )}
          </AnalyticsChartCard>
        )}

        {/* Service Distribution (Donut Chart) */}
        <AnalyticsChartCard
          title="Service distribution"
          className={variant === "full" ? "lg:col-span-5" : "lg:col-span-5"}
        >
          {!hasServiceDistribution ? (
            <AnalyticsEmptyChart
              icon={<PieChartIcon className="h-5 w-5" />}
              title="No completed service history yet"
              description="Once customers confirm completed jobs, your breakdown across service categories will appear here."
            />
          ) : (
            <InteractiveDonutChart
              height={240}
              innerRadius={62}
              outerRadius={90}
              defaultCenterValue={formatNumberPk(data.completedJobs)}
              defaultCenterLabel="Completed"
              maxListItems={6}
              slices={data.serviceDistribution.map((item) => ({
                id: String(item.categoryId),
                name: item.categoryName,
                value: item.completedJobs,
                color: item.color,
                centerValue: `${item.completedJobs} ${item.completedJobs === 1 ? "job" : "jobs"}`,
                centerSublabel: item.earningsPkr
                  ? `${item.sharePct}% · ${formatPkrCompact(item.earningsPkr)}`
                  : `${item.sharePct}%`,
                listValue: (
                  <>
                    <span className="font-semibold">{item.completedJobs}</span>{" "}
                    <span className="text-[var(--text-muted)]">
                      ({item.sharePct}%)
                    </span>
                  </>
                ),
              }))}
            />
          )}
        </AnalyticsChartCard>

        {/* Full-mode: Most Profitable Service Categories (7 cols alongside Service Distribution) */}
        {variant === "full" && (
          <AnalyticsChartCard
            title="Most profitable service categories"
            className="lg:col-span-7"
          >
            {mostProfitableCategories.length === 0 ? (
              <AnalyticsEmptyChart
                icon={<Banknote className="h-5 w-5" />}
                title="No category revenue recorded yet"
                description="Complete jobs with accepted PKR quotes to compare which service categories generate the highest net profit."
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
                          valueFormatter={(val) => formatPkrExact(val)}
                        />
                      }
                    />
                    <Bar
                      dataKey="netProfitPkr"
                      stackId="catRev"
                      name="Your profit (90%)"
                      fill={ANALYTICS_COLORS.positive}
                      radius={[0, 0, 0, 0]}
                      barSize={24}
                    />
                    <Bar
                      dataKey="platformFeePkr"
                      stackId="catRev"
                      name="Platform fee (10%)"
                      fill={ANALYTICS_COLORS.amber}
                      radius={[0, 8, 8, 0]}
                      barSize={24}
                    />
                  </BarChart>
                </AnalyticsChartFrame>

                <div className="overflow-x-auto border-t border-[var(--border)] pt-3">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="text-[var(--text-muted)]">
                        <th className="pb-2 font-medium">Category</th>
                        <th className="pb-2 text-right font-medium">Jobs</th>
                        <th className="pb-2 text-right font-medium">
                          Total rev.
                        </th>
                        <th className="pb-2 text-right font-medium">
                          10% fee
                        </th>
                        <th className="pb-2 text-right font-medium">
                          Your profit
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
                            {formatPkrExact(item.earningsPkr)}
                          </td>
                          <td className="py-2 text-right tabular-nums text-[var(--warning)]">
                            {formatPkrExact(item.platformFeePkr)}
                          </td>
                          <td className="py-2 text-right font-semibold tabular-nums text-[var(--success)]">
                            {formatPkrExact(item.netProfitPkr)}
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
              </div>
            )}
          </AnalyticsChartCard>
        )}
      </div>
    </section>
  );
}
