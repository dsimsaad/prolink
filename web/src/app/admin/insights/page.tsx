import { redirect } from "next/navigation";
import {
  getCachedProfileRow,
  getServerSupabase,
  getVerifiedUser,
} from "@/lib/auth/server-viewer";
import { fetchMarketplaceInsightsForAdmin } from "@/lib/insights/queries";
import { InsightsView } from "@/components/insights/insights-view";

export const dynamic = "force-dynamic";

export default async function AdminInsightsPage() {
  const [user, supabase] = await Promise.all([
    getVerifiedUser(),
    getServerSupabase(),
  ]);

  if (!user) {
    redirect("/sign-in?next=/admin/insights");
  }

  const profile = await getCachedProfileRow(user.id);

  if (!profile || profile.is_suspended || profile.role !== "admin") {
    redirect("/dashboard");
  }

  const payload = await fetchMarketplaceInsightsForAdmin(supabase);

  return <InsightsView payload={payload} />;
}
