import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchCustomerNotifications } from "@/lib/customer/queries";
import { NotificationsClient } from "@/components/customer/notifications-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function CustomerNotificationsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/notifications");
  }

  const notifications = await fetchCustomerNotifications(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        titleKey="customer.notifications.title"
      />

      <NotificationsClient initialItems={notifications} viewerId={user.id} />
    </div>
  );
}
