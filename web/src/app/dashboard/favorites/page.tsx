import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { siteConfig } from "@/config/site";
import { fetchMarketplaceDiscovery } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { FavoritesClient } from "@/components/customer/favorites-client";

export const metadata: Metadata = {
  title: `Favorite Professionals | ${siteConfig.name}`,
};

export default async function FavoriteProfessionalsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/favorites");
  }

  const [discovery, favoritesState] = await Promise.all([
    fetchMarketplaceDiscovery(user.id),
    fetchCustomerFavoritesState(user.id),
  ]);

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
