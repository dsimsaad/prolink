import { redirect } from "next/navigation";
import { getCachedUser, getServerSupabase } from "@/lib/auth/server-viewer";
import { fetchMarketplaceInsightsForPro } from "@/lib/insights/queries";
import { InsightsView } from "@/components/insights/insights-view";

export const dynamic = "force-dynamic";

export default async function ProfessionalInsightsPage() {
  const [user, supabase] = await Promise.all([
    getCachedUser(),
    getServerSupabase(),
  ]);

  if (!user) {
    redirect("/sign-in?next=/pro/insights");
  }

  const payload = await fetchMarketplaceInsightsForPro(supabase, user.id);

  return <InsightsView payload={payload} />;
}
