import { redirect } from "next/navigation";
import {
  getCachedCustomerCompleteness,
  getCachedProfileRow,
  getCachedUser,
} from "@/lib/auth/server-viewer";
import { fetchActiveCategoriesAndAreas } from "@/lib/customer/queries";
import {
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
} from "@/utils/customer-profile";
import { JobForm } from "@/components/customer/job-form";
import { CustomerProfileGateCard } from "@/components/customer/profile-gate-card";
import { PageHeader } from "@/components/shell/page-header";

export default async function NewJobPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/jobs/new");
  }

  const [profile, customerCompleteness, { categories, areas }] =
    await Promise.all([
      getCachedProfileRow(user.id),
      getCachedCustomerCompleteness(user),
      fetchActiveCategoriesAndAreas(),
    ]);

  const missingFields = getMissingCustomerProfileFields(customerCompleteness);
  const profileComplete = isCustomerProfileComplete(customerCompleteness);

  const defaultAreaId =
    profile?.area_id !== null && profile?.area_id !== undefined
      ? Number(profile.area_id)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Post a job"
        titleKey="customer.jobs.newTitle"
        breadcrumbs={[
          { label: "My jobs", labelKey: "customer.jobs.title", href: "/dashboard/jobs" },
          { label: "Post a job", labelKey: "customer.overview.postJob" },
        ]}
      />

      {!profileComplete ? (
        <CustomerProfileGateCard missingFields={missingFields} />
      ) : (
        <JobForm
          mode="create"
          categories={categories}
          areas={areas}
          defaultAreaId={defaultAreaId}
        />
      )}
    </div>
  );
}
