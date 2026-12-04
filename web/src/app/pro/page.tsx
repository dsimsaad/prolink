import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  fetchProfessionalAssignedJobs,
  fetchProfessionalOffers,
  fetchProfessionalOpportunities,
  fetchProfessionalProfileData,
} from "@/lib/pro/queries";
import { fetchProfessionalAnalytics } from "@/lib/pro/analytics";
import { ProOverviewClient } from "@/components/pro/pro-overview-client";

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

  return (
    <ProOverviewClient
      profile={profileBundle.profile}
      opportunities={opportunities}
      offers={offers}
      assignedJobs={assignedJobs}
      analytics={analytics}
    />
  );
}
