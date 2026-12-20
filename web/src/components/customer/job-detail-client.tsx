"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  MapPin,
  Send,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  acceptJobOffer,
  cancelCustomerJob,
  completeCustomerJob,
  createJobReview,
  deleteCustomerJob,
  disputeCustomerJob,
  getCustomerJobOfferTravelHints,
  publishCustomerJob,
  sendCustomerCounterOffer,
} from "@/lib/api/customer";
import { canChatOnJob } from "@/lib/chat/open-job-chat";
import {
  formatBudgetRange,
  formatEtaMinutes,
  formatKarachiDate,
  formatKarachiDateTime,
  formatPkr,
} from "@/lib/customer/format";
import { sortOffers } from "@/lib/customer/offer-sort";
import type {
  AreaOption,
  AssignedProfessionalCardData,
  CustomerJobRow,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  OfferSortBy,
  OfferWithProfessional,
} from "@/lib/customer/types";
import {
  redeemCustomerVoucherRpc,
  type CustomerVoucher,
} from "@/lib/customer/vouchers";
import { createClient } from "@/utils/supabase/client";
import { resolveDestinationPoint } from "@/lib/geo/routing";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { DynamicJobRouteTracker } from "@/components/map/DynamicJobRouteTracker";
import { useCustomerProfileGate } from "@/components/customer/use-customer-profile-gate";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  FormField,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { JobChatButton } from "@/components/ui/job-chat-button";
import { JobImagesGallery } from "@/components/ui/job-images-gallery";
import { KeyValueList } from "@/components/ui/key-value-list";
import type { HeaderAction } from "@/components/shell/page-header";
import { PhoneActionButton } from "@/components/ui/phone-action-button";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";
import { useJobCelebration } from "@/components/ui/job-completed-popup";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface JobDetailClientProps {
  job: CustomerJobRow;
  offers: OfferWithProfessional[];
  events: JobEventItem[];
  assignedProfessional: AssignedProfessionalCardData | null;
  review: JobReviewItem | null;
  jobLocation?: JobLocationInfo | null;
  areas?: AreaOption[];
  conversationId?: string | null;
  availableVouchers?: CustomerVoucher[];
}

const STAR_OPTIONS = [
  { value: 1, label: "1 star — Poor" },
  { value: 2, label: "2 stars — Fair" },
  { value: 3, label: "3 stars — Good" },
  { value: 4, label: "4 stars — Very good" },
  { value: 5, label: "5 stars — Excellent" },
];

