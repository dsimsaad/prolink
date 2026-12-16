import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchCustomerOverviewData } from "@/lib/customer/queries";
import { CustomerOverviewClient } from "@/components/customer/customer-overview-client";

export default async function CustomerOverviewPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard");
  }

  const { jobs, recentEvents } = await fetchCustomerOverviewData(user.id);

  return <CustomerOverviewClient jobs={jobs} recentEvents={recentEvents} />;
}
