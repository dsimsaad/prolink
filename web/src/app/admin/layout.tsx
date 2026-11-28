import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/utils/supabase/server";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = {
  title: "Admin Portal | ProLink",
};

// Server guard for all /admin routes.
// Redirects unauthenticated visitors to /sign-in and non-admins to "/".
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/sign-in?next=/admin");
  }

  const [{ data: profile }, unreadRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, is_suspended")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
  ]);

  if (!profile || profile.is_suspended) {
    redirect("/");
  }

  if (profile.role !== "admin") {
    redirect("/dashboard");
  }

  return (
    <AppShell
      portal="admin"
      userId={user.id}
      userName={profile.full_name || user.email || "Administrator"}
      userEmail={user.email ?? ""}
      role="admin"
      initialUnreadNotifications={unreadRes.count ?? 0}
    >
      {children}
    </AppShell>
  );
}
