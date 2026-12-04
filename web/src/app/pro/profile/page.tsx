import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalProfileData } from "@/lib/pro/queries";
import { ProProfileClient } from "@/components/pro/pro-profile-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalProfilePage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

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
