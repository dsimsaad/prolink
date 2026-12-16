import { redirect } from "next/navigation";
import { getCachedUser, getServerSupabase } from "@/lib/auth/server-viewer";
import { fetchMarketplaceInsightsForAdmin } from "@/lib/insights/queries";
import { DynamicInsightsView } from "@/components/insights/dynamic-insights-view";

export const dynamic = "force-dynamic";

export default async function AdminMarketInsightsPage() {
  const [user, supabase] = await Promise.all([
    getCachedUser(),
    getServerSupabase(),
  ]);

  if (!user) {
    redirect("/sign-in?next=/admin/market-insights");
  }

  const payload = await fetchMarketplaceInsightsForAdmin(supabase);

  return <DynamicInsightsView payload={payload} />;
}
