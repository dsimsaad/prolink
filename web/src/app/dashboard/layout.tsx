import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  getCachedCustomerCompleteness,
  getCachedProfessionalState,
  getCachedProfileRow,
  getCachedUnreadNotificationsCount,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: "Customer Dashboard | ProLink",
};

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard");
  }

  const [profile, proState, customerCompleteness, unreadCount] = await Promise.all([
    getCachedProfileRow(user.id),
    getCachedProfessionalState(),
    getCachedCustomerCompleteness(user),
    getCachedUnreadNotificationsCount(user.id, "customer"),
  ]);

  if (profile?.is_suspended) {
    const supabase = await getServerSupabase();
    await supabase.auth.signOut();
    const message = profile.suspended_reason
      ? `Your account has been suspended: ${profile.suspended_reason}`
      : "Your account has been suspended. Please contact support for assistance.";
    redirect(`/sign-in?error=${encodeURIComponent(message)}`);
  }

  // Admins are not customers or professionals — redirect them directly to the Admin Portal.
  if (profile?.role === "admin") {
    redirect("/admin");
  }

  const customerName =
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "") ||
    user.email ||
    "Customer";

  return (
    <AppShell
      portal="customer"
      userId={user.id}
      userName={customerName}
      userEmail={user.email ?? ""}
      role="user"
      professionalState={proState.state}
      reviewNote={proState.reviewNote}
      initialGender={proState.profile?.gender ?? null}
      initialCustomerProfile={customerCompleteness}
      initialUnreadNotifications={unreadCount}
    >
      {children}
    </AppShell>
  );
}
