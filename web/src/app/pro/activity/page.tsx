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

export default async function ProfessionalActivityPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/activity");
  }

  const items = await fetchPortalActivityHistory("professional", user.id);

  return <ActivityHistoryClient portal="professional" items={items} />;
}
