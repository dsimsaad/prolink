import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchMarketplaceInsightsForPro } from "@/lib/insights/queries";
import { InsightsView } from "@/components/insights/insights-view";

export const dynamic = "force-dynamic";

export default async function ProfessionalInsightsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/insights");
  }

  const payload = await fetchMarketplaceInsightsForPro(supabase, user.id);

  return <InsightsView payload={payload} />;
}
