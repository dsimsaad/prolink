import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { siteConfig } from "@/config/site";
import { fetchPortalActivityHistory } from "@/lib/activity/queries";
import { ActivityHistoryClient } from "@/components/activity/activity-history-client";

export const metadata: Metadata = {
  title: `Activity History | ${siteConfig.name}`,
};

export default async function CustomerActivityPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/activity");
  }

  const items = await fetchPortalActivityHistory("customer", user.id);

  return <ActivityHistoryClient portal="customer" items={items} />;
}
