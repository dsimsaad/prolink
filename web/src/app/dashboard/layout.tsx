import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/utils/supabase/server";
import { getProfessionalState } from "@/utils/professional";
import { fetchCustomerCompletenessProfile } from "@/utils/customer-profile-server";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: "Customer Dashboard | ProLink",
};

export default async function DashboardLayout({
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
    redirect("/sign-in?next=/dashboard");
  }

  const [{ data: profile }, proState, customerCompleteness, unreadRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, is_suspended, suspended_reason")
      .eq("id", user.id)
      .maybeSingle(),
    getProfessionalState(),
    fetchCustomerCompletenessProfile(supabase, user),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
  ]);

  if (profile?.is_suspended) {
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
      initialUnreadNotifications={unreadRes.count ?? 0}
    >
      {children}
    </AppShell>
  );
}
