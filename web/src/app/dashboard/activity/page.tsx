import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { siteConfig } from "@/config/site";
import { fetchPortalActivityHistory } from "@/lib/activity/queries";
import { ActivityHistoryClient } from "@/components/activity/activity-history-client";

export const metadata: Metadata = {
  title: `Activity History | ${siteConfig.name}`,
};

export default async function CustomerActivityPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/activity");
  }

  const items = await fetchPortalActivityHistory("customer", user.id);

  return <ActivityHistoryClient portal="customer" items={items} />;
}
