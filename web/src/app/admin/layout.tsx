import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  getCachedProfileRow,
  getCachedUnreadNotificationsCount,
  getServerSupabase,
  getVerifiedUser,
} from "@/lib/auth/server-viewer";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: "Admin Portal | ProLink",
};

// Server guard for all /admin routes.
// Redirects unauthenticated visitors to /sign-in and non-admins to "/".
// Keeps authoritative Auth server verification via getVerifiedUser().
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getVerifiedUser();

  if (!user) {
    redirect("/sign-in?next=/admin");
  }

  const supabase = await getServerSupabase();
  const [profile, unreadCount, disputesCountRes] = await Promise.all([
    getCachedProfileRow(user.id),
    getCachedUnreadNotificationsCount(user.id),
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("status", "Disputed"),
  ]);

  if (!profile || profile.is_suspended) {
    redirect("/");
  }

  if (profile.role !== "admin") {
    redirect("/dashboard");
  }

  const openDisputesCount =
    !disputesCountRes.error && typeof disputesCountRes.count === "number"
      ? disputesCountRes.count
      : 0;

  return (
    <AppShell
      portal="admin"
      userId={user.id}
      userName={profile.full_name || user.email || "Administrator"}
      userEmail={user.email ?? ""}
      role="admin"
      initialUnreadNotifications={unreadCount}
      initialOpenDisputes={openDisputesCount}
    >
      {children}
    </AppShell>
  );
}
