import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { siteConfig } from "@/config/site";
import { fetchProfessionalLevelOverview } from "@/lib/levels/queries";
import { ProLevelClient } from "@/components/pro/pro-level-client";

export const metadata: Metadata = {
  title: `My Level & Challenges | ${siteConfig.name}`,
};

export default async function ProfessionalLevelPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/level");
  }

  const overview = await fetchProfessionalLevelOverview(user.id);

  return (
    <ProLevelClient
      userId={user.id}
      initialXp={overview.xp}
      initialMetrics={overview.metrics}
      initialClaimedChallengeIds={overview.claimedChallengeIds}
      initialDbClaimedChallengeIds={overview.dbClaimedChallengeIds}
    />
  );
}
