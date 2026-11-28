"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Phone,
  Play,
} from "lucide-react";
import {
  disputeProfessionalJob,
  markProfessionalJobDone,
  startProfessionalJob,
} from "@/lib/api/professional";
import {
  formatBudgetRange,
  formatEtaMinutes,
  formatKarachiDate,
  formatKarachiDateTime,
  formatPakistaniPhoneDisplay,
  formatPkr,
} from "@/lib/customer/format";
import type {
  AreaOption,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  ProfessionalAssignedJobRow,
} from "@/lib/pro/types";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Textarea } from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import type { MenuItem } from "@/components/ui/popover";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";

interface ProJobDetailClientProps {
  job: ProfessionalAssignedJobRow;
  customerPhone: string | null;
  events: JobEventItem[];
  review: JobReviewItem | null;
  jobLocation?: JobLocationInfo | null;
  areas?: AreaOption[];
}

export function ProJobDetailClient({
  job,
  customerPhone,
  events,
  review,
  jobLocation = null,
  areas = [],
}: ProJobDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [showMap, setShowMap] = useState(false);

  const [wakingUp, setWakingUp] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");

  const canStartWork = job.status === "Assigned";
  const canMarkDone =
    job.status === "In progress" && !job.professional_marked_done_at;
  const isWaitingCustomerConfirm =
    job.status === "In progress" && Boolean(job.professional_marked_done_at);
  const canReportProblem =
    job.status === "Assigned" || job.status === "In progress";

  async function handleStartWork() {
    setErrorMessage(null);
    setBusyAction("start");
    try {
      await startProfessionalJob(job.id, { onWakingUp: setWakingUp });
      toast({
        title: "Work started",
        description: "The customer has been notified.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not start work on this job."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMarkDone() {
    setErrorMessage(null);
    setBusyAction("mark-done");
    try {
      await markProfessionalJobDone(job.id, { onWakingUp: setWakingUp });
      toast({
        title: "Work marked as done",
        description: "Waiting for the customer to confirm completion.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not mark this job as done."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmDispute() {
    const cleanReason = disputeReason.trim();
    if (cleanReason.length < 10) {
      setErrorMessage("Please describe the problem in at least 10 characters.");
      return;
    }

    setErrorMessage(null);
    setBusyAction("dispute");
    try {
      await disputeProfessionalJob(job.id, cleanReason, {
        onWakingUp: setWakingUp,
      });
      setDisputeDialogOpen(false);
      setDisputeReason("");
      toast({
        title: "Problem reported",
        description: "This job has been marked as Disputed for review.",
        tone: "info",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not report a problem."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const primaryAction = canStartWork
    ? {
        label: busyAction === "start" ? "Starting..." : "Start work",
        onClick: () => void handleStartWork(),
        loading: busyAction === "start",
        disabled: busyAction !== null && busyAction !== "start",
        icon: <Play className="h-4 w-4" aria-hidden="true" />,
      }
    : canMarkDone
      ? {
          label:
            busyAction === "mark-done"
              ? "Marking done..."
              : "Mark work as done",
          onClick: () => void handleMarkDone(),
          loading: busyAction === "mark-done",
          disabled: busyAction !== null && busyAction !== "mark-done",
          icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
        }
      : undefined;

  const moreActions: MenuItem[] = canReportProblem
    ? [
        {
          key: "dispute",
          label: "Report a problem",
          icon: <AlertTriangle className="h-4 w-4" />,
          disabled: busyAction !== null,
          onClick: () => setDisputeDialogOpen(true),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={job.title}
        breadcrumbs={[
          { label: "My jobs", href: "/pro/jobs" },
          { label: job.title },
        ]}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={job.status} />
            {job.urgency === "urgent" && <UrgentMarker />}
          </div>
        }
        primaryAction={primaryAction}
        moreActions={moreActions}
      />

      <WakingServerAlert visible={wakingUp} />

      {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

      {isWaitingCustomerConfirm && (
        <InlineAlert tone="info" title="Waiting for the customer to confirm">
          You marked the work as done on{" "}
          {formatKarachiDateTime(job.professional_marked_done_at)}. The customer
          has been notified to confirm completion.
        </InlineAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {/* Side column (first on mobile) */}
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            <CardHeader title="Job facts" />
            <KeyValueList
              items={[
                { label: "Category", value: job.category_name },
                { label: "Service area", value: job.area_name },
                {
                  label:
                    job.agreed_price !== null
                      ? "Agreed quote"
                      : "Customer budget",
                  value: (
                    <span className="tabular-nums font-semibold">
                      {job.agreed_price !== null
                        ? formatPkr(job.agreed_price)
                        : formatBudgetRange(job.budget_min, job.budget_max)}
                    </span>
                  ),
                },
                ...(job.agreed_inspection_fee !== null
                  ? [
                      {
                        label: "Inspection fee",
                        value: (
                          <span className="tabular-nums">
                            {job.agreed_inspection_fee > 0
                              ? formatPkr(job.agreed_inspection_fee)
                              : "None"}
                          </span>
                        ),
                      },
                    ]
                  : []),
                ...(job.agreed_eta_minutes
                  ? [
                      {
                        label: "Agreed ETA",
                        value: formatEtaMinutes(job.agreed_eta_minutes),
                      },
                    ]
                  : []),
                {
                  label: "Created",
                  value: (
                    <span className="tabular-nums">
                      {formatKarachiDate(job.created_at)}
                    </span>
                  ),
                },
                ...(job.work_started_at
                  ? [
                      {
                        label: "Work started",
                        value: (
                          <span className="tabular-nums">
                            {formatKarachiDateTime(job.work_started_at)}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>

          <Card className="space-y-4">
            <CardHeader
              title="Customer contact"
              description="Unlocked upon offer acceptance"
            />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--text)]">
                {job.customer_name}
              </p>
              <p className="text-[13px] text-[var(--text-muted)]">
                Coordinate arrival time and exact location directly with the
                customer. Prices are settled directly.
              </p>
            </div>

            <CardDivider />

            <div className="space-y-2">
              {customerPhone ? (
                <a
                  href={`tel:${customerPhone}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--primary)] bg-[var(--primary-soft)] px-4 py-2 text-sm font-medium text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span className="tabular-nums">
                    {formatPakistaniPhoneDisplay(customerPhone)}
                  </span>
                </a>
              ) : (
                <p className="text-[13px] text-[var(--text-muted)]">
                  Phone number not listed.
                </p>
              )}
              <p className="text-xs text-[var(--text-muted)]">
                In-app chat is not available yet. Call the customer directly.
              </p>
            </div>
          </Card>

          {jobLocation && (
            <Card className="space-y-3">
              <CardHeader
                title="Job location"
                description={`Shared after offer acceptance (${job.area_name})`}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowMap((prev) => !prev)}
                    icon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    {showMap ? "Hide map" : "Show map"}
                  </Button>
                }
              />

              {jobLocation.address_note && (
                <p className="text-[13px] text-[var(--text)]">
                  <span className="font-medium text-[var(--text-muted)]">
                    Address note:{" "}
                  </span>
                  {jobLocation.address_note}
                </p>
              )}

              {showMap && (
                <DynamicMapPicker
                  mode="view"
                  areas={areas}
                  value={{ lat: jobLocation.lat, lng: jobLocation.lng }}
                />
              )}

              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${jobLocation.lat}&mlon=${jobLocation.lng}#map=17/${jobLocation.lat}/${jobLocation.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-1.5 font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
                >
                  Open in OpenStreetMap
                </a>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${jobLocation.lat},${jobLocation.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-1.5 font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
                >
                  Open in Google Maps
                </a>
              </div>
            </Card>
          )}
        </aside>

        {/* Main column */}
        <div className="order-2 space-y-6 lg:order-1">
          <Card className="space-y-3">
            <CardHeader title="Job description" />
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
              {job.description}
            </p>
          </Card>

          <Card className="space-y-4">
            <CardHeader
              title="Customer review"
              description={`Feedback submitted by ${job.customer_name} after job completion`}
            />

            {job.status !== "Completed" ? (
              <p className="py-4 text-sm text-[var(--text-muted)]">
                The customer can leave a review once the job is confirmed as
                Completed.
              </p>
            ) : review ? (
              <div className="space-y-2">
                <RatingDisplay singleRating={review.rating} />
                {review.comment ? (
                  <p className="text-sm text-[var(--text)]">{review.comment}</p>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No written comment provided.
                  </p>
                )}
                <p className="text-xs tabular-nums text-[var(--text-muted)]">
                  Submitted {formatKarachiDateTime(review.created_at)}
                </p>
              </div>
            ) : (
              <p className="py-4 text-sm text-[var(--text-muted)]">
                No review submitted yet for this completed job.
              </p>
            )}
          </Card>

          <Card className="space-y-4">
            <CardHeader
              title="Status timeline"
              description="Recorded events from job creation to completion"
            />

            {events.length === 0 ? (
              <p className="py-4 text-sm text-[var(--text-muted)]">
                No status events recorded yet.
              </p>
            ) : (
              <Timeline
                items={events.map((ev) => ({
                  id: ev.id,
                  title: ev.from_status
                    ? `${ev.from_status} → ${ev.to_status}`
                    : ev.to_status,
                  note: ev.note,
                  timestamp: formatKarachiDateTime(ev.at),
                }))}
              />
            )}
          </Card>
        </div>
      </div>

      <Dialog
        open={disputeDialogOpen}
        title="Report a problem with this job"
        description="Describe the issue clearly (at least 10 characters). The job will be marked as Disputed for administrator review."
        onClose={() => setDisputeDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busyAction !== null}
              onClick={() => setDisputeDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "dispute"}
              disabled={
                (busyAction !== null && busyAction !== "dispute") ||
                disputeReason.trim().length < 10
              }
              onClick={() => void handleConfirmDispute()}
            >
              {busyAction === "dispute" ? "Submitting..." : "Submit report"}
            </Button>
          </>
        }
      >
        <FormField
          label="Reason for dispute"
          required
          helperText="Minimum 10 characters."
          rightSlot={
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              {disputeReason.trim().length} / 1000
            </span>
          }
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={4}
              maxLength={1000}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Explain what happened"
            />
          )}
        </FormField>
      </Dialog>
    </div>
  );
}
