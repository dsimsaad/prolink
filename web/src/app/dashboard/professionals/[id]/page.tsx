import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchMarketplaceProfessionalDetail } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { ProfessionalDetailClient } from "@/components/customer/professional-detail-client";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ProfessionalProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ request?: string; fromJob?: string }>;
}) {
  const [{ id }, resolvedSearchParams, user] = await Promise.all([
    params,
    searchParams,
    getCachedUser(),
  ]);

  const fromJobId =
    resolvedSearchParams.fromJob && UUID_REGEX.test(resolvedSearchParams.fromJob)
      ? resolvedSearchParams.fromJob
      : null;

  if (!user) {
    redirect(
      `/sign-in?next=${encodeURIComponent(`/dashboard/professionals/${id}`)}`
    );
  }

  const [{ professional, categories, areas }, favoritesState] =
    await Promise.all([
      fetchMarketplaceProfessionalDetail(id, user.id),
      fetchCustomerFavoritesState(user.id),
    ]);

  if (!professional) {
    return (
      <Card>
        <EmptyState
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
          title="Professional not found"
          description="This professional profile is unavailable or no longer active."
          action={
            <ButtonLink
              href={
                fromJobId
                  ? `/dashboard/jobs/${fromJobId}`
                  : "/dashboard/professionals"
              }
              variant="secondary"
            >
              {fromJobId ? "Back to job" : "Back to Find professionals"}
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  return (
    <ProfessionalDetailClient
      userId={user.id}
      professional={professional}
      categories={categories}
      areas={areas}
      openRequestInitially={resolvedSearchParams.request === "1"}
      initialIsFavorite={Boolean(favoritesState.savedAtMap[professional.profile_id])}
      favoritesDbReady={favoritesState.dbReady}
      fromJobId={fromJobId}
    />
  );
}
