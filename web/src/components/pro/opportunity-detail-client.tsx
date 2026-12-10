"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Edit3, MapPin, Send, Trash2 } from "lucide-react";
import {
  respondToCounterOffer,
  submitProfessionalOffer,
  updateProfessionalOffer,
  withdrawProfessionalOffer,
} from "@/lib/api/professional";
import {
  formatBudgetRange,
  formatEtaMinutes,
  formatKarachiDate,
  formatKarachiDateTime,
  formatPkr,
} from "@/lib/customer/format";
import { computeRevenueSplit, PLATFORM_COMMISSION_PCT } from "@/lib/revenue/commission";
import type { AreaOption, OpportunityJobRow } from "@/lib/pro/types";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Textarea } from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { JobImagesGallery } from "@/components/ui/job-images-gallery";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { useProViewer } from "@/components/shell/shell-context";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface OpportunityDetailClientProps {
  opportunity: OpportunityJobRow;
  areas?: AreaOption[];
  hasMatchingCategory: boolean;
  isJobOpen: boolean;
}

export function OpportunityDetailClient({
  opportunity,
  areas = [],
  hasMatchingCategory,
  isJobOpen,
}: OpportunityDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { gender, openGenderModal } = useProViewer();
  const { t } = useLanguage();
  const missingGender = !gender;
  const existingOffer = opportunity.my_offer;
  const [showMap, setShowMap] = useState(false);

  const [isEditingOffer, setIsEditingOffer] = useState(false);
  const [priceInput, setPriceInput] = useState<string>(
    existingOffer ? String(existingOffer.price) : ""
  );
  const [inspectionFeeInput, setInspectionFeeInput] = useState<string>(
    existingOffer ? String(existingOffer.inspection_fee) : "0"
  );
  const [etaMinutesInput, setEtaMinutesInput] = useState<string>(
    existingOffer ? String(existingOffer.eta_minutes) : "60"
  );
  const [messageInput, setMessageInput] = useState<string>(
    existingOffer?.message ?? ""
  );

  const [wakingUp, setWakingUp] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);

  const parsedEta = Number(etaMinutesInput);
  const friendlyEta =
    Number.isFinite(parsedEta) && parsedEta >= 1 && parsedEta <= 10080
      ? formatEtaMinutes(Math.round(parsedEta))
      : null;

  function validateOfferInputs(): {
    price: number;
    inspectionFee: number;
    etaMinutes: number;
    message: string | null;
  } | null {
    const price = Number(priceInput);
    if (!Number.isFinite(price) || price <= 0 || price > 10_000_000) {
      setErrorMessage(
        "Quoted price must be greater than PKR 0 and at most PKR 10,000,000."
      );
      return null;
    }

    const inspectionFee =
      inspectionFeeInput.trim() === "" ? 0 : Number(inspectionFeeInput);
    if (
      !Number.isFinite(inspectionFee) ||
      inspectionFee < 0 ||
      inspectionFee > 100_000
    ) {
      setErrorMessage(
        "Inspection fee must be between PKR 0 and PKR 100,000."
      );
      return null;
    }

    const etaMinutes = Math.round(Number(etaMinutesInput));
    if (
      !Number.isFinite(etaMinutes) ||
      etaMinutes < 1 ||
      etaMinutes > 10_080
    ) {
      setErrorMessage(
        "Estimated arrival time must be at least 1 minute (up to 10,080 minutes)."
      );
      return null;
    }

    const cleanMessage = messageInput.trim();
    if (cleanMessage.length > 500) {
      setErrorMessage("Offer message cannot exceed 500 characters.");
      return null;
    }

    return {
      price,
      inspectionFee,
      etaMinutes,
      message: cleanMessage.length > 0 ? cleanMessage : null,
    };
  }

  async function handleSubmitNewOffer(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (missingGender) {
      setErrorMessage(t("gender.actionBlockedBid"));
      openGenderModal();
      return;
    }

    const valid = validateOfferInputs();
    if (!valid) return;

    setBusyAction("submit");
    try {
      await submitProfessionalOffer(opportunity.id, valid, {
        onWakingUp: setWakingUp,
      });
      toast({
        title: "Offer sent",
        description: "You will be notified if the customer accepts.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not send your offer."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpdateOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!existingOffer) return;
    setErrorMessage(null);

    const valid = validateOfferInputs();
    if (!valid) return;

    setBusyAction("update");
    try {
      await updateProfessionalOffer(existingOffer.id, valid, {
        onWakingUp: setWakingUp,
      });
      setIsEditingOffer(false);
      toast({ title: "Pending offer updated", tone: "success" });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not update your offer."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmWithdraw() {
    if (!existingOffer) return;
    setErrorMessage(null);
    setBusyAction("withdraw");
    try {
      await withdrawProfessionalOffer(existingOffer.id, {
        onWakingUp: setWakingUp,
      });
      setWithdrawDialogOpen(false);
      setIsEditingOffer(false);
      toast({ title: "Offer withdrawn", tone: "info" });
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not withdraw your offer."
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={opportunity.title}
        breadcrumbs={[
          { label: "Opportunities", href: "/pro/opportunities" },
          { label: opportunity.title },
        ]}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={opportunity.status} />
            {opportunity.is_direct_request && (
              <StatusChip status="direct" label="Direct request" />
            )}
            {opportunity.urgency === "urgent" && <UrgentMarker />}
          </div>
        }
      />

      <WakingServerAlert visible={wakingUp} />

      {opportunity.is_direct_request && (
        <InlineAlert tone="info" title="Direct job request">
          {opportunity.customer_first_name} sent this job request directly to
          you from your directory profile. Only you can submit an offer on this
          request.
        </InlineAlert>
      )}

      {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Side column (offer form / existing offer) — first on phones */}
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            {existingOffer && !isEditingOffer ? (
              <>
                <CardHeader
                  title="Your submitted offer"
                  description={`Sent on ${formatKarachiDateTime(existingOffer.created_at)}`}
                  action={
                    <StatusChip
                      status={existingOffer.status}
                      label={
                        existingOffer.status === "rejected"
                          ? "Declined"
                          : undefined
                      }
                    />
                  }
                />

                <KeyValueList
                  items={[
                    {
                      label: "Quoted price",
                      value: (
                        <span className="tabular-nums font-semibold">
                          {formatPkr(existingOffer.price)}
                        </span>
                      ),
                    },
                    {
                      label: "Inspection fee",
                      value: (
                        <span className="tabular-nums">
                          {existingOffer.inspection_fee > 0
                            ? formatPkr(existingOffer.inspection_fee)
                            : "None (PKR 0)"}
                        </span>
                      ),
                    },
                    {
                      label: "Estimated arrival",
                      value: `${formatEtaMinutes(existingOffer.eta_minutes)} (${existingOffer.eta_minutes} mins)`,
                    },
                  ]}
                />

                {existingOffer.message && (
                  <div className="space-y-1">
                    <p className="text-[13px] text-[var(--text-muted)]">
                      Message to customer
                    </p>
                    <p className="whitespace-pre-line text-sm text-[var(--text)]">
                      {existingOffer.message}
                    </p>
                  </div>
                )}

                {existingOffer.status === "accepted" && (
                  <InlineAlert
                    tone="success"
                    title="Offer accepted"
                    action={
                      <ButtonLink href={`/pro/jobs/${opportunity.id}`} size="sm">
                        Open job
                      </ButtonLink>
                    }
                  >
                    Open the assigned job to view customer contact details and
                    start work.
                  </InlineAlert>
                )}

                {existingOffer.status === "withdrawn" && (
                  <InlineAlert tone="info">
                    You withdrew this offer. Withdrawn offers cannot be
                    resubmitted for the same job.
                  </InlineAlert>
                )}

                {existingOffer.status === "pending" &&
                  existingOffer.counter_status === "pending" &&
                  existingOffer.counter_price !== null &&
                  existingOffer.counter_price !== undefined && (
                    <div className="rounded-[12px] border border-[var(--primary)]/30 bg-[var(--primary-soft)] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
                          Customer counter offer
                        </span>
                        <span className="text-sm font-bold tabular-nums text-[var(--text)]">
                          {formatPkr(existingOffer.counter_price)}
                        </span>
                      </div>
                      {existingOffer.counter_inspection_fee !== null &&
                        existingOffer.counter_inspection_fee !== undefined && (
                          <p className="text-xs text-[var(--text-muted)]">
                            Inspection fee:{" "}
                            <strong className="text-[var(--text)]">
                              {existingOffer.counter_inspection_fee > 0
                                ? formatPkr(existingOffer.counter_inspection_fee)
                                : "None"}
                            </strong>
                          </p>
                        )}
                      {existingOffer.counter_message && (
                        <p className="text-xs text-[var(--text)]">
                          {existingOffer.counter_message}
                        </p>
                      )}
                      {isJobOpen && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            loading={busyAction === "counter-accept"}
                            disabled={busyAction !== null}
                            onClick={async () => {
                              if (missingGender) {
                                setErrorMessage(t("gender.actionBlockedAccept"));
                                openGenderModal();
                                return;
                              }
                              setBusyAction("counter-accept");
                              setErrorMessage(null);
                              try {
                                const res = await respondToCounterOffer(
                                  existingOffer.id,
                                  true
                                );
                                toast({
                                  title: "Counter offer accepted",
                                  description: "The job is now assigned to you.",
                                  tone: "success",
                                });
                                if (res.job_id) {
                                  router.push(`/pro/jobs/${res.job_id}`);
                                } else {
                                  router.refresh();
                                }
                              } catch (err) {
                                setErrorMessage(
                                  err instanceof Error
                                    ? err.message
                                    : "Could not accept counter offer."
                                );
                              } finally {
                                setBusyAction(null);
                              }
                            }}
                          >
                            Accept counter offer
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busyAction === "counter-decline"}
                            disabled={busyAction !== null}
                            onClick={async () => {
                              setBusyAction("counter-decline");
                              setErrorMessage(null);
                              try {
                                await respondToCounterOffer(
                                  existingOffer.id,
                                  false
                                );
                                toast({
                                  title: "Counter offer declined",
                                  tone: "info",
                                });
                                router.refresh();
                              } catch (err) {
                                setErrorMessage(
                                  err instanceof Error
                                    ? err.message
                                    : "Could not decline counter offer."
                                );
                              } finally {
                                setBusyAction(null);
                              }
                            }}
                          >
                            Decline
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                {existingOffer.status === "pending" && isJobOpen && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() => {
                        setPriceInput(String(existingOffer.price));
                        setInspectionFeeInput(
                          String(existingOffer.inspection_fee)
                        );
                        setEtaMinutesInput(String(existingOffer.eta_minutes));
                        setMessageInput(existingOffer.message ?? "");
                        setIsEditingOffer(true);
                      }}
                      icon={<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Edit offer
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() => setWithdrawDialogOpen(true)}
                      className="text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Withdraw offer
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <CardHeader
                  title={isEditingOffer ? "Edit pending offer" : "Send an offer"}
                />

                {missingGender && !isEditingOffer && (
                  <InlineAlert
                    tone="warning"
                    title={t("gender.actionBlockedTitle")}
                    action={
                      <Button size="sm" onClick={openGenderModal}>
                        {t("gender.gateCta")}
                      </Button>
                    }
                  >
                    {t("gender.actionBlockedBid")}
                  </InlineAlert>
                )}

                {!hasMatchingCategory &&
                  !isEditingOffer &&
                  !opportunity.is_direct_request && (
                    <InlineAlert tone="warning" title="Category not in your profile">
                    This job requires{" "}
                    <strong>{opportunity.category_name}</strong>. Add it in{" "}
                    <Link href="/pro/profile" className="font-medium underline">
                      your profile
                    </Link>{" "}
                    before sending an offer.
                  </InlineAlert>
                )}

                <form
                  onSubmit={(e) =>
                    void (isEditingOffer
                      ? handleUpdateOffer(e)
                      : handleSubmitNewOffer(e))
                  }
                  className="space-y-4"
                >
                  <FormField
                    label="Quoted price"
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
                        value={priceInput}
                        onChange={(e) => setPriceInput(e.target.value)}
                        placeholder="e.g. 2500"
                      />
                    )}
                  </FormField>

                  {Number.isFinite(Number(priceInput)) && Number(priceInput) > 0 && (() => {
                    const split = computeRevenueSplit(Number(priceInput));
                    return (
                      <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between text-[var(--text-muted)]">
                          <span>Quoted revenue (100%)</span>
                          <span className="font-medium tabular-nums text-[var(--text)]">
                            {formatPkr(split.grossPkr)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[var(--text-muted)]">
                          <span>ProLink platform fee ({PLATFORM_COMMISSION_PCT}%)</span>
                          <span className="font-medium tabular-nums text-[var(--warning)]">
                            − {formatPkr(split.platformFeePkr)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-[var(--border)] pt-1 font-semibold text-[var(--text)]">
                          <span>Your estimated net profit (90%)</span>
                          <span className="tabular-nums text-[var(--success)]">
                            {formatPkr(split.netProfitPkr)}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  <FormField
                    label="Inspection fee"
                    required
                  >
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        type="number"
                        required
                        min={0}
                        max={100000}
                        step="1"
                        value={inspectionFeeInput}
                        onChange={(e) => setInspectionFeeInput(e.target.value)}
                        placeholder="0"
                      />
                    )}
                  </FormField>

                  <FormField
                    label="Estimated arrival"
                    required
                    rightSlot={
                      friendlyEta ? (
                        <span className="text-xs font-medium text-[var(--primary)]">
                          {friendlyEta}
                        </span>
                      ) : undefined
                    }
                  >
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        type="number"
                        required
                        min={1}
                        max={10080}
                        step={1}
                        value={etaMinutesInput}
                        onChange={(e) => setEtaMinutesInput(e.target.value)}
                        placeholder="60"
                      />
                    )}
                  </FormField>

                  <FormField
                    label="Message to customer"
                    rightSlot={
                      <span className="text-xs tabular-nums text-[var(--text-muted)]">
                        {messageInput.length} / 500
                      </span>
                    }
                  >
                    {({ id, describedBy }) => (
                      <Textarea
                        id={id}
                        aria-describedby={describedBy}
                        rows={3}
                        maxLength={500}
                        value={messageInput}
                        onChange={(e) => setMessageInput(e.target.value)}
                        placeholder="Explain what is included in your quote or when you can arrive"
                      />
                    )}
                  </FormField>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="submit"
                      loading={busyAction === "submit" || busyAction === "update"}
                      disabled={
                        !isJobOpen ||
                        (busyAction !== null &&
                          busyAction !== "submit" &&
                          busyAction !== "update")
                      }
                      icon={<Send className="h-4 w-4" aria-hidden="true" />}
                    >
                      {busyAction === "submit" || busyAction === "update"
                        ? "Saving..."
                        : isEditingOffer
                          ? "Save changes"
                          : "Send offer"}
                    </Button>

                    {isEditingOffer && (
                      <Button
                        variant="secondary"
                        disabled={busyAction !== null}
                        onClick={() => {
                          setIsEditingOffer(false);
                          setErrorMessage(null);
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </form>
              </>
            )}
          </Card>
        </aside>

        {/* Main column */}
        <div className="order-2 space-y-6 lg:order-1">
          <Card className="space-y-4">
            <CardHeader title="Job details" />
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
              {opportunity.description}
            </p>

            <CardDivider />

            <KeyValueList
              columns={2}
              items={[
                { label: "Category", value: opportunity.category_name },
                { label: "Service area", value: opportunity.area_name },
                ...(opportunity.preferred_date
                  ? [
                      {
                        label: "Preferred date",
                        value: (
                          <span className="tabular-nums">
                            {formatKarachiDate(opportunity.preferred_date)}
                          </span>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Customer budget",
                  value: (
                    <span className="tabular-nums">
                      {formatBudgetRange(
                        opportunity.budget_min,
                        opportunity.budget_max
                      )}
                    </span>
                  ),
                },
                { label: "Posted by", value: opportunity.customer_first_name },
                {
                  label: "Active offers",
                  value: (
                    <span className="tabular-nums">
                      {opportunity.active_offer_count}{" "}
                      {opportunity.active_offer_count === 1 ? "offer" : "offers"}
                    </span>
                  ),
                },
                {
                  label: "Contact privacy",
                  value: "Shared after acceptance",
                },
                {
                  label: "Posted",
                  value: (
                    <span className="tabular-nums">
                      {formatKarachiDate(opportunity.created_at)}
                    </span>
                  ),
                },
                ...(opportunity.expires_at
                  ? [
                      {
                        label: "Expires",
                        value: (
                          <span className="tabular-nums">
                            {formatKarachiDate(opportunity.expires_at)}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>

          <JobImagesGallery
            images={opportunity.images ?? []}
            title="Customer photos"
          />

          {typeof opportunity.approx_lat === "number" &&
            typeof opportunity.approx_lng === "number" && (
              <Card className="space-y-3">
                <CardHeader
                  title="Approximate location"
                  description="Exact pin and address note are shared only after your offer is accepted"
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

                {showMap && (
                  <DynamicMapPicker
                    mode="view"
                    areas={areas}
                    approximateCircle={{
                      lat: opportunity.approx_lat,
                      lng: opportunity.approx_lng,
                      label: "Approximate location",
                    }}
                  />
                )}
              </Card>
            )}
        </div>
      </div>

      <Dialog
        open={withdrawDialogOpen}
        title="Withdraw your offer"
        description="Once you withdraw an offer on a job, you cannot submit another offer for the same job."
        onClose={() => setWithdrawDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busyAction !== null}
              onClick={() => setWithdrawDialogOpen(false)}
            >
              Keep offer
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "withdraw"}
              disabled={busyAction !== null && busyAction !== "withdraw"}
              onClick={() => void handleConfirmWithdraw()}
            >
              {busyAction === "withdraw" ? "Withdrawing..." : "Withdraw offer"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-muted)]">
          Withdraw your quote of{" "}
          <strong className="font-semibold text-[var(--text)]">
            {formatPkr(existingOffer?.price)}
          </strong>{" "}
          for{" "}
          <strong className="font-semibold text-[var(--text)]">
            {opportunity.title}
          </strong>
          ?
        </p>
      </Dialog>
    </div>
  );
}
