import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getProfessionalState } from "@/utils/professional";
import { AppShell } from "@/components/shell/app-shell";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import {
  calculateLevelFromXp,
  estimateXpFromHistory,
} from "@/lib/levels/xp";
import { siteConfig } from "@/config/site";

export const metadata = {
  title: `Professional Workspace | ${siteConfig.name}`,
  description: `Browse customer service opportunities in ${siteConfig.city}, send quotes, and manage your assigned jobs on ${siteConfig.name}.`,
};

export default async function ProfessionalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/sign-in?next=/pro");
  }

  const [
    { data: profileRow },
    proInfo,
    unreadRes,
    proXpRes,
    completedJobsRes,
    reviewsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, is_suspended, suspended_reason")
      .eq("id", user.id)
      .maybeSingle(),
    getProfessionalState(),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
    supabase
      .from("professional_profiles")
      .select("xp, level")
      .eq("profile_id", user.id)
      .maybeSingle(),
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("assigned_professional_id", user.id)
      .eq("status", "Completed"),
    supabase
      .from("reviews")
      .select("rating")
      .eq("professional_id", user.id),
  ]);

  if (profileRow?.role === "admin" || proInfo.profile?.role === "admin") {
    redirect("/admin");
  }

  if (profileRow?.is_suspended || proInfo.state === "suspended") {
    await supabase.auth.signOut();
    const message = profileRow?.suspended_reason
      ? `Your account has been suspended: ${profileRow.suspended_reason}`
      : proInfo.reviewNote
        ? `Your professional account is suspended: ${proInfo.reviewNote}`
        : "Your account has been suspended.";
    redirect(`/sign-in?error=${encodeURIComponent(message)}`);
  }

  if (proInfo.state !== "approved") {
    redirect("/become-professional");
  }

  const unreadCount = unreadRes.count;

  const rawAvail = proInfo.professionalProfile?.availability;
  const initialAvailability: ProfessionalAvailability =
    rawAvail === "busy" || rawAvail === "offline" ? rawAvail : "available";

  const fullName =
    proInfo.profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "") ||
    user.email ||
    "Professional";

  const initialXp =
    !proXpRes.error && proXpRes.data
      ? Math.max(0, Number(proXpRes.data.xp ?? 0))
      : estimateXpFromHistory({
          completedJobsCount: completedJobsRes.count ?? 0,
          reviewRatings: (reviewsRes.data ?? []).map((r) => Number(r.rating ?? 0)),
        });
  const initialLevel =
    !proXpRes.error && proXpRes.data
      ? Math.max(1, Number(proXpRes.data.level ?? calculateLevelFromXp(initialXp)))
      : calculateLevelFromXp(initialXp);

  return (
    <AppShell
      portal="professional"
      userId={user.id}
      userName={fullName}
      userEmail={user.email ?? ""}
      role="user"
      professionalState={proInfo.state}
      reviewNote={proInfo.reviewNote}
      initialGender={proInfo.profile?.gender ?? null}
      initialAvailability={initialAvailability}
      initialXp={initialXp}
      initialLevel={initialLevel}
      initialUnreadNotifications={unreadCount ?? 0}
    >
      {children}
    </AppShell>
  );
}
