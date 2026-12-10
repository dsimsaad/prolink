import { redirect } from "next/navigation";
import { Compass, LineChart, Wallet } from "lucide-react";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalStats } from "@/lib/pro/queries";
import { fetchProfessionalAnalytics } from "@/lib/pro/analytics";
import { computeRevenueSplit, PLATFORM_COMMISSION_PCT } from "@/lib/revenue/commission";
import { formatKarachiDate, formatPkr } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ProAnalyticsSection } from "@/components/analytics/pro-analytics-section";
import { BarChart } from "@/components/ui/bar-chart";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default async function ProfessionalPerformancePage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/performance");
  }

  const [stats, analytics] = await Promise.all([
    fetchProfessionalStats(),
    fetchProfessionalAnalytics(user.id),
  ]);

  const weeklyChartData = stats.weekly_offers.map((bucket) => {
    const shortDate = bucket.week_start
      ? new Date(bucket.week_start).toLocaleDateString("en-PK", {
          month: "short",
          day: "numeric",
        })
      : "—";
    return {
      label: shortDate,
      fullLabel: bucket.week_start
        ? `Week of ${formatKarachiDate(bucket.week_start)}`
        : shortDate,
      value: bucket.count,
    };
  });

  const completedSplit = computeRevenueSplit(stats.completed_agreed_value);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance"
        titleKey="pro.performance.title"
        primaryAction={{
          label: "Market insights",
          labelKey: "pro.insights.title",
          href: "/pro/insights",
          icon: <LineChart className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <ProAnalyticsSection data={analytics} variant="full" />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-4 lg:col-span-5">
          <CardHeader
            title="Revenue & 10% platform commission"
            action={
              <Wallet
                className="h-5 w-5 text-[var(--primary)]"
                aria-hidden="true"
              />
            }
          />
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Your Net Profit (90%)
            </p>
            <p className="text-[28px] font-bold tracking-tight tabular-nums text-[var(--success)]">
              {formatPkr(completedSplit.netProfitPkr)}
            </p>
          </div>
          <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">
                Total completed job revenue (100%)
              </span>
              <span className="font-semibold tabular-nums text-[var(--text)]">
                {formatPkr(completedSplit.grossPkr)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">
                ProLink platform fee ({PLATFORM_COMMISSION_PCT}%)
              </span>
              <span className="font-semibold tabular-nums text-[var(--warning)]">
                − {formatPkr(completedSplit.platformFeePkr)}
              </span>
            </div>
          </div>
        </Card>

        <Card className="space-y-4 lg:col-span-7">
          <CardHeader title="Weekly quoting cadence" />

          {weeklyChartData.length === 0 ||
          weeklyChartData.every((d) => d.value === 0) ? (
            <EmptyState
              icon={<Compass className="h-6 w-6" />}
              title="No weekly quoting activity yet"
              description="Send offers on open jobs to track your week-by-week quoting consistency."
            />
          ) : (
            <BarChart
              data={weeklyChartData}
              ariaLabel="Offers sent per week over the last 8 weeks"
              valueLabel="Offers"
            />
          )}
        </Card>
      </div>
    </div>
  );
}
