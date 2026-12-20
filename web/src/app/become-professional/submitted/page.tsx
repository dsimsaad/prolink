import "@/styles/become-professional.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  getCachedContactPhone,
  getCachedProfessionalState,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/prolink/brand";
import { LanguageToggle } from "@/components/ui/language-toggle";

function formatCnicInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

function formatPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

export const metadata: Metadata = {
  title: "Application Submitted Successfully | ProLink",
  description:
    "Your ProLink professional application has been submitted and is awaiting review.",
};

export default async function ApplicationSubmittedPage() {
  const proInfo = await getCachedProfessionalState();

  if (proInfo.state === "logged_out" || !proInfo.user) {
    redirect("/become-professional/sign-in");
  }

  // Admins cannot be professionals — redirect directly to the Admin Portal
  if (proInfo.profile?.role === "admin") {
    redirect("/admin");
  }

  if (proInfo.state === "none") {
    redirect("/become-professional");
  }

  if (
    proInfo.state === "approved" ||
    proInfo.state === "pending" ||
    proInfo.state === "rejected"
  ) {
    redirect("/pro");
  }

  const supabase = await getServerSupabase();

  const [skillsRes, areasRes, contactPhone, { categoryMap: catMap, areaMap }] =
    await Promise.all([
      supabase
        .from("professional_skills")
        .select("category_id, skill_tags")
        .eq("professional_id", proInfo.user.id),
      supabase
        .from("professional_areas")
        .select("area_id")
        .eq("professional_id", proInfo.user.id),
      getCachedContactPhone(proInfo.user.id),
      getCachedReferenceMaps(),
    ]);

  const selectedCategoryNames: string[] = [];
  const skillTagsSet = new Set<string>();
  for (const s of skillsRes.data ?? []) {
    const name = catMap.get(Number(s.category_id));
    if (name) selectedCategoryNames.push(name);
    if (Array.isArray(s.skill_tags)) {
      s.skill_tags.forEach((t: string) => {
        if (typeof t === "string" && t.trim()) skillTagsSet.add(t.trim());
      });
    }
  }

  const selectedAreaNames: string[] = [];
  for (const a of areasRes.data ?? []) {
    const name = areaMap.get(Number(a.area_id));
    if (name) selectedAreaNames.push(name);
  }

  const meta = proInfo.user.applicationMeta;
  const pp = proInfo.professionalProfile;

  const fullName = proInfo.profile?.full_name || "Applicant";
  const genderLabel =
    proInfo.profile?.gender === "male"
      ? "Male"
      : proInfo.profile?.gender === "female"
        ? "Female"
        : proInfo.profile?.gender === "prefer_not_to_say"
          ? "Prefer not to say"
          : "";
  const fatherName = pp?.father_name || meta?.father_name || "";
  const cnicRaw = pp?.cnic || meta?.cnic || "";
  const cnic = cnicRaw ? formatCnicInput(cnicRaw) : "";
  const phoneRaw = meta?.phone_formatted || contactPhone || "";
  const phone = phoneRaw ? formatPhoneInput(phoneRaw) : "";
  const residentialAddress =
    pp?.residential_address || meta?.residential_address || "";
  const skillTags =
    skillTagsSet.size > 0
      ? Array.from(skillTagsSet)
      : meta?.skill_tags || [];
  const notificationPreference =
    pp?.notification_preference ||
    meta?.notification_preference ||
    "matching_only";
  const appliedAt = pp?.applied_at || new Date().toISOString();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Brand href="/dashboard" />
          <div className="flex items-center gap-3">
            <LanguageToggle size="compact" />
            <Link
              href="/dashboard"
              className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--brand)]"
            >
              ← Back to Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
          <div aria-hidden="true" className="h-2 w-full bg-[var(--brand)]" />

          <div className="space-y-6 p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div
                aria-hidden="true"
                className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]"
              >
                <CheckCircle2 className="h-7 w-7" />
              </div>

              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--brand)]">
                Pending Review
              </span>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                Application Submitted Successfully
              </h1>

              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--body)] sm:text-base">
                Thank you for applying to become a ProLink professional. Your
                application has been submitted and is awaiting review.
              </p>

              <div className="mt-5 inline-flex items-center gap-2.5 rounded-xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--brand)]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  You will be notified of the outcome within 1–2 business days.
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-5">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink)]">
                  Submitted Application Summary
                </h2>
                <span className="rounded-full border border-[var(--secondary-border)] bg-[var(--secondary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--secondary-ink)]">
                  Pending Review
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
                <div>
                  <span className="block text-xs text-[var(--text-muted)]">
                    Full Name
                  </span>
                  <strong className="font-semibold text-[var(--ink)]">
                    {fullName}
                  </strong>
                </div>
                {fatherName && (
                  <div>
                    <span className="block text-xs text-[var(--text-muted)]">
                      Father&apos;s Name
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {fatherName}
                    </strong>
                  </div>
                )}
                {genderLabel && (
                  <div>
                    <span className="block text-xs text-[var(--text-muted)]">
                      Gender
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {genderLabel}
                    </strong>
                  </div>
                )}
                {cnic && (
                  <div>
                    <span className="block text-xs text-[var(--text-muted)]">
                      CNIC Number
                    </span>
                    <strong className="font-mono font-semibold text-[var(--ink)]">
                      {cnic}
                    </strong>
                  </div>
                )}
                {phone && (
                  <div>
                    <span className="block text-xs text-[var(--text-muted)]">
                      Phone Number
                    </span>
                    <strong className="font-mono font-semibold text-[var(--ink)]">
                      {phone}
                    </strong>
                  </div>
                )}
                {residentialAddress && (
                  <div className="sm:col-span-2">
                    <span className="block text-xs text-[var(--text-muted)]">
                      Residential Address
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {residentialAddress}
                    </strong>
                  </div>
                )}
                {selectedCategoryNames.length > 0 && (
                  <div>
                    <span className="block text-xs text-[var(--text-muted)]">
                      Service Categories
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {selectedCategoryNames.join(", ")}
                    </strong>
                  </div>
                )}
                {pp?.years_experience !== null &&
                  pp?.years_experience !== undefined && (
                    <div>
                      <span className="block text-xs text-[var(--text-muted)]">
                        Experience
                      </span>
                      <strong className="font-semibold text-[var(--ink)]">
                        {pp.years_experience} years
                      </strong>
                    </div>
                  )}
                {skillTags.length > 0 && (
                  <div className="sm:col-span-2">
                    <span className="block text-xs text-[var(--text-muted)]">
                      Skills &amp; Services Offered
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {skillTags.join(", ")}
                    </strong>
                  </div>
                )}
                {selectedAreaNames.length > 0 && (
                  <div className="sm:col-span-2">
                    <span className="block text-xs text-[var(--text-muted)]">
                      Service Areas
                    </span>
                    <strong className="font-semibold text-[var(--ink)]">
                      {selectedAreaNames.join(", ")}
                    </strong>
                  </div>
                )}
                <div>
                  <span className="block text-xs text-[var(--text-muted)]">
                    Notification Preference
                  </span>
                  <strong className="font-semibold text-[var(--ink)]">
                    {notificationPreference === "all_jobs"
                      ? "All Available Jobs"
                      : "Matching Jobs Only"}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-[var(--text-muted)]">
                    Submitted On
                  </span>
                  <strong className="font-semibold text-[var(--ink)]">
                    {new Date(appliedAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/pro" className="button">
                Open Work Portal{" "}
                <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
