import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchMarketplaceDiscovery } from "@/lib/customer/professionals";
import { fetchCustomerFavoritesState } from "@/lib/customer/favorites";
import { ProfessionalsDirectoryClient } from "@/components/customer/professionals-directory-client";

export default async function FindProfessionalsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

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
