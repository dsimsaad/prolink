import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchCustomerNotifications } from "@/lib/customer/queries";
import { NotificationsClient } from "@/components/customer/notifications-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function CustomerNotificationsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/notifications");
  }

  const notifications = await fetchCustomerNotifications(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        titleKey="customer.notifications.title"
        description="Updates on new offers and job status changes."
        descriptionKey="customer.notifications.description"
      />

      <NotificationsClient initialItems={notifications} />
    </div>
  );
}
