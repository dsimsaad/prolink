import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchActiveCategoriesAndAreas } from "@/lib/customer/queries";
import { fetchCustomerCompletenessProfile } from "@/utils/customer-profile-server";
import {
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
} from "@/utils/customer-profile";
import { JobForm } from "@/components/customer/job-form";
import { CustomerProfileGateCard } from "@/components/customer/profile-gate-card";
import { PageHeader } from "@/components/shell/page-header";

export default async function NewJobPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/jobs/new");
  }

  const [{ data: profile }, customerCompleteness, { categories, areas }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("area_id")
        .eq("id", user.id)
        .maybeSingle(),
      fetchCustomerCompletenessProfile(supabase, user),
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
        description="Save as a draft or publish right away to notify matching professionals in Lahore."
        descriptionKey="customer.jobs.newDesc"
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
