import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { siteConfig } from "@/config/site";
import { getCachedUser, getServerSupabase } from "@/lib/auth/server-viewer";
import { fetchCustomerVouchers } from "@/lib/customer/vouchers";
import { VouchersClient } from "@/components/customer/vouchers-client";

export const metadata: Metadata = {
  title: `Vouchers | ${siteConfig.name}`,
};

export default async function CustomerVouchersPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/vouchers");
  }

  const supabase = await getServerSupabase();
  const { vouchers, dbReady } = await fetchCustomerVouchers(supabase, user.id);

  const renderedAtIso = new Date().toISOString();

  return (
    <VouchersClient
      initialVouchers={vouchers}
      dbReady={dbReady}
      renderedAtIso={renderedAtIso}
    />
  );
}
