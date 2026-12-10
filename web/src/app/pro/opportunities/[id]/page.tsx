import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import {
  fetchOpportunityDetail,
  fetchProfessionalMatchingScope,
} from "@/lib/pro/queries";
import { OpportunityDetailClient } from "@/components/pro/opportunity-detail-client";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default async function OpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, user] = await Promise.all([params, getCachedUser()]);

  if (!user) {
    redirect(`/sign-in?next=/pro/opportunities/${encodeURIComponent(id)}`);
  }

  const [opportunity, matchingScope] = await Promise.all([
    fetchOpportunityDetail(id, user.id),
    fetchProfessionalMatchingScope(user.id),
  ]);

  if (!opportunity) {
    return (
      <Card>
        <EmptyState
          title="Opportunity not available"
          description="This job may have been assigned, closed by the customer, or does not exist."
          action={
            <ButtonLink href="/pro/opportunities" variant="secondary">
              Back to opportunities
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  const hasMatchingCategory = matchingScope.myCategoryIds.includes(
    opportunity.category_id
  );

  const isJobOpen =
    (opportunity.status === "Open" ||
      opportunity.status === "Offers received") &&
    (!opportunity.expires_at ||
      new Date(opportunity.expires_at).getTime() > new Date().getTime());

  return (
    <OpportunityDetailClient
      opportunity={opportunity}
      areas={matchingScope.areas}
      hasMatchingCategory={hasMatchingCategory}
      isJobOpen={isJobOpen}
    />
  );
}
