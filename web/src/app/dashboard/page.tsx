import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchCustomerOverviewData } from "@/lib/customer/queries";
import { CustomerOverviewClient } from "@/components/customer/customer-overview-client";
import { SkeletonPage } from "@/components/ui/skeleton";

async function CustomerOverviewContent({ userId }: { userId: string }) {
  const { jobs, recentEvents } = await fetchCustomerOverviewData(userId);
  return <CustomerOverviewClient jobs={jobs} recentEvents={recentEvents} />;
}

export default async function CustomerOverviewPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard");
  }

  return (
    <Suspense fallback={<SkeletonPage />}>
      <CustomerOverviewContent userId={user.id} />
    </Suspense>
  );
}
