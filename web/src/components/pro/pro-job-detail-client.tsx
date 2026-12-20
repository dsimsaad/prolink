"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Play,
  XCircle,
} from "lucide-react";
import {
  cancelProfessionalJob,
  disputeProfessionalJob,
  markProfessionalJobDone,
  startProfessionalJob,
} from "@/lib/api/professional";
import { canChatOnJob } from "@/lib/chat/open-job-chat";
import {
  formatBudgetRange,
  formatEtaMinutes,
  formatKarachiDate,
  formatKarachiDateTime,
  formatPkr,
} from "@/lib/customer/format";
import type {
  AreaOption,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  ProfessionalAssignedJobRow,
} from "@/lib/pro/types";
import type { LatLngPoint } from "@/lib/geo/helpers";
import { resolveDestinationPoint } from "@/lib/geo/routing";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { DynamicJobRouteTracker } from "@/components/map/DynamicJobRouteTracker";
import { PageHeader, type HeaderAction } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Textarea } from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { JobChatButton } from "@/components/ui/job-chat-button";
import { JobImagesGallery } from "@/components/ui/job-images-gallery";
import { KeyValueList } from "@/components/ui/key-value-list";
import { PhoneActionButton } from "@/components/ui/phone-action-button";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";
import { useJobCelebration } from "@/components/ui/job-completed-popup";
import { useProViewer } from "@/components/shell/shell-context";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface ProJobDetailClientProps {
  job: ProfessionalAssignedJobRow;
  customerPhone: string | null;
  events: JobEventItem[];
  review: JobReviewItem | null;
  jobLocation?: JobLocationInfo | null;
  professionalLocation?: LatLngPoint | null;
  areas?: AreaOption[];
  conversationId?: string | null;
}