export function JobDetailClient({
  job,
  offers,
  events,
  assignedProfessional,
  review,
  jobLocation = null,
  areas = [],
  conversationId = null,
  availableVouchers = [],
}: JobDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const celebrateJobCompleted = useJobCelebration();
  const { requireCompleteProfile } = useCustomerProfileGate();

  const proProfileHref = (proId: string) =>
    `/dashboard/professionals/${encodeURIComponent(proId)}?fromJob=${encodeURIComponent(job.id)}`;

  const [sortBy, setSortBy] = useState<OfferSortBy>("price");
  const [showMap, setShowMap] = useState(false);
  const [offerTravelHints, setOfferTravelHints] = useState<Record<string, number>>({});
  const [wakingUp, setWakingUp] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (offers.length === 0) return;
    let active = true;
    void getCustomerJobOfferTravelHints(job.id).then((hints) => {
      if (active) {
        setOfferTravelHints(hints);
      }
    });
    return () => {
      active = false;
    };
  }, [job.id, offers.length]);

  const [offerToAccept, setOfferToAccept] =
    useState<OfferWithProfessional | null>(null);
  const [activeVouchers, setActiveVouchers] =
    useState<CustomerVoucher[]>(availableVouchers);
  const [selectedVoucherId, setSelectedVoucherId] = useState("");
  const selectedVoucher = useMemo(
    () => activeVouchers.find((v) => v.id === selectedVoucherId) ?? null,
    [activeVouchers, selectedVoucherId]
  );
  const [counterTargetOffer, setCounterTargetOffer] =
    useState<OfferWithProfessional | null>(null);
  const [counterPriceInput, setCounterPriceInput] = useState("");
  const [counterFeeInput, setCounterFeeInput] = useState("");
  const [counterNoteInput, setCounterNoteInput] = useState("");
  const [counterError, setCounterError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [completeDialogOpen, setCompleteDialogOpen] = useState(false);
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");

  const [rating, setRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState("");

  const sortedOffers = useMemo(
    () => sortOffers(offers, sortBy),
    [offers, sortBy]
  );

  const pendingOffers = useMemo(
    () => offers.filter((o) => o.status === "pending"),
    [offers]
  );

  const lowestPendingPriceId = useMemo(() => {
    if (pendingOffers.length < 2) return null;
    return pendingOffers.reduce((best, cur) =>
      cur.price < best.price ? cur : best
    ).id;
  }, [pendingOffers]);

  const fastestPendingEtaId = useMemo(() => {
    if (pendingOffers.length < 2) return null;
    return pendingOffers.reduce((best, cur) =>
      cur.eta_minutes < best.eta_minutes ? cur : best
    ).id;
  }, [pendingOffers]);

  const canCustomerCancel = ["Draft", "Open", "Offers received", "Assigned"].includes(
    job.status
  );
  const canAcceptOffers =
    job.status === "Open" || job.status === "Offers received";
  const canMarkCompleted = job.status === "In progress";
  const canOpenDispute =
    job.status === "Assigned" || job.status === "In progress";

  async function handlePublishDraft() {
    if (!requireCompleteProfile()) return;
    setErrorMessage(null);
    setBusyAction("publish");
    try {
      const res = await publishCustomerJob(job.id, { onWakingUp: setWakingUp });
      toast({
        title: "Job published",
        description:
          res.matchedProfessionals > 0
            ? `${res.matchedProfessionals} matching professionals were notified.`
            : "Local professionals can now view and send offers.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not publish this draft.";
      setErrorMessage(msg);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmAcceptOffer() {
    if (!offerToAccept) return;
    if (!requireCompleteProfile()) {
      setOfferToAccept(null);
      return;
    }
    setErrorMessage(null);
    setBusyAction(`accept-${offerToAccept.id}`);
    try {
      await acceptJobOffer(job.id, offerToAccept.id, { onWakingUp: setWakingUp });
      const acceptedName = offerToAccept.professional_name;
      let voucherNote = "";
      if (selectedVoucher) {
        try {
          await redeemCustomerVoucherRpc(
            createClient(),
            selectedVoucher.id,
            job.id
          );
          setActiveVouchers((prev) =>
            prev.filter((v) => v.id !== selectedVoucher.id)
          );
          voucherNote = ` Voucher ${selectedVoucher.code} (-${formatPkr(selectedVoucher.amount_pkr)}) applied.`;
        } catch {
          voucherNote = " Note: Voucher could not be applied.";
        }
      }
      setSelectedVoucherId("");
      setOfferToAccept(null);
      toast({
        title: "Offer accepted",
        description: `${acceptedName} is now assigned and their phone number is visible.${voucherNote}`,
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not accept this offer."
      );
    } finally {
      setBusyAction(null);
    }
  }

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
      await cancelCustomerJob(job.id, cleanReason, { onWakingUp: setWakingUp });
      setCancelDialogOpen(false);
      setCancelReason("");
      toast({ title: "Job cancelled", tone: "success" });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not cancel this job."
      );
    } finally {
      setBusyAction(null);
    }
  }

  function openCounterDialog(offer: OfferWithProfessional) {
    setCounterTargetOffer(offer);
    setCounterPriceInput(String(offer.counter_price ?? offer.price));
    setCounterFeeInput(
      String(offer.counter_inspection_fee ?? offer.inspection_fee)
    );
    setCounterNoteInput(offer.counter_message ?? "");
    setCounterError(null);
  }

  async function handleConfirmCounterOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!counterTargetOffer) return;

    const price = Number(counterPriceInput);
    const fee = counterFeeInput.trim() === "" ? 0 : Number(counterFeeInput);
    const note = counterNoteInput.trim();

    if (!Number.isFinite(price) || price <= 0 || price > 10_000_000) {
      setCounterError("Counter price must be between PKR 1 and 10,000,000.");
      return;
    }
    if (!Number.isFinite(fee) || fee < 0 || fee > 100_000) {
      setCounterError("Inspection fee must be between PKR 0 and 100,000.");
      return;
    }
    if (note.length > 500) {
      setCounterError("Note cannot exceed 500 characters.");
      return;
    }

    setCounterError(null);
    setBusyAction(`counter-${counterTargetOffer.id}`);
    try {
      await sendCustomerCounterOffer({
        offerId: counterTargetOffer.id,
        counterPrice: price,
        counterInspectionFee: fee,
        counterMessage: note || null,
      });
      setCounterTargetOffer(null);
      toast({
        title: "Counter offer sent",
        description: "The professional can now accept or decline your counter offer.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      setCounterError(
        err instanceof Error ? err.message : "Could not send counter offer."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmCompleteJob() {
    setErrorMessage(null);
    setBusyAction("complete");
    try {
      await completeCustomerJob(job.id, { onWakingUp: setWakingUp });
      setCompleteDialogOpen(false);
      celebrateJobCompleted({
        jobId: job.id,
        jobTitle: job.title,
        professionalName: assignedProfessional?.full_name ?? undefined,
        role: "customer",
        onPrimaryAction: () => {
          const textarea = document.querySelector("textarea");
          if (textarea instanceof HTMLElement) {
            textarea.scrollIntoView({ behavior: "smooth", block: "center" });
            textarea.focus();
          }
        },
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not complete this job."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmDisputeJob() {
    const cleanReason = disputeReason.trim();
    if (cleanReason.length < 10) {
      setErrorMessage("Please describe the problem in at least 10 characters.");
      return;
    }
    setErrorMessage(null);
    setBusyAction("dispute");
    try {
      await disputeCustomerJob(job.id, cleanReason, { onWakingUp: setWakingUp });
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
        err instanceof Error ? err.message : "Could not submit your dispute."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setBusyAction("review");
    try {
      await createJobReview(job.id, rating, reviewComment, {
        onWakingUp: setWakingUp,
      });
      celebrateJobCompleted({
        kind: "review_submitted",
        jobId: job.id,
        jobTitle: job.title,
        rating,
        role: "customer",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not submit your review."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const { t, pick } = useLanguage();
  const primaryAction =
    job.status === "Draft"
      ? {
          label:
            busyAction === "publish"
              ? pick("Publishing...", "شائع ہو رہا ہے...")
              : t("customer.jobs.form.publishJob"),
          onClick: () => void handlePublishDraft(),
          loading: busyAction === "publish",
          disabled: busyAction !== null,
          icon: <Send className="h-4 w-4" aria-hidden="true" />,
        }
      : canMarkCompleted
        ? {
            label: t("customer.jobs.detail.confirmComplete"),
            onClick: () => setCompleteDialogOpen(true),
            disabled: busyAction !== null,
            icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
          }
        : undefined;

  const secondaryAction =
    job.status === "Draft"
      ? {
          label: pick("Edit draft", "ڈرافٹ میں ترمیم کریں"),
          href: `/dashboard/jobs/${job.id}/edit`,
          icon: <Edit3 className="h-4 w-4" aria-hidden="true" />,
        }
      : undefined;

  const canEditJob =
    job.status === "Draft" ||
    job.status === "Open" ||
    job.status === "Offers received";
  const canDeleteJob =
    job.status === "Draft" ||
    job.status === "Open" ||
    job.status === "Offers received" ||
    job.status === "Cancelled" ||
    job.status === "Expired";

  async function handleConfirmDeleteJob() {
    setErrorMessage(null);
    setBusyAction("delete");
    try {
      await deleteCustomerJob(job.id, { onWakingUp: setWakingUp });
      setDeleteDialogOpen(false);
      toast({ title: "Job deleted", tone: "success" });
      router.push("/dashboard/jobs");
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not delete this job."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const inlineActions: HeaderAction[] = [];
  if (canEditJob) {
    inlineActions.push({
      label: t("customer.jobs.editTitle"),
      icon: <Edit3 className="h-4 w-4" aria-hidden="true" />,
      href: `/dashboard/jobs/${job.id}/edit`,
      disabled: busyAction !== null,
      variant: "secondary",
    });
  }
  if (canOpenDispute) {
    inlineActions.push({
      label: t("customer.jobs.detail.reportDispute"),
      icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
      disabled: busyAction !== null,
      onClick: () => setDisputeDialogOpen(true),
      variant: "secondary",
    });
  }
  if (canCustomerCancel) {
    inlineActions.push({
      label: t("customer.jobs.detail.cancelJob"),
      icon: <XCircle className="h-4 w-4" aria-hidden="true" />,
      variant: "danger-soft",
      disabled: busyAction !== null,
      onClick: () => {
        setCancelError(null);
        setCancelDialogOpen(true);
      },
    });
  }
  if (canDeleteJob) {
    inlineActions.push({
      label: t("customer.jobs.detail.deleteJob"),
      icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
      variant: "danger-soft",
      disabled: busyAction !== null,
      onClick: () => setDeleteDialogOpen(true),
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={job.title}
        breadcrumbs={[
          { label: t("customer.jobs.title"), href: "/dashboard/jobs" },
          { label: job.title },
        ]}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={job.status} />
            {job.target_professional_id && <StatusChip status="direct" />}
            {job.urgency === "urgent" && <UrgentMarker />}
          </div>
        }
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
        inlineActions={inlineActions}
        actions={
          canChatOnJob(job.status, Boolean(assignedProfessional)) ? (
            <JobChatButton
              jobId={job.id}
              conversationId={conversationId}
              portal="customer"
              variant={primaryAction ? "soft" : "primary"}
              label={pick("Chat with professional", "پروفیشنل سے چیٹ کریں")}
            />
          ) : undefined
        }
      />

      <WakingServerAlert visible={wakingUp} />

      {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

      {job.status === "In progress" && job.professional_marked_done_at && (
        <InlineAlert
          tone="success"
          title={pick(
            "Professional marked work as done",
            "پروفیشنل نے کام مکمل قرار دیا ہے"
          )}
          action={
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() => setCompleteDialogOpen(true)}
            >
              {t("customer.jobs.detail.confirmComplete")}
            </Button>
          }
        >
          Marked done on {formatKarachiDateTime(job.professional_marked_done_at)}.
          Confirm completion if you are satisfied with the work.
        </InlineAlert>
      )}

      {(() => {
        if (
          !assignedProfessional ||
          (job.status !== "Assigned" && job.status !== "In progress")
        ) {
          return null;
        }
        const destinationInfo = resolveDestinationPoint(
          jobLocation,
          job.approx_lat,
          job.approx_lng,
          job.area_id,
          areas
        );
        if (!destinationInfo) return null;
        return (
          <DynamicJobRouteTracker
            role="customer"
            jobId={job.id}
            jobStatus={job.status}
            destination={destinationInfo.point}
            destinationIsExact={destinationInfo.isExact}
            destinationAreaName={job.area_name}
            addressNote={jobLocation?.address_note ?? null}
            professionalName={assignedProfessional.full_name}
            areas={areas}
          />
        );
      })()}

      {/* Two-column layout: sticky side column on desktop, side column first on phones */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {/* Side column (first on mobile) */}
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            <CardHeader title="Job facts" />
            <KeyValueList
              items={[
                { label: "Category", value: job.category_name },
                { label: "Service area", value: job.area_name },
                ...(job.target_professional_id
                  ? [
                      {
                        label: "Requested professional",
                        value: (
                          <Link
                            href={proProfileHref(job.target_professional_id)}
                            className="font-medium text-[var(--primary)] hover:underline"
                          >
                            {job.target_professional_name ?? "View profile"}
                          </Link>
                        ),
                      },
                    ]
                  : []),
                ...(job.preferred_date
                  ? [
                      {
                        label: "Preferred date",
                        value: (
                          <span className="tabular-nums">
                            {formatKarachiDate(job.preferred_date)}
                          </span>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Estimated budget",
                  value: (
                    <span className="tabular-nums">
                      {formatBudgetRange(job.budget_min, job.budget_max)}
                    </span>
                  ),
                },
                {
                  label: "Created",
                  value: (
                    <span className="tabular-nums">
                      {formatKarachiDate(job.created_at)}
                    </span>
                  ),
                },
                ...(job.expires_at &&
                (job.status === "Open" || job.status === "Offers received")
                  ? [
                      {
                        label: "Expires",
                        value: (
                          <span className="tabular-nums">
                            {formatKarachiDate(job.expires_at)}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>

          {assignedProfessional && (
            <Card className="space-y-4">
              <CardHeader
                title="Assigned professional"
                description="Contact details unlocked after offer acceptance"
              />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={proProfileHref(assignedProfessional.profile_id)}
                    className="text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--primary)] hover:underline"
                  >
                    {assignedProfessional.full_name}
                  </Link>
                  <RatingDisplay
                    ratingCount={assignedProfessional.rating_count}
                    avgRating={
                      assignedProfessional.avg_rating ??
                      assignedProfessional.avg_rating_bayes
                    }
                  />
                </div>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {assignedProfessional.years_experience}{" "}
                  {assignedProfessional.years_experience === 1 ? "yr" : "yrs"}{" "}
                  experience
                </p>
                {assignedProfessional.bio && (
                  <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
                    {assignedProfessional.bio}
                  </p>
                )}
              </div>

              <CardDivider />

              <div className="space-y-2.5">
                {assignedProfessional.phone ? (
                  <PhoneActionButton
                    phone={assignedProfessional.phone}
                    label={pick("Call professional", "پروفیشنل کو کال کریں")}
                  />
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Phone number not listed.
                  </p>
                )}
              </div>
            </Card>
          )}

          {jobLocation && (
            <Card className="space-y-3">
              <CardHeader
                title="Saved location"
                description="Only visible to you and your assigned professional"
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
            title={pick("Problem photos", "مسئلے کی تصاویر")}
          />

          {job.status === "Completed" && (
            <Card className="space-y-4">
              <CardHeader
                title={review ? "Your review" : "Rate your experience"}
                description={
                  review
                    ? `Submitted on ${formatKarachiDateTime(review.created_at)}`
                    : undefined
                }
              />

              {review ? (
                <div className="space-y-2">
                  <RatingDisplay singleRating={review.rating} />
                  {review.comment ? (
                    <p className="text-sm text-[var(--text)]">{review.comment}</p>
                  ) : (
                    <p className="text-sm text-[var(--text-muted)]">
                      No written comment provided.
                    </p>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSubmitReview(e)}
                  className="space-y-4"
                >
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-[var(--text)]">
                      Rating{" "}
                      <span className="text-[var(--danger)]" aria-hidden="true">
                        *
                      </span>
                    </legend>
                    <div
                      role="radiogroup"
                      aria-label="Star rating"
                      className="flex flex-wrap items-center gap-2"
                    >
                      {STAR_OPTIONS.map((opt) => {
                        const selected = rating === opt.value;
                        return (
                          <label
                            key={opt.value}
                            className={`inline-flex min-h-[44px] sm:min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--primary)] ${
                              selected
                                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="rating"
                              value={opt.value}
                              checked={selected}
                              onChange={() => setRating(opt.value)}
                              className="sr-only"
                            />
                            <Star
                              className={`h-4 w-4 ${
                                opt.value <= rating
                                  ? "fill-[var(--accent)] text-[var(--accent)]"
                                  : "text-[var(--border-strong)]"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">{opt.value}</span>
                            <span className="sr-only">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <FormField
                    label="Written feedback"
                    rightSlot={
                      <span className="text-xs tabular-nums text-[var(--text-muted)]">
                        {reviewComment.trim().length} / 1000
                      </span>
                    }
                  >
                    {({ id, describedBy }) => (
                      <Textarea
                        id={id}
                        aria-describedby={describedBy}
                        rows={3}
                        maxLength={1000}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Share how punctual, tidy, and helpful the professional was..."
                      />
                    )}
                  </FormField>

                  <Button
                    type="submit"
                    loading={busyAction === "review"}
                    disabled={busyAction !== null && busyAction !== "review"}
                  >
                    {busyAction === "review" ? "Submitting..." : "Submit review"}
                  </Button>
                </form>
              )}
            </Card>
          )}

          {/* Offers Comparison List */}
          <Card className="space-y-4">
            <CardHeader
              title={`Offers (${offers.length})`}
              description="Prices are agreed directly with the professional. ProLink does not process payments."
              action={
                offers.length > 1 ? (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="offer-sort"
                      className="text-xs font-medium text-[var(--text-muted)]"
                    >
                      Sort by
                    </label>
                    <Select
                      id="offer-sort"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as OfferSortBy)}
                      className="w-auto min-h-[36px] py-1 text-[13px]"
                    >
                      <option value="price">Lowest price</option>
                      <option value="eta">Shortest arrival time</option>
                      <option value="rating">Highest rating</option>
                    </Select>
                  </div>
                ) : undefined
              }
            />

            {sortedOffers.length === 0 ? (
              <EmptyState
                title={
                  job.status === "Draft"
                    ? "Publish this draft to receive offers"
                    : "No offers received yet"
                }
                description={
                  job.status === "Draft"
                    ? "Professionals cannot see draft jobs until you publish them."
                    : "Matching professionals in Lahore have been notified and their quotes will appear here."
                }
              />
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {sortedOffers.map((offer) => {
                  const isPending = offer.status === "pending";
                  const notes: string[] = [];
                  if (isPending && offer.id === lowestPendingPriceId) {
                    notes.push("Lowest price");
                  }
                  if (isPending && offer.id === fastestPendingEtaId) {
                    notes.push("Fastest arrival");
                  }

                  return (
                    <li key={offer.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[var(--text)]">
                              <Link
                                href={proProfileHref(offer.professional_id)}
                                className="text-sm font-semibold text-[var(--text)] transition-colors hover:text-[var(--primary)] hover:underline focus-visible:outline-none focus-visible:underline"
                              >
                                {offer.professional_name}
                              </Link>
                            </h3>
                            <RatingDisplay
                              ratingCount={offer.rating_count}
                              avgRating={
                                offer.avg_rating ?? offer.avg_rating_bayes
                              }
                            />
                            <StatusChip status={offer.status} />
                            {notes.length > 0 && (
                              <span className="text-xs text-[var(--text-muted)]">
                                · {notes.join(" · ")}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-muted)]">
                            <span className="tabular-nums">
                              {offer.years_experience}{" "}
                              {offer.years_experience === 1 ? "yr" : "yrs"} exp
                            </span>
                            <span>
                              Arrival:{" "}
                              <strong className="font-medium text-[var(--text)]">
                                {formatEtaMinutes(offer.eta_minutes)}
                              </strong>
                            </span>
                            <span>
                              Inspection fee:{" "}
                              <strong className="font-medium tabular-nums text-[var(--text)]">
                                {offer.inspection_fee > 0
                                  ? formatPkr(offer.inspection_fee)
                                  : "None"}
                              </strong>
                            </span>
                            {typeof offerTravelHints[offer.id] === "number" && (
                              <span className="tabular-nums text-[var(--primary)]">
                                About {offerTravelHints[offer.id]} min away
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
                          <p className="text-base font-semibold tabular-nums text-[var(--text)]">
                            {formatPkr(offer.price)}
                          </p>
                          {canAcceptOffers && isPending && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                variant="soft"
                                disabled={busyAction !== null}
                                onClick={() => openCounterDialog(offer)}
                              >
                                {offer.counter_status === "pending"
                                  ? "Edit counter"
                                  : "Counter offer"}
                              </Button>
                              <Button
                                size="sm"
                                disabled={busyAction !== null}
                                onClick={() => {
                                  setSelectedVoucherId("");
                                  setOfferToAccept(offer);
                                }}
                              >
                                Accept offer
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      {offer.counter_status &&
                        offer.counter_price !== null &&
                        offer.counter_price !== undefined && (
                          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--text)]">
                                Your counter offer:{" "}
                                <span className="tabular-nums text-[var(--primary)]">
                                  {formatPkr(offer.counter_price)}
                                </span>
                                {offer.counter_inspection_fee !== null &&
                                  offer.counter_inspection_fee !== undefined && (
                                    <span className="font-normal text-[var(--text-muted)]">
                                      {" "}
                                      (inspection:{" "}
                                      {offer.counter_inspection_fee > 0
                                        ? formatPkr(offer.counter_inspection_fee)
                                        : "None"}
                                      )
                                    </span>
                                  )}
                              </span>
                              <StatusChip
                                status={offer.counter_status}
                                label={
                                  offer.counter_status === "pending"
                                    ? "Waiting for pro"
                                    : offer.counter_status === "accepted"
                                      ? "Counter accepted"
                                      : "Counter declined"
                                }
                              />
                            </div>
                            {offer.counter_message && (
                              <p className="text-[var(--text-muted)]">
                                {offer.counter_message}
                              </p>
                            )}
                          </div>
                        )}

                      {offer.message && (
                        <p className="border-l-2 border-[var(--border)] pl-3 text-[13px] text-[var(--text)]">
                          {offer.message}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs tabular-nums text-[var(--text-muted)]">
                          Sent {formatKarachiDateTime(offer.created_at)}
                        </p>
                        <Link
                          href={proProfileHref(offer.professional_id)}
                          className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--primary)] hover:underline"
                        >
                          View profile
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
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

      {/* Accept Offer Dialog */}
      <Dialog
        open={offerToAccept !== null}
        title="Accept this offer"
        description="Accepting this offer assigns the professional to your job and declines any other pending offers."
        onClose={() => {
          setSelectedVoucherId("");
          setOfferToAccept(null);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedVoucherId("");
                setOfferToAccept(null);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={Boolean(busyAction?.startsWith("accept-"))}
              disabled={busyAction !== null && !busyAction.startsWith("accept-")}
              onClick={() => void handleConfirmAcceptOffer()}
            >
              {busyAction?.startsWith("accept-")
                ? "Accepting..."
                : "Accept offer"}
            </Button>
          </>
        }
      >
        {offerToAccept && (
          <div className="space-y-4">
            <KeyValueList
              items={[
                {
                  label: "Professional",
                  value: (
                    <Link
                      href={proProfileHref(offerToAccept.professional_id)}
                      className="font-medium text-[var(--primary)] hover:underline"
                    >
                      {offerToAccept.professional_name}
                    </Link>
                  ),
                },
                {
                  label: "Quoted price",
                  value: (
                    <span className="tabular-nums">
                      {formatPkr(offerToAccept.price)}
                    </span>
                  ),
                },
                {
                  label: "Inspection fee",
                  value: (
                    <span className="tabular-nums">
                      {offerToAccept.inspection_fee > 0
                        ? formatPkr(offerToAccept.inspection_fee)
                        : "None"}
                    </span>
                  ),
                },
                {
                  label: "Estimated arrival",
                  value: formatEtaMinutes(offerToAccept.eta_minutes),
                },
                ...(selectedVoucher
                  ? [
                      {
                        label: `Voucher (${selectedVoucher.code})`,
                        value: (
                          <span className="tabular-nums font-medium text-[var(--success)]">
                            -{formatPkr(selectedVoucher.amount_pkr)}
                          </span>
                        ),
                      },
                      {
                        label: "Payable after voucher",
                        value: (
                          <span className="tabular-nums font-semibold text-[var(--text)]">
                            {formatPkr(
                              Math.max(
                                0,
                                offerToAccept.price - selectedVoucher.amount_pkr
                              )
                            )}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            {activeVouchers.length > 0 && (
              <FormField label="Apply voucher">
                {({ id, describedBy }) => (
                  <Select
                    id={id}
                    aria-describedby={describedBy}
                    value={selectedVoucherId}
                    onChange={(e) => setSelectedVoucherId(e.target.value)}
                  >
                    <option value="">No voucher</option>
                    {activeVouchers.map((v) => (
                      <option key={v.id} value={v.id}>
                        {formatPkr(v.amount_pkr)} — {v.code}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            )}
            <p className="text-[13px] text-[var(--text-muted)]">
              Prices are agreed directly with the professional. Once accepted,
              the professional&apos;s phone number will appear on this page.
            </p>
          </div>
        )}
      </Dialog>

      {/* Counter Offer Dialog */}
      <Dialog
        open={counterTargetOffer !== null}
        title="Send a counter offer"
        description={
          counterTargetOffer
            ? `Propose a new price to ${counterTargetOffer.professional_name}. They can accept or decline your counter offer.`
            : undefined
        }
        onClose={() => setCounterTargetOffer(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCounterTargetOffer(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="counter-offer-form"
              loading={Boolean(
                counterTargetOffer &&
                  busyAction === `counter-${counterTargetOffer.id}`
              )}
              disabled={busyAction !== null}
            >
              Send counter offer
            </Button>
          </>
        }
      >
        <form
          id="counter-offer-form"
          onSubmit={(e) => void handleConfirmCounterOffer(e)}
          className="space-y-4"
        >
          {counterError && <InlineAlert tone="danger">{counterError}</InlineAlert>}

          <FormField
            label="Counter price"
            required
          >
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="number"
                required
                min={1}
                max={10000000}
                step="1"
                value={counterPriceInput}
                onChange={(e) => setCounterPriceInput(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="Inspection fee">
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="number"
                min={0}
                max={100000}
                step="1"
                value={counterFeeInput}
                onChange={(e) => setCounterFeeInput(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="Note to professional">
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                maxLength={500}
                value={counterNoteInput}
                onChange={(e) => setCounterNoteInput(e.target.value)}
                placeholder="Explain your proposed price or any adjustment..."
              />
            )}
          </FormField>
        </form>
      </Dialog>

      {/* Cancel Job Dialog */}
      <Dialog
        open={cancelDialogOpen}
        title="Cancel this job"
        description="Pending offers will be declined and any assigned professional will be notified."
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
                placeholder="e.g. Issue resolved or scheduling changed"
              />
            )}
          </FormField>
        </div>
      </Dialog>

      {/* Delete Job Dialog */}
      <Dialog
        open={deleteDialogOpen}
        title="Delete this job"
        description="This permanently removes the job and any pending offers."
        onClose={() => setDeleteDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
            >
              Keep job
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "delete"}
              disabled={busyAction !== null && busyAction !== "delete"}
              onClick={() => void handleConfirmDeleteJob()}
            >
              {busyAction === "delete" ? "Deleting..." : "Delete job"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-muted)]">
          Are you sure you want to delete <strong>{job.title}</strong>?
        </p>
      </Dialog>

      {/* Mark Completed Dialog */}
      <Dialog
        open={completeDialogOpen}
        title="Confirm work completion"
        description="Mark this job as completed once the professional has finished the work."
        onClose={() => setCompleteDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCompleteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              loading={busyAction === "complete"}
              disabled={busyAction !== null && busyAction !== "complete"}
              onClick={() => void handleConfirmCompleteJob()}
            >
              {busyAction === "complete" ? "Confirming..." : "Mark completed"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-muted)]">
          After confirming completion, you will be able to leave a 1–5 star
          review for the professional.
        </p>
      </Dialog>

      {/* Report a Problem (Dispute) Dialog */}
      <Dialog
        open={disputeDialogOpen}
        title="Report a problem with this job"
        description="Describe what went wrong so an administrator can review the job."
        onClose={() => setDisputeDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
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
              onClick={() => void handleConfirmDisputeJob()}
            >
              {busyAction === "dispute" ? "Submitting..." : "Submit dispute"}
            </Button>
          </>
        }
      >
        <FormField
          label="Problem details"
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
              placeholder="Explain the issue with the work or attendance in detail"
            />
          )}
        </FormField>
      </Dialog>
    </div>
  );
}
