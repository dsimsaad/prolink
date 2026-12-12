import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCachedProfessionalState, getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalOverviewData } from "@/lib/pro/queries";
import { ProOverviewClient } from "@/components/pro/pro-overview-client";
import { SkeletonPage } from "@/components/ui/skeleton";

async function ProfessionalOverviewContent({
  userId,
  email,
}: {
  userId: string;
  email: string;
}) {
  const { profile, opportunities, offers, assignedJobs, analytics } =
    await fetchProfessionalOverviewData(userId, email);

  return (
    <ProOverviewClient
      profile={profile}
      opportunities={opportunities}
      offers={offers}
      assignedJobs={assignedJobs}
      analytics={analytics}
      nowIso={new Date().toISOString()}
    />
  );
}

export default async function ProfessionalOverviewPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro");
  }

  const proInfo = await getCachedProfessionalState();
  if (proInfo.state !== "approved") {
    return null;
  }

  return (
    <Suspense fallback={<SkeletonPage />}>
      <ProfessionalOverviewContent userId={user.id} email={user.email ?? ""} />
    </Suspense>
  );
}
