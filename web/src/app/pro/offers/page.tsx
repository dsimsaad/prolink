import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalOffers } from "@/lib/pro/queries";
import type { OfferStatus } from "@/lib/pro/types";
import { OffersClient } from "@/components/pro/offers-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalOffersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/offers");
  }

  const offers = await fetchProfessionalOffers(user.id);

  const validTab: OfferStatus =
    tab === "accepted" ||
    tab === "rejected" ||
    tab === "withdrawn" ||
    tab === "pending"
      ? tab
      : tab === "declined"
        ? "rejected"
        : "pending";

  return (
    <div className="space-y-6">
      <PageHeader
        title="My offers"
        titleKey="pro.offers.title"
        description="Edit or withdraw pending offers before a customer makes a decision."
        descriptionKey="pro.offers.description"
      />

      <OffersClient initialOffers={offers} initialTab={validTab} />
    </div>
  );
}
