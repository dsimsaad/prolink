import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Inbox,
  Plus,
  Search,
} from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import {
  fetchCustomerJobs,
  fetchCustomerRecentEvents,
} from "@/lib/customer/queries";
import { formatKarachiDateTime } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";

export default async function CustomerOverviewPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard");
  }

  const jobs = await fetchCustomerJobs(user.id);
  const recentEvents = await fetchCustomerRecentEvents(
    jobs.map((j) => j.id),
    8
  );

  const activeJobsCount = jobs.filter((j) =>
    ["Open", "Offers received", "Assigned", "In progress"].includes(j.status)
  ).length;

  const offersWaitingCount = jobs
    .filter((j) => j.status === "Open" || j.status === "Offers received")
    .reduce((acc, j) => acc + j.pending_offer_count, 0);

  const inProgressCount = jobs.filter(
    (j) => j.status === "Assigned" || j.status === "In progress"
  ).length;

  const completedCount = jobs.filter((j) => j.status === "Completed").length;

  const attentionItems = [
    ...jobs
      .filter((j) => j.status === "In progress" && j.professional_marked_done_at)
      .map((j) => ({
        id: `marked-done-${j.id}`,
        title: j.title,
        status: "In progress",
        statusLabel: "Marked done",
        reason: "Professional marked the work as done. Confirm completion.",
        ctaLabel: "Confirm",
        href: `/dashboard/jobs/${j.id}`,
      })),
    ...jobs
      .filter(
        (j) =>
          (j.status === "Open" || j.status === "Offers received") &&
          j.pending_offer_count > 0
      )
      .map((j) => ({
        id: `offers-${j.id}`,
        title: j.title,
        status: j.status,
        statusLabel: `${j.pending_offer_count} ${
          j.pending_offer_count === 1 ? "offer" : "offers"
        }`,
        reason: "Compare quotes and accept a professional.",
        ctaLabel: "Review",
        href: `/dashboard/jobs/${j.id}`,
      })),
    ...jobs
      .filter((j) => j.status === "In progress" && !j.professional_marked_done_at)
      .map((j) => ({
        id: `progress-${j.id}`,
        title: j.title,
        status: j.status,
        statusLabel: "In progress",
        reason: "Confirm completion once the work is finished.",
        ctaLabel: "Open",
        href: `/dashboard/jobs/${j.id}`,
      })),
    ...jobs
      .filter((j) => j.status === "Completed" && !j.has_review)
      .map((j) => ({
        id: `review-${j.id}`,
        title: j.title,
        status: j.status,
        statusLabel: "Review pending",
        reason: "Rate the completed service.",
        ctaLabel: "Review",
        href: `/dashboard/jobs/${j.id}`,
      })),
    ...jobs
      .filter((j) => j.status === "Draft")
      .map((j) => ({
        id: `draft-${j.id}`,
        title: j.title,
        status: j.status,
        statusLabel: "Draft",
        reason: "Finish editing and publish when ready.",
        ctaLabel: "Edit",
        href: `/dashboard/jobs/${j.id}/edit`,
      })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Manage your service requests, browse verified pros, and compare offers in Lahore."
        secondaryAction={{
          label: "Find professionals",
          href: "/dashboard/professionals",
          icon: <Search className="h-4 w-4" aria-hidden="true" />,
        }}
        primaryAction={{
          label: "Post a job",
          href: "/dashboard/jobs/new",
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <section
        aria-label="Job summary metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="Active jobs"
          value={activeJobsCount}
          caption="Open or assigned requests"
          href="/dashboard/jobs?tab=open"
          icon={<Briefcase className="h-5 w-5" />}
        />
        <StatCard
          label="Offers waiting"
          value={offersWaitingCount}
          caption="Pending quotes to compare"
          href="/dashboard/jobs?tab=offers"
          icon={<Inbox className="h-5 w-5" />}
        />
        <StatCard
          label="In progress"
          value={inProgressCount}
          caption="Assigned or underway"
          href="/dashboard/jobs?tab=in_progress"
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Completed"
          value={completedCount}
          caption="Confirmed completed jobs"
          href="/dashboard/jobs?tab=completed"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
      </section>

      {jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase className="h-6 w-6" />}
            title="No jobs posted yet"
            description="Describe the work you need done in Lahore to receive itemised quotes from local professionals."
            action={
              <ButtonLink
                href="/dashboard/jobs/new"
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Post a job
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader
              title="Needs attention"
              description="Offers to review, active work, and pending reviews"
              action={
                <Link
                  href="/dashboard/jobs"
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
                description="No jobs currently require action from you."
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
                        <StatusChip
                          status={item.status}
                          label={item.statusLabel}
                        />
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

          <Card className="lg:col-span-5">
            <CardHeader
              title="Recent activity"
              description="Latest status updates across your jobs"
            />

            {recentEvents.length === 0 ? (
              <EmptyState
                icon={<Clock className="h-6 w-6" />}
                title="No status events yet"
                description="Events appear here as your jobs are published, assigned, and completed."
              />
            ) : (
              <div className="pt-4">
                <Timeline
                  items={recentEvents.map((ev) => ({
                    id: ev.id,
                    title: ev.job_title,
                    badge: <StatusChip status={ev.to_status} />,
                    note: ev.note,
                    timestamp: formatKarachiDateTime(ev.at),
                  }))}
                />
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
