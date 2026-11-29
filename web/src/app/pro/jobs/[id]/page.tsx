import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalJobDetail } from "@/lib/pro/queries";
import { ProJobDetailClient } from "@/components/pro/pro-job-detail-client";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default async function ProfessionalJobDetailPage({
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
    redirect(`/sign-in?next=/pro/jobs/${encodeURIComponent(id)}`);
  }

  const {
    job,
    customerPhone,
    events,
    review,
    jobLocation,
    areas,
    conversationId,
  } = await fetchProfessionalJobDetail(id, user.id);

  if (!job) {
    return (
      <Card>
        <EmptyState
          title="Job not found"
          description="This job is not assigned to your professional account or does not exist."
          action={
            <ButtonLink href="/pro/jobs" variant="secondary">
              Back to my jobs
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  return (
    <ProJobDetailClient
      job={job}
      customerPhone={customerPhone}
      events={events}
      review={review}
      jobLocation={jobLocation}
      areas={areas}
      conversationId={conversationId}
    />
  );
}
