import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  fetchProfessionalOpportunities,
  fetchProfessionalProfileData,
} from "@/lib/pro/queries";
import { OpportunitiesClient } from "@/components/pro/opportunities-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalOpportunitiesPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/opportunities");
  }

  const [opportunities, profileBundle] = await Promise.all([
    fetchProfessionalOpportunities(user.id),
    fetchProfessionalProfileData(user.id, user.email ?? ""),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Find Jobs"
        titleKey="pro.opportunities.title"
        description="Explore popular trade categories, browse recent customer requests in Lahore, and filter by price or nearest location."
        descriptionKey="pro.opportunities.description"
      />

      <OpportunitiesClient
        initialJobs={opportunities}
        categories={profileBundle.categories}
        areas={profileBundle.areas}
        myCategoryIds={profileBundle.profile.category_ids}
        myAreaIds={profileBundle.profile.area_ids}
      />
    </div>
  );
}
