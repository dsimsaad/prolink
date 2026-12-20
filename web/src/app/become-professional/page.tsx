import "@/styles/become-professional.css";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  getCachedContactPhone,
  getCachedProfessionalState,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import { Brand } from "@/components/prolink/brand";
import { LanguageToggle } from "@/components/ui/language-toggle";
import {
  ProfessionalApplicationWizard,
  type MultiStepInitialData,
  type CategoryOption,
  type AreaOption,
} from "@/components/prolink/professional-application-wizard";

import { siteConfig } from "@/config/site";

export const metadata = {
  title: `Become a Professional — Application | ${siteConfig.name}`,
  description: `Complete your multi-step registration and application to offer skilled trade services on ${siteConfig.name} in ${siteConfig.city}.`,
  openGraph: {
    title: `Become a Professional — Application | ${siteConfig.name}`,
    description: `Complete your multi-step registration and application to offer skilled trade services on ${siteConfig.name} in ${siteConfig.city}.`,
    siteName: siteConfig.name,
    locale: "en_PK",
  },
};

const FALLBACK_AREAS: AreaOption[] = [
  { id: 1, name: "F-6, Islamabad" },
  { id: 2, name: "F-7, Islamabad" },
  { id: 3, name: "F-8, Islamabad" },
  { id: 4, name: "Blue Area, Islamabad" },
  { id: 5, name: "DHA Phase 1, Islamabad" },
  { id: 6, name: "Bahria Town, Rawalpindi" },
  { id: 7, name: "Gulberg, Lahore" },
  { id: 8, name: "DHA Phase 5, Lahore" },
  { id: 9, name: "Clifton, Karachi" },
  { id: 10, name: "DHA Phase 6, Karachi" },
];

export default async function BecomeProfessionalPage({
  searchParams,
}: {
  searchParams?: Promise<{ reapply?: string }>;
}) {
  const [proInfo, resolvedSearchParams] = await Promise.all([
    getCachedProfessionalState(),
    searchParams ?? Promise.resolve({} as { reapply?: string }),
  ]);

  // 1. If user is not authenticated, redirect to the dedicated Professional Sign-In Page
  if (proInfo.state === "logged_out" || !proInfo.user) {
    redirect("/become-professional/sign-in");
  }

  // Admins cannot apply to be professionals — redirect directly to the Admin Portal
  if (proInfo.profile?.role === "admin") {
    redirect("/admin");
  }

  // 2. Approved and pending professionals go straight to the professional portal;
  //    rejected applicants also view their status/reason in /pro unless explicitly reapplying.
  if (
    proInfo.state === "approved" ||
    proInfo.state === "pending" ||
    (proInfo.state === "rejected" && resolvedSearchParams?.reapply !== "1")
  ) {
    redirect("/pro");
  }

  const supabase = await getServerSupabase();

  // 3. Fetch categories/areas from shared cache + contact phone + existing application details in parallel
  const [{ categories: cachedCats, areas: cachedAreas }, contactPhone, skillsRes, areasRes] =
    await Promise.all([
      getCachedReferenceMaps(),
      getCachedContactPhone(proInfo.user.id),
      proInfo.professionalProfile
        ? supabase
            .from("professional_skills")
            .select("category_id, skill_tags")
            .eq("professional_id", proInfo.user.id)
        : Promise.resolve({ data: null }),
      proInfo.professionalProfile
        ? supabase
            .from("professional_areas")
            .select("area_id")
            .eq("professional_id", proInfo.user.id)
        : Promise.resolve({ data: null }),
    ]);

  const categories: CategoryOption[] = cachedCats.map((c) => ({
    id: c.id,
    name: c.name,
  }));

  const areas: AreaOption[] =
    cachedAreas.length > 0
      ? cachedAreas.map((a) => ({
          id: a.id,
          name: a.name,
          lat: a.lat ?? null,
          lng: a.lng ?? null,
        }))
      : FALLBACK_AREAS;

  // 4. Collect existing skills (including skill_tags) and areas if an application exists
  let existingCategoryIds: number[] = [];
  let existingSkillTags: string[] = [];
  let existingAreaIds: number[] = [];

  if (proInfo.professionalProfile) {
    if (skillsRes.data) {
      existingCategoryIds = skillsRes.data.map((s) => Number(s.category_id));
      const tagsSet = new Set<string>();
      for (const row of skillsRes.data) {
        if (Array.isArray(row.skill_tags)) {
          row.skill_tags.forEach((t: string) => {
            if (typeof t === "string" && t.trim()) tagsSet.add(t.trim());
          });
        }
      }
      existingSkillTags = Array.from(tagsSet);
    }

    if (areasRes.data) {
      existingAreaIds = areasRes.data.map((a) => Number(a.area_id));
    }
  }

  const meta = proInfo.user.applicationMeta;
  const pp = proInfo.professionalProfile;

  const initialData: MultiStepInitialData = {
    userId: proInfo.user.id,
    userEmail: proInfo.user.email,
    state: proInfo.state,
    fullName: proInfo.profile?.full_name || "",
    fatherName: pp?.father_name || meta?.father_name || "",
    gender: proInfo.profile?.gender ?? "",
    cnic: pp?.cnic || meta?.cnic || "",
    phone:
      meta?.phone_formatted ||
      contactPhone ||
      "",
    residentialAddress:
      pp?.residential_address || meta?.residential_address || "",
    selectedCategoryIds: existingCategoryIds,
    skillTags:
      existingSkillTags.length > 0
        ? existingSkillTags
        : meta?.skill_tags || [],
    yearsExperience:
      pp?.years_experience !== null && pp?.years_experience !== undefined
        ? pp.years_experience
        : 3,
    bio: pp?.bio || "",
    selectedAreaIds: existingAreaIds,
    availability: pp?.availability || "available",
    notificationPreference:
      pp?.notification_preference ||
      meta?.notification_preference ||
      "matching_only",
    reviewNote: proInfo.reviewNote,
    appliedAt: pp?.applied_at || null,
  };

  return (
    <div className="pro-page-wrapper">
      <header className="pro-page-header">
        <div
          className="container"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Brand href="/dashboard" />
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <LanguageToggle size="compact" />
            <Link href="/dashboard" className="pro-back-link" style={{ marginBottom: 0 }}>
              ← Back to Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="pro-page-container" style={{ maxWidth: "780px" }}>
        <ProfessionalApplicationWizard
          initialData={initialData}
          categories={categories}
          areas={areas}
        />
      </main>
    </div>
  );
}
