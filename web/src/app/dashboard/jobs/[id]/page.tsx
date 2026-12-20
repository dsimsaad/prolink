import { notFound, redirect } from "next/navigation";
import { getCachedUser, getServerSupabase } from "@/lib/auth/server-viewer";
import { fetchCustomerJobDetail } from "@/lib/customer/queries";
import {
  fetchCustomerVouchers,
  isVoucherActive,
} from "@/lib/customer/vouchers";
import { JobDetailClient } from "@/components/customer/job-detail-client";

export default async function CustomerJobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, user] = await Promise.all([params, getCachedUser()]);

  if (!user) {
    redirect(`/sign-in?next=/dashboard/jobs/${encodeURIComponent(id)}`);
  }

  const supabase = await getServerSupabase();
  const [detail, vouchersState] = await Promise.all([
    fetchCustomerJobDetail(id, user.id),
    fetchCustomerVouchers(supabase, user.id),
  ]);

  const {
    job,
    offers,
    events,
    assignedProfessional,
    review,
    jobLocation,
    areas,
    conversationId,
  } = detail;

  if (!job) {
    notFound();
  }

  return (
    <JobDetailClient
      job={job}
      offers={offers}
      events={events}
      assignedProfessional={assignedProfessional}
      review={review}
      jobLocation={jobLocation}
      areas={areas}
      conversationId={conversationId}
      availableVouchers={vouchersState.vouchers.filter(isVoucherActive)}
    />
  );
}
