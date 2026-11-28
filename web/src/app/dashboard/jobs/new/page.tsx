import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchActiveCategoriesAndAreas } from "@/lib/customer/queries";
import { JobForm } from "@/components/customer/job-form";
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

  const [{ data: profile }, { categories, areas }] = await Promise.all([
    supabase
      .from("profiles")
      .select("area_id")
      .eq("id", user.id)
      .maybeSingle(),
    fetchActiveCategoriesAndAreas(),
  ]);

  const defaultAreaId =
    profile?.area_id !== null && profile?.area_id !== undefined
      ? Number(profile.area_id)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Post a job"
        description="Save as a draft or publish right away to notify matching professionals in Lahore."
        breadcrumbs={[
          { label: "My jobs", href: "/dashboard/jobs" },
          { label: "Post a job" },
        ]}
      />

      <JobForm
        mode="create"
        categories={categories}
        areas={areas}
        defaultAreaId={defaultAreaId}
      />
    </div>
  );
}
