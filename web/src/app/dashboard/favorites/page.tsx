import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { siteConfig } from "@/config/site";
import { fetchMarketplaceDiscovery } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { FavoritesClient } from "@/components/customer/favorites-client";

export const metadata: Metadata = {
  title: `Favorite Professionals | ${siteConfig.name}`,
};

export default async function FavoriteProfessionalsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/favorites");
  }

  const favoritesState = await fetchCustomerFavoritesState(user.id);
  const discovery = await fetchMarketplaceDiscovery(user.id, {
    includePopularJobs: false,
    onlyProfileIds: favoritesState.dbReady
      ? Object.keys(favoritesState.savedAtMap)
      : undefined,
  });

  return (
    <FavoritesClient
      userId={user.id}
      allProfessionals={discovery.professionals}
      categories={discovery.categories}
      initialSavedAtMap={favoritesState.savedAtMap}
      favoritesDbReady={favoritesState.dbReady}
    />
  );
}
