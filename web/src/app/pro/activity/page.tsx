import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { siteConfig } from "@/config/site";
import { fetchPortalActivityHistory } from "@/lib/activity/queries";
import { ActivityHistoryClient } from "@/components/activity/activity-history-client";

export const metadata: Metadata = {
  title: `Activity History | ${siteConfig.name}`,
};

export default async function ProfessionalActivityPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/activity");
  }

  const items = await fetchPortalActivityHistory("professional", user.id);

  return <ActivityHistoryClient portal="professional" items={items} />;
}
