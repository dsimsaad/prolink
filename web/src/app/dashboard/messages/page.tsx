import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Phone } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { formatKarachiDate } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConversationRow } from "@/components/ui/conversation-row";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineAlert } from "@/components/ui/inline-alert";

export default async function CustomerMessagesPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/dashboard/messages");
  }

  const { data: rawJobs } = await supabase
    .from("jobs")
    .select("id, title, status, assigned_professional_id, updated_at")
    .eq("customer_id", user.id)
    .not("assigned_professional_id", "is", null)
    .order("updated_at", { ascending: false });

  const assignedJobs = rawJobs ?? [];
  const proIds = Array.from(
    new Set(
      assignedJobs
        .map((j) =>
          j.assigned_professional_id ? String(j.assigned_professional_id) : null
        )
        .filter((id): id is string => Boolean(id))
    )
  );

  const { data: proProfiles } =
    proIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", proIds)
      : { data: [] };

  const proNameMap = new Map<string, string>();
  for (const p of proProfiles ?? []) {
    proNameMap.set(String(p.id), String(p.full_name || "Professional"));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Coordinate arrival and job details with your assigned professionals."
      />

      <InlineAlert tone="info" title="In-app chat is not available yet">
        A conversation record is created once you accept an offer. In the
        meantime, open any accepted job below to view your assigned
        professional&apos;s phone number. Contact details remain private until an
        offer is accepted.
      </InlineAlert>

      <Card>
        <CardHeader
          title={`Accepted jobs (${assignedJobs.length})`}
          description="Open a job to view the assigned professional's phone number and timeline"
        />

        {assignedJobs.length === 0 ? (
          <EmptyState
            icon={<Phone className="h-6 w-6" />}
            title="No accepted jobs yet"
            description="Once you accept an offer on one of your open jobs, the assigned professional will appear here."
            action={
              <ButtonLink href="/dashboard/jobs" variant="secondary">
                View my jobs
              </ButtonLink>
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {assignedJobs.map((j) => {
              const proName = j.assigned_professional_id
                ? proNameMap.get(String(j.assigned_professional_id)) ??
                  "Assigned Professional"
                : "Assigned Professional";

              return (
                <ConversationRow
                  key={String(j.id)}
                  href={`/dashboard/jobs/${j.id}`}
                  title={String(j.title)}
                  status={String(j.status)}
                  counterpartLabel="Professional"
                  counterpartName={proName}
                  meta={`Updated ${formatKarachiDate(String(j.updated_at))}`}
                />
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
