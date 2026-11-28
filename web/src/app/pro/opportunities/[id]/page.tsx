import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  fetchOpportunityDetail,
  fetchProfessionalProfileData,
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
  const { id } = await params;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/sign-in?next=/pro/opportunities/${encodeURIComponent(id)}`);
  }

  const [opportunity, profileBundle] = await Promise.all([
    fetchOpportunityDetail(id, user.id),
    fetchProfessionalProfileData(user.id, user.email ?? ""),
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

  const hasMatchingCategory = profileBundle.profile.category_ids.includes(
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
      areas={profileBundle.areas}
      hasMatchingCategory={hasMatchingCategory}
      isJobOpen={isJobOpen}
    />
  );
}
