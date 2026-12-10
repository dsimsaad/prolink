import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import {
  fetchProfessionalMatchingScope,
  fetchProfessionalOpportunities,
} from "@/lib/pro/queries";
import { OpportunitiesClient } from "@/components/pro/opportunities-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalOpportunitiesPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/opportunities");
  }

  const [opportunities, matchingScope] = await Promise.all([
    fetchProfessionalOpportunities(user.id),
    fetchProfessionalMatchingScope(user.id),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Find Jobs"
        titleKey="pro.opportunities.title"
      />

      <OpportunitiesClient
        initialJobs={opportunities}
        categories={matchingScope.categories}
        areas={matchingScope.areas}
        myCategoryIds={matchingScope.myCategoryIds}
        myAreaIds={matchingScope.myAreaIds}
      />
    </div>
  );
}
