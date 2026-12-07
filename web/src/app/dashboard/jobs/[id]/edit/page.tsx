import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  fetchActiveCategoriesAndAreas,
  fetchCustomerJobDetail,
} from "@/lib/customer/queries";
import { JobForm } from "@/components/customer/job-form";
import { PageHeader } from "@/components/shell/page-header";

export default async function EditDraftJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/sign-in?next=/dashboard/jobs/${encodeURIComponent(id)}/edit`);
  }

  const [{ job, jobLocation }, { categories, areas }] = await Promise.all([
    fetchCustomerJobDetail(id, user.id),
    fetchActiveCategoriesAndAreas(),
  ]);

  if (!job) {
    notFound();
  }

  const canEdit =
    job.status === "Draft" ||
    job.status === "Open" ||
    job.status === "Offers received";

  if (!canEdit) {
    redirect(`/dashboard/jobs/${encodeURIComponent(job.id)}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={job.status === "Draft" ? "Edit draft job" : "Edit job"}
        breadcrumbs={[
          { label: "My jobs", href: "/dashboard/jobs" },
          { label: job.title, href: `/dashboard/jobs/${job.id}` },
          { label: "Edit" },
        ]}
      />

      <JobForm
        mode="edit"
        jobId={job.id}
        jobStatus={job.status}
        categories={categories}
        areas={areas}
        defaultAreaId={job.area_id}
        initialValues={{
          title: job.title,
          description: job.description,
          categoryId: job.category_id,
          areaId: job.area_id,
          budgetMin: job.budget_min,
          budgetMax: job.budget_max,
          urgency: job.urgency,
          location: jobLocation
            ? {
                lat: jobLocation.lat,
                lng: jobLocation.lng,
                addressNote: jobLocation.address_note ?? "",
              }
            : null,
          images: job.images ?? [],
        }}
      />
    </div>
  );
}
