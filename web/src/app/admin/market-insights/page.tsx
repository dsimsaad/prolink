import { redirect } from "next/navigation";
import { getCachedUser, getServerSupabase } from "@/lib/auth/server-viewer";
import { fetchMarketplaceInsightsForAdmin } from "@/lib/insights/queries";
import { InsightsView } from "@/components/insights/insights-view";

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

  return <InsightsView payload={payload} />;
}
