import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchMarketplaceDiscovery } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { ProfessionalsDirectoryClient } from "@/components/customer/professionals-directory-client";

export default async function FindProfessionalsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/professionals");
  }

  const [discovery, favoritesState] = await Promise.all([
    fetchMarketplaceDiscovery(user.id),
    fetchCustomerFavoritesState(user.id),
  ]);

  return (
    <ProfessionalsDirectoryClient
      userId={user.id}
      professionals={discovery.professionals}
      categories={discovery.categories}
      areas={discovery.areas}
      popularJobs={discovery.popularJobs}
      initialSavedAtMap={favoritesState.savedAtMap}
      favoritesDbReady={favoritesState.dbReady}
    />
  );
}
