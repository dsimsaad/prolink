import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  fetchCustomerJobs,
  fetchCustomerRecentEvents,
} from "@/lib/customer/queries";
import { CustomerOverviewClient } from "@/components/customer/customer-overview-client";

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

  return <CustomerOverviewClient jobs={jobs} recentEvents={recentEvents} />;
}
