"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminJobDetail } from "@/lib/admin/queries";
import { forceCancelJob, getJobAllowedActions } from "@/lib/api/admin";
import type {
  AdminJobEventRow,
  AdminJobRow,
  AdminOfferRow,
  AllowedJobActionsDto,
} from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/empty-state";
import { FormField, Textarea } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { JobImagesGallery } from "@/components/ui/job-images-gallery";
import { KeyValueList } from "@/components/ui/key-value-list";
import type { MenuItem } from "@/components/ui/popover";
import { SkeletonPage } from "@/components/ui/skeleton";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";

export default function AdminJobDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { toast } = useToast();

  const [job, setJob] = useState<AdminJobRow | null>(null);
  const [offers, setOffers] = useState<AdminOfferRow[]>([]);
  const [events, setEvents] = useState<AdminJobEventRow[]>([]);
  const [allowedActions, setAllowedActions] =
    useState<AllowedJobActionsDto | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadJobDetail = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [detail, actions] = await Promise.all([
        fetchAdminJobDetail(supabase, jobId),
        getJobAllowedActions(jobId).catch(() => null),
      ]);
      setJob(detail.job);
      setOffers(detail.offers);
      setEvents(detail.events);
      setAllowedActions(actions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load job details."
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadJobDetail();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadJobDetail]);

  async function handleConfirmForceCancel() {
    const trimmed = cancelReason.trim();
    if (trimmed.length < 10) {
      setCancelError("Force-cancel reason must be at least 10 characters.");
      return;
    }

    setCancelling(true);
    setCancelError(null);
    try {
      const res = await forceCancelJob(jobId, trimmed);
      toast({
        title: "Job force-cancelled",
        description: `${res.previousStatus} → ${res.newStatus}`,
        tone: "success",
      });
      setCancelModalOpen(false);
      await loadJobDetail();
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Could not force-cancel job."
      );
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return <SkeletonPage />;
  }

  if (error || !job) {
    return (
      <ErrorState
        title="Job not found"
        message={error || "Job could not be loaded."}
        onRetry={() => void loadJobDetail()}
        secondaryAction={
          <ButtonLink href="/admin/jobs" variant="secondary" size="sm">
            Back to jobs
          </ButtonLink>
        }
      />
    );
  }

  const moreActions: MenuItem[] = allowedActions?.canForceCancel
    ? [
        {
          key: "force-cancel",
          label: "Force cancel job",
          icon: <ShieldAlert className="h-4 w-4" />,
          tone: "destructive",
          onClick: () => {
            setCancelReason("");
            setCancelError(null);
            setCancelModalOpen(true);
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={job.title}
        description={`Job ID ${job.id} · Created ${new Date(
          job.created_at
        ).toLocaleString()}`}
        breadcrumbs={[
          { label: "Jobs", href: "/admin/jobs" },
          { label: job.title },
        ]}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={job.status} />
            {job.urgency === "urgent" && <UrgentMarker />}
          </div>
        }
        primaryAction={
          job.status === "Disputed"
            ? {
                label: "Open dispute resolution",
                href: `/admin/disputes/${job.id}`,
              }
            : undefined
        }
        moreActions={moreActions}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            <CardHeader title="Job facts" />
            <KeyValueList
              items={[
                { label: "Category", value: job.category_name },
                { label: "Area", value: job.area_name },
                { label: "Customer", value: job.customer_name },
                {
                  label: "Assigned professional",
                  value: job.assigned_professional_name || "Unassigned",
                },
                {
                  label: "Budget range",
                  value: (
                    <span className="tabular-nums">
                      {job.budget_min || job.budget_max
                        ? `${job.budget_min ?? 0} – ${job.budget_max ?? 0}`
                        : "Open"}
                    </span>
                  ),
                },
              ]}
            />
          </Card>

          <Card className="space-y-3">
            <CardHeader title="Allowed transitions" />
            {allowedActions ? (
              <KeyValueList
                items={[
                  {
                    label: "Current state",
                    value: <StatusChip status={allowedActions.currentStatus} />,
                  },
                  {
                    label: "Valid next states",
                    value:
                      allowedActions.nextStates.length === 0 ? (
                        <span className="text-[var(--text-muted)]">
                          Terminal state (none)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {allowedActions.nextStates.map((st) => (
                            <StatusChip key={st} status={st} />
                          ))}
                        </div>
                      ),
                  },
                  {
                    label: "Can force cancel",
                    value: allowedActions.canForceCancel ? "Yes" : "No",
                  },
                  {
                    label: "Can resolve dispute",
                    value: allowedActions.canResolveDispute ? "Yes" : "No",
                  },
                ]}
              />
            ) : (
              <p className="text-[13px] text-[var(--text-muted)]">
                State machine transitions unavailable (ensure Engine API is
                running).
              </p>
            )}
          </Card>
        </aside>

        <div className="order-2 space-y-6 lg:order-1">
          <Card className="space-y-3">
            <CardHeader title="Specification" />
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
              {job.description}
            </p>
          </Card>

          <JobImagesGallery
            images={job.images ?? []}
            title="Customer photos"
          />

          <Card className="space-y-4">
            <CardHeader title={`Submitted offers (${offers.length})`} />
            {offers.length === 0 ? (
              <p className="py-4 text-sm text-[var(--text-muted)]">
                No offers submitted for this job.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {offers.map((offer) => (
                  <li key={offer.id} className="py-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[var(--text)]">
                          {offer.professional_name}
                        </span>
                        <StatusChip status={offer.status} />
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-[var(--text)]">
                        PKR {offer.price.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs tabular-nums text-[var(--text-muted)]">
                      Inspection fee: PKR {offer.inspection_fee} · ETA:{" "}
                      {offer.eta_minutes ?? "—"} mins
                    </p>
                    {offer.message && (
                      <p className="text-[13px] text-[var(--text)]">
                        {offer.message}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-4">
            <CardHeader title="Status history" />
            {events.length === 0 ? (
              <p className="py-4 text-sm text-[var(--text-muted)]">
                No status transitions recorded yet.
              </p>
            ) : (
              <Timeline
                items={events.map((ev) => ({
                  id: ev.id,
                  title: `${ev.from_status ?? "Created"} → ${ev.to_status}`,
                  meta: ev.actor_name ? `Actor: ${ev.actor_name}` : undefined,
                  note: ev.note,
                  timestamp: new Date(ev.at).toLocaleString(),
                }))}
              />
            )}
          </Card>
        </div>
      </div>

      <Dialog
        open={cancelModalOpen}
        title="Force cancel job"
        description="This immediately transitions the job to Cancelled and writes an atomic audit record in job_events and admin_actions."
        onClose={() => setCancelModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="destructive"
              loading={cancelling}
              onClick={() => void handleConfirmForceCancel()}
            >
              {cancelling ? "Cancelling..." : "Force cancel job"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField
            label="Cancellation reason"
            required
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain why an administrator is force-cancelling this job"
              />
            )}
          </FormField>

          {cancelError && <InlineAlert tone="danger">{cancelError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
