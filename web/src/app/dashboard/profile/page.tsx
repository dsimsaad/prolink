import { redirect } from "next/navigation";
import {
  getCachedCustomerCompleteness,
  getCachedProfessionalState,
  getCachedProfileRow,
  getCachedUser,
} from "@/lib/auth/server-viewer";
import { fetchActiveCategoriesAndAreas } from "@/lib/customer/queries";
import { fetchProfessionalProfileData } from "@/lib/pro/queries";
import { ProfileClient } from "@/components/customer/profile-client";
import { ProProfileClient } from "@/components/pro/pro-profile-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function CustomerProfilePage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/profile");
  }

  const proState = await getCachedProfessionalState();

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
        />

        <ProProfileClient
          initialProfile={profile}
          categories={categories}
          areas={areas}
        />
      </div>
    );
  }

  const [profile, customerCompleteness, { areas }] = await Promise.all([
    getCachedProfileRow(user.id),
    getCachedCustomerCompleteness(user),
    fetchActiveCategoriesAndAreas(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        titleKey="customer.profile.title"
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
