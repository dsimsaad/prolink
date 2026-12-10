import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalNotifications } from "@/lib/pro/queries";
import { NotificationsClient } from "@/components/customer/notifications-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalNotificationsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/notifications");
  }

  const notifications = await fetchProfessionalNotifications(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        titleKey="pro.notifications.title"
      />

      <NotificationsClient
        initialItems={notifications}
        mode="professional"
        viewerId={user.id}
      />
    </div>
  );
}
