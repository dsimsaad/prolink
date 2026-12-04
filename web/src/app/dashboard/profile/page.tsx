import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchCustomerCompletenessProfile } from "@/utils/customer-profile-server";
import { getProfessionalState } from "@/utils/professional";
import { fetchActiveCategoriesAndAreas } from "@/lib/customer/queries";
import { fetchProfessionalProfileData } from "@/lib/pro/queries";
import { ProfileClient } from "@/components/customer/profile-client";
import { ProProfileClient } from "@/components/pro/pro-profile-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function CustomerProfilePage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/profile");
  }

  const proState = await getProfessionalState();

  if (proState.state === "approved") {
    const { profile, categories, areas } = await fetchProfessionalProfileData(
      user.id,
      user.email ?? ""
    );

    return (
      <div className="space-y-6">
        <PageHeader
          title="Profile"
          titleKey="customer.profile.title"
          description="Your unified Customer and Professional profile — manage your bio, trade skills, Lahore location and coverage, contact phone, and account security."
          descriptionKey="pro.profile.description"
        />

        <ProProfileClient
          initialProfile={profile}
          categories={categories}
          areas={areas}
        />
      </div>
    );
  }

  const [{ data: profile }, customerCompleteness, { areas }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, area_id")
        .eq("id", user.id)
        .maybeSingle(),
      fetchCustomerCompletenessProfile(supabase, user),
      fetchActiveCategoriesAndAreas(),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        titleKey="customer.profile.title"
        description="Manage your contact details, default service area in Lahore, and password."
        descriptionKey="customer.profile.description"
      />

      <ProfileClient
        customerId={user.id}
        email={user.email ?? ""}
        initialFullName={profile?.full_name ? String(profile.full_name) : ""}
        initialGender={
          customerCompleteness.gender === "male" ||
          customerCompleteness.gender === "female" ||
          customerCompleteness.gender === "prefer_not_to_say"
            ? customerCompleteness.gender
            : null
        }
        initialAddress={customerCompleteness.address ?? ""}
        initialAreaId={
          profile?.area_id !== null && profile?.area_id !== undefined
            ? Number(profile.area_id)
            : null
        }
        initialPhone={customerCompleteness.phoneNumber ?? ""}
        areas={areas}
        professionalState={proState.state}
      />
    </div>
  );
}
