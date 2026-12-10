import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { siteConfig } from "@/config/site";
import { fetchProfessionalLevelOverview } from "@/lib/levels/queries";
import { ProLevelClient } from "@/components/pro/pro-level-client";

export const metadata: Metadata = {
  title: `My Level & Challenges | ${siteConfig.name}`,
};

export default async function ProfessionalLevelPage() {
  const user = await getCachedUser();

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
