import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { fetchMarketplaceProfessionalDetail } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { ProfessionalDetailClient } from "@/components/customer/professional-detail-client";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default async function ProfessionalProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ request?: string }>;
}) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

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
            <ButtonLink href="/dashboard/professionals" variant="secondary">
              Back to Find professionals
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
    />
  );
}
