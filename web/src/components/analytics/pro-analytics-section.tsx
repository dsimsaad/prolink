"use client";

import {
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
import {
  Briefcase,
  Clock,
  Percent,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { ProAnalyticsData } from "@/lib/analytics/types";
import {
  ANALYTICS_COLORS,
  AnalyticsChartCard,
  AnalyticsChartFrame,
  AnalyticsEmptyChart,
  AnalyticsKpiCard,
  AnalyticsSectionHeader,
  AnalyticsTooltip,
  formatPkrCompact,
  formatPkrExact,
} from "@/components/analytics/analytics-primitives";

export function ProAnalyticsSection({ data }: { data: ProAnalyticsData }) {
  const hasMonthlyActivity = data.monthlyTrend.some(
    (point) => point.earningsPkr > 0 || point.completedJobs > 0
  );
  const hasFunnelActivity = data.offerFunnel.some((stage) => stage.count > 0);

  return (
    <section
      aria-label="Professional performance analytics"
      className="space-y-5 rounded-2xl border border-gray-200/70 bg-[#F8FAF9] p-4 sm:p-5"
    >
      <AnalyticsSectionHeader
        title="Performance Analytics"
        subtitle="Earnings from completed jobs, quote acceptance rate, and conversion funnel."
      />

      {/* 4 KPI Number Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          label="Total Earnings (PKR)"
          value={formatPkrExact(data.totalEarningsPkr)}
          subtitle={
            data.completedJobs === 1
              ? "From 1 completed job"
              : `From ${data.completedJobs} completed jobs`
          }
          icon={<Wallet className="h-4 w-4" />}
        />

        <AnalyticsKpiCard
          label="Offer Win Rate"
          value={`${data.offerWinRatePct}%`}
          subtitle={`${data.offersAccepted} of ${data.offersSent} sent offers accepted`}
          icon={<Percent className="h-4 w-4" />}
          tone={data.offerWinRatePct > 0 ? "positive" : "default"}
        />

        <AnalyticsKpiCard
          label="Pending Earnings"
          value={formatPkrExact(data.pendingEarningsPkr)}
          subtitle={
            data.activeJobs === 0
              ? "No active jobs yet"
              : data.activeJobs === 1
                ? "From 1 active job"
                : `From ${data.activeJobs} active jobs`
          }
          icon={<Clock className="h-4 w-4" />}
        />

        <AnalyticsKpiCard
          label="Average Rating"
          value={
            <span className="inline-flex items-center gap-1.5">
              <span>
                {data.averageRating !== null
                  ? data.averageRating.toFixed(1)
                  : "—"}
              </span>
              <Star
                className="h-5 w-5 fill-[#F59E0B] text-[#F59E0B]"
                aria-hidden="true"
              />
            </span>
          }
          subtitle={
            data.reviewCount === 0
              ? "No customer reviews yet"
              : `${data.reviewCount} ${
                  data.reviewCount === 1 ? "verified review" : "verified reviews"
                }`
          }
          icon={<Star className="h-4 w-4" />}
        />
      </div>

      {/* 2 Charts (7 cols + 5 cols on desktop, stacked on mobile) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Monthly Earnings & Completed Jobs */}
        <AnalyticsChartCard
          title="Monthly Earnings & Completed Jobs"
          subtitle="Last 6 months revenue (PKR) paired with completed job count"
          className="lg:col-span-7"
          headerRight={
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0B5D3B]" />
                Earnings
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                Jobs
              </span>
            </div>
          }
        >
          {!hasMonthlyActivity ? (
            <AnalyticsEmptyChart
              icon={<TrendingUp className="h-5 w-5" />}
              title="No completed jobs in the last 6 months"
              description="Once customers confirm your completed work, monthly PKR earnings and job volume will appear here."
            />
          ) : (
            <AnalyticsChartFrame>
              <ComposedChart
                data={data.monthlyTrend}
                margin={{ top: 10, right: 8, left: -8, bottom: 0 }}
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
                  width={32}
                />
                <Tooltip
                  content={
                    <AnalyticsTooltip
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
                  name="Completed Jobs"
                  stroke={ANALYTICS_COLORS.positive}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#FFFFFF", stroke: ANALYTICS_COLORS.positive, strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: ANALYTICS_COLORS.positive }}
                />
              </ComposedChart>
            </AnalyticsChartFrame>
          )}
        </AnalyticsChartCard>

        {/* Offer Conversion Funnel */}
        <AnalyticsChartCard
          title="Offer Conversion Funnel"
          subtitle="Progression from quotes sent to hired and completed jobs"
          className="lg:col-span-5"
        >
          {!hasFunnelActivity ? (
            <AnalyticsEmptyChart
              icon={<Briefcase className="h-5 w-5" />}
              title="No offer activity yet"
              description="Send quotes on open customer opportunities to track how offers convert into completed work."
            />
          ) : (
            <div className="space-y-4">
              <AnalyticsChartFrame>
                <BarChart
                  data={data.offerFunnel}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 4, bottom: 8 }}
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
                    width={88}
                    tick={{ fontSize: 12, fill: "#334155", fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#F8FAF9" }}
                    content={
                      <AnalyticsTooltip
                        valueFormatter={(val) => val.toLocaleString("en-PK")}
                      />
                    }
                  />
                  <Bar
                    dataKey="count"
                    name="Count"
                    radius={[0, 8, 8, 0]}
                    barSize={28}
                  >
                    {data.offerFunnel.map((entry) => (
                      <Cell key={entry.stage} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </AnalyticsChartFrame>

              <div className="grid grid-cols-3 gap-2 border-t border-gray-100 pt-3">
                {data.offerFunnel.map((step) => (
                  <div
                    key={step.stage}
                    className="rounded-xl bg-[#F8FAF9] px-2.5 py-2 text-center"
                  >
                    <p className="truncate text-[11px] font-medium text-gray-500">
                      {step.stage}
                    </p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-gray-900">
                      {step.count}
                      <span className="ml-1 text-[11px] font-medium text-gray-500">
                        ({step.conversionPct}%)
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </AnalyticsChartCard>
      </div>
    </section>
  );
}
