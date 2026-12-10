import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalProfileData } from "@/lib/pro/queries";
import { ProProfileClient } from "@/components/pro/pro-profile-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalProfilePage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/profile");
  }

  const { profile, categories, areas } = await fetchProfessionalProfileData(
    user.id,
    user.email ?? ""
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        titleKey="pro.profile.title"
      />

      <ProProfileClient
        initialProfile={profile}
        categories={categories}
        areas={areas}
      />
    </div>
  );
}
