import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchMarketplaceInsightsForAdmin } from "@/lib/insights/queries";
import { InsightsView } from "@/components/insights/insights-view";

export const dynamic = "force-dynamic";

export default async function AdminInsightsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/admin/insights");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.is_suspended || profile.role !== "admin") {
    redirect("/dashboard");
  }

  const payload = await fetchMarketplaceInsightsForAdmin(supabase);

  return <InsightsView payload={payload} />;
}
