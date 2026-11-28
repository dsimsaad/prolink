import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Phone } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalAssignedJobs } from "@/lib/pro/queries";
import { formatKarachiDate } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConversationRow } from "@/components/ui/conversation-row";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineAlert } from "@/components/ui/inline-alert";

export default async function ProfessionalMessagesPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/messages");
  }

  const assignedJobs = await fetchProfessionalAssignedJobs(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Coordinate arrival and job details with customers who accepted your offer."
      />

      <InlineAlert tone="info" title="In-app chat is not available yet">
        Once a customer accepts your offer on a job, their phone number is
        unlocked on the job detail page so you can call them directly.
      </InlineAlert>

      <Card>
        <CardHeader
          title={`Accepted jobs (${assignedJobs.length})`}
          description="Open an assigned job to view the customer's phone number and timeline"
        />

        {assignedJobs.length === 0 ? (
          <EmptyState
            icon={<Phone className="h-6 w-6" />}
            title="No accepted jobs yet"
            description="When a customer accepts one of your offers, their job and contact details will appear here."
            action={
              <ButtonLink href="/pro/opportunities">
                Browse opportunities
              </ButtonLink>
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {assignedJobs.map((job) => (
              <ConversationRow
                key={job.id}
                href={`/pro/jobs/${job.id}`}
                title={job.title}
                status={job.status}
                counterpartLabel="Customer"
                counterpartName={job.customer_name}
                meta={`${job.area_name} · Updated ${formatKarachiDate(job.updated_at)}`}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