export function ProJobDetailClient({
  job,
  customerPhone,
  events,
  review,
  jobLocation = null,
  professionalLocation = null,
  areas = [],
  conversationId = null,
}: ProJobDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const celebrateJobCompleted = useJobCelebration();
  const { gender, openGenderModal } = useProViewer();
  const { t, pick } = useLanguage();
  const missingGender = !gender;
  const [showMap, setShowMap] = useState(false);

  const [wakingUp, setWakingUp] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);

  const canStartWork = job.status === "Assigned";
  const canMarkDone =
    job.status === "In progress" && !job.professional_marked_done_at;
  const isWaitingCustomerConfirm =
    job.status === "In progress" && Boolean(job.professional_marked_done_at);
  const canReportProblem =
    job.status === "Assigned" || job.status === "In progress";
  const canCancelJob =
    job.status === "Assigned" || job.status === "In progress";
  const destinationInfo = resolveDestinationPoint(
    jobLocation,
    job.approx_lat,
    job.approx_lng,
    job.area_id,
    areas
  );
  const showRouteTracker =
    (job.status === "Assigned" || job.status === "In progress") &&
    destinationInfo !== null;

  async function handleConfirmCancelJob() {
    const cleanReason = cancelReason.trim();
    if (cleanReason.length < 5) {
      setCancelError(
        "Please enter a reason for cancelling (at least 5 characters)."
      );
      return;
    }
    setCancelError(null);
    setErrorMessage(null);
    setBusyAction("cancel");
    try {
      await cancelProfessionalJob(job.id, cleanReason);
      setCancelDialogOpen(false);
      setCancelReason("");
      toast({
        title: "Job cancelled",
        description: "The customer has been notified.",
        tone: "info",
      });
      router.refresh();
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Could not cancel this job."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartWork() {
    setErrorMessage(null);
    if (missingGender) {
      setErrorMessage(t("gender.actionBlockedStart"));
      openGenderModal();
      return;
    }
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
      celebrateJobCompleted({
        kind: "work_done",
        jobId: job.id,
        jobTitle: job.title,
        role: "professional",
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

  const inlineActions: HeaderAction[] = [];
  if (canReportProblem) {
    inlineActions.push({
      label: "Report a problem",
      icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
      disabled: busyAction !== null,
      onClick: () => setDisputeDialogOpen(true),
      variant: "secondary",
    });
  }
  if (canCancelJob) {
    inlineActions.push({
      label: "Cancel job",
      icon: <XCircle className="h-4 w-4" aria-hidden="true" />,
      disabled: busyAction !== null,
      onClick: () => {
        setCancelError(null);
        setCancelDialogOpen(true);
      },
      variant: "danger-soft",
    });
  }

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
        inlineActions={inlineActions}
        actions={
          canChatOnJob(job.status, true) ? (
            <JobChatButton
              jobId={job.id}
              conversationId={conversationId}
              portal="professional"
              variant={primaryAction ? "soft" : "primary"}
              label={pick("Chat with customer", "صارف سے چیٹ کریں")}
            />
          ) : undefined
        }
      />

      <WakingServerAlert visible={wakingUp} />

      {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

      {canStartWork && missingGender && (
        <InlineAlert
          tone="warning"
          title={t("gender.actionBlockedTitle")}
          action={
            <Button size="sm" onClick={openGenderModal}>
              {t("gender.gateCta")}
            </Button>
          }
        >
          {t("gender.actionBlockedStart")}
        </InlineAlert>
      )}

      {isWaitingCustomerConfirm && (
        <InlineAlert tone="info" title="Waiting for the customer to confirm">
          You marked the work as done on{" "}
          {formatKarachiDateTime(job.professional_marked_done_at)}. The customer
          has been notified to confirm completion.
        </InlineAlert>
      )}

      {showRouteTracker && destinationInfo && (
        <DynamicJobRouteTracker
          role="professional"
          jobId={job.id}
          jobStatus={job.status}
          destination={destinationInfo.point}
          destinationIsExact={destinationInfo.isExact}
          destinationAreaName={job.area_name}
          addressNote={jobLocation?.address_note ?? null}
          initialProLocation={professionalLocation}
          areas={areas}
        />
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

            <div className="space-y-2.5">
              {customerPhone ? (
                <PhoneActionButton
                  phone={customerPhone}
                  label={pick("Call customer", "صارف کو کال کریں")}
                />
              ) : (
                <p className="text-[13px] text-[var(--text-muted)]">
                  Phone number not listed.
                </p>
              )}
            </div>
          </Card>

          {jobLocation && (
            <Card className="space-y-3">
              <CardHeader
                title="Job location"
                description={`Shared after offer acceptance (${job.area_name})`}
                action={
                  <Button
                    variant="soft"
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
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold text-[var(--text)] shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_7%,_transparent)] transition-all duration-150 hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-tint)] hover:text-[var(--primary)]"
                >
                  <span>Open in OpenStreetMap</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${jobLocation.lat},${jobLocation.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold text-[var(--text)] shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_7%,_transparent)] transition-all duration-150 hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-tint)] hover:text-[var(--primary)]"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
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

          <JobImagesGallery
            images={job.images ?? []}
            title={pick("Customer photos", "صارف کی تصاویر")}
          />

          <Card className="space-y-4">
            <CardHeader title="Customer review" />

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
            <CardHeader title="Status timeline" />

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

      <Dialog
        open={cancelDialogOpen}
        title="Cancel this job"
        onClose={() => setCancelDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCancelDialogOpen(false)}
            >
              Keep job
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "cancel"}
              disabled={busyAction !== null && busyAction !== "cancel"}
              onClick={() => void handleConfirmCancelJob()}
            >
              {busyAction === "cancel" ? "Cancelling..." : "Cancel job"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {cancelError && <InlineAlert tone="danger">{cancelError}</InlineAlert>}
          <FormField
            label="Reason for cancellation"
            required
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                required
                rows={3}
                maxLength={500}
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  if (cancelError) setCancelError(null);
                }}
                placeholder="e.g. Scheduling conflict or unable to attend"
              />
            )}
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}
