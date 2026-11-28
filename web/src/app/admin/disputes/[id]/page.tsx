"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminJobDetail } from "@/lib/admin/queries";
import { resolveDisputedJob } from "@/lib/api/admin";
import type {
  AdminChatMessageRow,
  AdminJobEventRow,
  AdminJobRow,
  AdminOfferRow,
} from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/empty-state";
import { FormField, Select, Textarea } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { SkeletonPage } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";

export default function AdminDisputeDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { toast } = useToast();

  const [job, setJob] = useState<AdminJobRow | null>(null);
  const [offers, setOffers] = useState<AdminOfferRow[]>([]);
  const [events, setEvents] = useState<AdminJobEventRow[]>([]);
  const [messages, setMessages] = useState<AdminChatMessageRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [outcome, setOutcome] = useState<"completed" | "cancelled">(
    "completed"
  );
  const [note, setNote] = useState("");
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const loadDispute = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const detail = await fetchAdminJobDetail(supabase, jobId);
      setJob(detail.job);
      setOffers(detail.offers);
      setEvents(detail.events);
      setMessages(detail.messages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dispute case."
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDispute();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDispute]);

  async function handleConfirmResolve() {
    const trimmed = note.trim();
    if (trimmed.length < 10) {
      setResolveError("Resolution note must be at least 10 characters.");
      return;
    }

    setResolving(true);
    setResolveError(null);
    try {
      const res = await resolveDisputedJob(jobId, outcome, trimmed);
      toast({
        title: "Dispute resolved",
        description: `${res.previousStatus} → ${res.newStatus}`,
        tone: "success",
      });
      setResolveModalOpen(false);
      await loadDispute();
    } catch (err) {
      setResolveError(
        err instanceof Error ? err.message : "Failed to resolve dispute."
      );
    } finally {
      setResolving(false);
    }
  }

  if (loading) {
    return <SkeletonPage />;
  }

  if (error || !job) {
    return (
      <ErrorState
        title="Disputed job not found"
        message={error || "The requested dispute case could not be loaded."}
        onRetry={() => void loadDispute()}
        secondaryAction={
          <ButtonLink href="/admin/disputes" variant="secondary" size="sm">
            Back to disputes
          </ButtonLink>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={job.title}
        breadcrumbs={[
          { label: "Disputes", href: "/admin/disputes" },
          { label: job.title },
        ]}
        status={<StatusChip status={job.status} />}
        primaryAction={
          job.status === "Disputed"
            ? {
                label: "Resolve dispute",
                icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
                onClick: () => {
                  setOutcome("completed");
                  setNote("");
                  setResolveError(null);
                  setResolveModalOpen(true);
                },
              }
            : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            <CardHeader title="Case summary" />
            <KeyValueList
              items={[
                { label: "Customer", value: job.customer_name },
                {
                  label: "Assigned professional",
                  value: job.assigned_professional_name || "Unassigned",
                },
                { label: "Category", value: job.category_name },
                { label: "Area", value: job.area_name },
              ]}
            />
            <CardDivider />
            <p className="text-sm leading-relaxed text-[var(--text)]">
              {job.description}
            </p>
          </Card>

          <Card className="space-y-3">
            <CardHeader title={`Offers (${offers.length})`} />
            {offers.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                No offers recorded.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)] text-sm">
                {offers.map((o) => (
                  <li key={o.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text)]">
                        {o.professional_name}
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--text)]">
                        PKR {o.price.toLocaleString()}
                      </span>
                    </div>
                    <StatusChip status={o.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>

        <div className="order-2 space-y-6 lg:order-1">
          <Card className="space-y-4">
            <CardHeader
              title="Conversation transcript"
              description="Administrators can read chat messages only while job status is Disputed."
            />

            {messages.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                {job.status === "Disputed"
                  ? "No chat messages were exchanged in this job's conversation."
                  : "Chat transcript is locked because this job is no longer in Disputed status."}
              </p>
            ) : (
              <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                {messages.map((msg) => {
                  const isCustomer = msg.sender_id === job.customer_id;
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-[var(--radius-control)] border p-3 text-sm ${
                        isCustomer
                          ? "border-[var(--border)] bg-[var(--surface-muted)]"
                          : "border-[var(--primary)]/30 bg-[var(--primary-soft)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text)]">
                          {msg.sender_name}{" "}
                          <span className="text-xs font-normal text-[var(--text-muted)]">
                            ({isCustomer ? "Customer" : "Professional"})
                          </span>
                        </span>
                        <span className="text-xs tabular-nums text-[var(--text-muted)]">
                          {new Date(msg.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-[var(--text)]">
                        {msg.body}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <CardHeader title={`Status timeline (${events.length})`} />
            {events.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                No events recorded.
              </p>
            ) : (
              <Timeline
                items={events.map((ev) => ({
                  id: ev.id,
                  title: `${ev.from_status ?? "Created"} → ${ev.to_status}`,
                  note: ev.note,
                  timestamp: new Date(ev.at).toLocaleDateString(),
                }))}
              />
            )}
          </Card>
        </div>
      </div>

      <Dialog
        open={resolveModalOpen}
        title="Resolve disputed job"
        description="Choose the final outcome and record a resolution note. This updates jobs.status, job_events, and admin_actions atomically."
        onClose={() => setResolveModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setResolveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              loading={resolving}
              onClick={() => void handleConfirmResolve()}
            >
              {resolving ? "Resolving..." : "Confirm resolution"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Resolution outcome">
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={outcome}
                onChange={(e) =>
                  setOutcome(e.target.value as "completed" | "cancelled")
                }
              >
                <option value="completed">Mark job completed</option>
                <option value="cancelled">Mark job cancelled</option>
              </Select>
            )}
          </FormField>

          <FormField
            label="Resolution note"
            required
            helperText="Minimum 10 characters."
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Summarize the findings and why this outcome was chosen"
              />
            )}
          </FormField>

          {resolveError && <InlineAlert tone="danger">{resolveError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
