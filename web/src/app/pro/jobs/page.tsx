import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalAssignedJobs } from "@/lib/pro/queries";
import { ProJobsClient } from "@/components/pro/pro-jobs-client";
import { PageHeader } from "@/components/shell/page-header";

export default async function ProfessionalJobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/jobs");
  }

  const jobs = await fetchProfessionalAssignedJobs(user.id);

  const initialTab =
    tab === "completed" || tab === "closed" || tab === "active"
      ? tab
      : "active";

  return (
    <div className="space-y-6">
      <PageHeader
        title="My jobs"
        titleKey="pro.jobs.title"
        description="Start work when you arrive, mark work as done when finished, and view customer reviews."
        descriptionKey="pro.jobs.description"
      />

      <ProJobsClient initialJobs={jobs} initialTab={initialTab} />
    </div>
  );
}
