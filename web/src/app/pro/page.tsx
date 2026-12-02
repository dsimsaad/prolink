import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
} from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import {
  fetchProfessionalAssignedJobs,
  fetchProfessionalOffers,
  fetchProfessionalOpportunities,
  fetchProfessionalProfileData,
} from "@/lib/pro/queries";
import { fetchProfessionalAnalytics } from "@/lib/pro/analytics";
import { ProAnalyticsSection } from "@/components/analytics/pro-analytics-section";
import { formatPkr } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";

export default async function ProfessionalOverviewPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro");
  }

  const [
    profileBundle,
    opportunities,
    offers,
    assignedJobs,
    analytics,
  ] = await Promise.all([
    fetchProfessionalProfileData(user.id, user.email ?? ""),
    fetchProfessionalOpportunities(user.id),
    fetchProfessionalOffers(user.id),
    fetchProfessionalAssignedJobs(user.id),
    fetchProfessionalAnalytics(user.id),
  ]);

  const { profile } = profileBundle;

  const myCategorySet = new Set(profile.category_ids);
  const myAreaSet = new Set(profile.area_ids);

  const matchingNewOpportunities = opportunities.filter(
    (o) =>
      !o.my_offer &&
      (myCategorySet.size === 0 || myCategorySet.has(o.category_id)) &&
      (myAreaSet.size === 0 || myAreaSet.has(o.area_id))
  );

  const pendingOffers = offers.filter((o) => o.status === "pending");
  const activeJobs = assignedJobs.filter(
    (j) => j.status === "Assigned" || j.status === "In progress"
  );
  const completedJobs = assignedJobs.filter((j) => j.status === "Completed");

  const missingItems: string[] = [];
  if (profile.bio.trim().length < 30) {
    missingItems.push("Add a bio (at least 30 characters)");
  }
  if (profile.category_ids.length === 0) {
    missingItems.push("Select at least 1 trade category");
  }
  if (profile.area_ids.length === 0) {
    missingItems.push("Select at least 1 Lahore service area");
  }
  if (!profile.base_location) {
    missingItems.push("Set your base location");
  }
  if (!profile.phone.trim()) {
    missingItems.push("Add your 11-digit mobile phone number");
  }

  const totalChecklistSteps = 5;
  const completedChecklistSteps = totalChecklistSteps - missingItems.length;

  const attentionItems = [
    ...assignedJobs
      .filter((j) => j.status === "Assigned")
      .map((j) => ({
        id: `start-${j.id}`,
        title: j.title,
        status: "Assigned",
        statusLabel: "Ready to start",
        reason: `${j.customer_name} accepted your offer${
          j.agreed_price ? ` of ${formatPkr(j.agreed_price)}` : ""
        }. Start work when you arrive.`,
        ctaLabel: "Open job",
        href: `/pro/jobs/${j.id}`,
      })),
    ...assignedJobs
      .filter((j) => j.status === "In progress")
      .map((j) => ({
        id: `progress-${j.id}`,
        title: j.title,
        status: "In progress",
        statusLabel: j.professional_marked_done_at ? "Awaiting confirmation" : "In progress",
        reason: j.professional_marked_done_at
          ? "Marked done. Waiting for the customer to confirm."
          : `Work underway for ${j.customer_name} in ${j.area_name}.`,
        ctaLabel: "Manage",
        href: `/pro/jobs/${j.id}`,
      })),
    ...matchingNewOpportunities.slice(0, 3).map((opp) => ({
      id: `match-${opp.id}`,
      title: opp.title,
      status: "Open",
      statusLabel: "New match",
      reason: `Matches your trade (${opp.category_name}) in ${opp.area_name}.`,
      ctaLabel: "View",
      href: `/pro/opportunities/${opp.id}`,
    })),
  ];

  const isFirstTimePro = offers.length === 0 && assignedJobs.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Browse matching service requests in Lahore, send transparent PKR quotes, and manage assigned jobs."
        primaryAction={{
          label: "Browse opportunities",
          href: "/pro/opportunities",
          icon: <Compass className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      {missingItems.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1 space-y-2">
              <Progress
                value={completedChecklistSteps}
                max={totalChecklistSteps}
                label="Profile completeness"
              />
              <p className="text-[13px] text-[var(--text-muted)]">
                Remaining: {missingItems.join(" · ")}
              </p>
            </div>
            <ButtonLink href="/pro/profile" variant="secondary" size="sm">
              Complete profile
            </ButtonLink>
          </div>
        </Card>
      )}

      <section
        aria-label="Professional workspace metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="New opportunities"
          value={matchingNewOpportunities.length}
          caption="Open in your skills and areas"
          href="/pro/opportunities"
          mascotPose="search"
        />
        <StatCard
          label="Pending offers"
          value={pendingOffers.length}
          caption="Awaiting customer decision"
          href="/pro/offers"
          mascotPose="checklist"
        />
        <StatCard
          label="Active jobs"
          value={activeJobs.length}
          caption="Assigned or in progress"
          href="/pro/jobs"
          accent="sky"
          mascotSprite="run"
        />
        <StatCard
          label="Completed jobs"
          value={completedJobs.length}
          caption="Confirmed by customers"
          href="/pro/jobs?tab=completed"
          mascotPose="celebrate"
        />
      </section>

      <Card>
        <CardHeader
          title="Needs attention"
          description="Accepted offers ready to start, active jobs, and new matches"
          action={
            <Link
              href="/pro/jobs"
              className="text-sm font-medium text-[var(--primary)] hover:underline"
            >
              All jobs
            </Link>
          }
        />

        {attentionItems.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6" />}
            title="Nothing needs attention"
            description="No accepted jobs or new matches need action right now."
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {attentionItems.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={item.href}
                      className="truncate text-sm font-medium text-[var(--text)] hover:text-[var(--primary)]"
                    >
                      {item.title}
                    </Link>
                    <StatusChip status={item.status} label={item.statusLabel} />
                  </div>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {item.reason}
                  </p>
                </div>
                <ButtonLink
                  href={item.href}
                  variant="secondary"
                  size="sm"
                  icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {item.ctaLabel}
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isFirstTimePro && (
        <Card>
          <EmptyState
            icon={<Compass className="h-6 w-6" />}
            title="No offers sent yet"
            description="Browse open customer requests matching your trade categories and Lahore service areas to send your first quote."
            action={
              <ButtonLink
                href="/pro/opportunities"
                icon={<Compass className="h-4 w-4" aria-hidden="true" />}
              >
                Browse opportunities
              </ButtonLink>
            }
          />
        </Card>
      )}

      <ProAnalyticsSection data={analytics} />
    </div>
  );
}
