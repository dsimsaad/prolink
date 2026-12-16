import { redirect } from "next/navigation";
import { getCachedProfessionalState, getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalOverviewData } from "@/lib/pro/queries";
import { ProOverviewClient } from "@/components/pro/pro-overview-client";

export default async function ProfessionalOverviewPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro");
  }

  const proInfo = await getCachedProfessionalState();
  if (proInfo.state !== "approved") {
    return null;
  }

  const { profile, opportunities, offers, assignedJobs, analytics } =
    await fetchProfessionalOverviewData(user.id, user.email ?? "");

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
