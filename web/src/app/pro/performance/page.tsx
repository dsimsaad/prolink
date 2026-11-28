import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Briefcase, FileText, Percent, Wallet } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalStats } from "@/lib/pro/queries";
import { formatKarachiDate, formatPkr } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { BarChart } from "@/components/ui/bar-chart";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/ui/stat-card";

export default async function ProfessionalPerformancePage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/performance");
  }

  const stats = await fetchProfessionalStats();

  const acceptanceRate =
    stats.offers_sent > 0
      ? Math.round((stats.offers_accepted / stats.offers_sent) * 100)
      : 0;

  const chartData = stats.weekly_offers.map((bucket) => {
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance"
        description="Real counts from your submitted offers, assigned jobs, and customer reviews."
      />

      <section
        aria-label="Performance statistics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="Offers sent"
          value={stats.offers_sent}
          caption={`${stats.offers_pending} pending · ${stats.offers_withdrawn} withdrawn`}
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          label="Offers accepted"
          value={`${stats.offers_accepted} (${acceptanceRate}%)`}
          caption="Acceptance rate across all quotes"
          icon={<Percent className="h-5 w-5" />}
        />
        <StatCard
          label="Completed jobs"
          value={stats.jobs_completed}
          caption={`${stats.jobs_active} currently active`}
          icon={<Briefcase className="h-5 w-5" />}
        />
        <StatCard
          label="Reviews and rating"
          value={
            stats.reviews_count > 0 && stats.avg_rating !== null
              ? `${Number(stats.avg_rating).toFixed(1)} / 5`
              : "New"
          }
          caption={`${stats.reviews_count} ${
            stats.reviews_count === 1 ? "review" : "reviews"
          } received`}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-3 lg:col-span-5">
          <CardHeader
            title="Agreed value of completed jobs"
            action={
              <Wallet
                className="h-5 w-5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            }
          />
          <p className="text-[28px] font-semibold tabular-nums text-[var(--text)]">
            {formatPkr(stats.completed_agreed_value)}
          </p>
          <p className="text-sm font-medium text-[var(--text)]">
            Quoted value, not tracked payments
          </p>
          <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
            Sum of your accepted offer prices on jobs marked as Completed. Prices
            are agreed and settled directly between customer and professional;
            ProLink does not process payments or hold funds.
          </p>
        </Card>

        <Card className="space-y-4 lg:col-span-7">
          <CardHeader
            title="Offers sent per week"
            description="Weekly quote volume over the last 8 weeks"
          />

          {chartData.length === 0 ? (
            <EmptyState
              title="No weekly data yet"
              description="Send offers on open jobs to track your weekly quote volume."
            />
          ) : (
            <BarChart
              data={chartData}
              ariaLabel="Offers sent per week over the last 8 weeks"
              valueLabel="Offers"
            />
          )}
        </Card>
      </div>
    </div>
  );
}
