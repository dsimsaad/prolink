import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchCustomerJobs } from "@/lib/customer/queries";
import {
  JobsListClient,
  type CustomerJobTabFilter,
} from "@/components/customer/jobs-list-client";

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
  const [{ tab }, user] = await Promise.all([searchParams, getCachedUser()]);

  if (!user) {
    redirect("/sign-in?next=/dashboard/jobs");
  }

  const jobs = await fetchCustomerJobs(user.id);
  const initialTab: CustomerJobTabFilter =
    tab && VALID_TABS.includes(tab as CustomerJobTabFilter)
      ? (tab as CustomerJobTabFilter)
      : "all";

  return <JobsListClient jobs={jobs} initialTab={initialTab} />;
}
