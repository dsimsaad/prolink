import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalNotifications } from "@/lib/pro/queries";
import { NotificationsClient } from "@/components/customer/notifications-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalNotificationsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/notifications");
  }

  const notifications = await fetchProfessionalNotifications(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        titleKey="pro.notifications.title"
        description="Alerts for matching customer jobs, accepted or declined offers, status updates, and reviews."
        descriptionKey="pro.notifications.description"
      />

      <NotificationsClient
        initialItems={notifications}
        mode="professional"
        viewerId={user.id}
      />
    </div>
  );
}
