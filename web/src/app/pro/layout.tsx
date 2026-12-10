import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import {
  getCachedProfessionalState,
  getCachedProfileRow,
  getCachedUnreadNotificationsCount,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { AppShell } from "@/components/shell/app-shell";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import { fetchProfessionalLevelOverview } from "@/lib/levels/queries";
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
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro");
  }

  const [profileRow, proInfo, unreadCount, levelOverview] = await Promise.all([
    getCachedProfileRow(user.id),
    getCachedProfessionalState(),
    getCachedUnreadNotificationsCount(user.id),
    fetchProfessionalLevelOverview(user.id),
  ]);

  if (profileRow?.role === "admin" || proInfo.profile?.role === "admin") {
    redirect("/admin");
  }

  if (profileRow?.is_suspended || proInfo.state === "suspended") {
    const supabase = await getServerSupabase();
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

  const initialXp = levelOverview.xp;
  const initialLevel = levelOverview.level;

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
      initialUnreadNotifications={unreadCount}
    >
      {children}
    </AppShell>
  );
}
