import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { fetchCustomerJobs } from "@/lib/customer/queries";
import {
  JobsListClient,
  type CustomerJobTabFilter,
} from "@/components/customer/jobs-list-client";
import { PageHeader } from "@/components/shell/page-header";

const VALID_TABS: CustomerJobTabFilter[] = [
  "all",
  "open",
  "offers",
  "in_progress",
  "completed",
  "closed",
];

export default async function CustomerJobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/jobs");
  }

  const jobs = await fetchCustomerJobs(user.id);
  const initialTab: CustomerJobTabFilter =
    tab && VALID_TABS.includes(tab as CustomerJobTabFilter)
      ? (tab as CustomerJobTabFilter)
      : "all";

  return (
    <div className="space-y-6">
      <PageHeader
        title="My jobs"
        description="Track drafts, open requests, incoming offers, active assignments, and completed work."
        primaryAction={{
          label: "Post a job",
          href: "/dashboard/jobs/new",
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <JobsListClient jobs={jobs} initialTab={initialTab} />
    </div>
  );
}
