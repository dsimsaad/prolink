"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Edit3, ExternalLink, FileText, Trash2, XCircle } from "lucide-react";
import {
  respondToCounterOffer,
  updateProfessionalOffer,
  withdrawProfessionalOffer,
} from "@/lib/api/professional";
import {
  formatEtaMinutes,
  formatKarachiDateTime,
  formatPkr,
} from "@/lib/customer/format";
import type { OfferStatus, ProfessionalOfferRow } from "@/lib/pro/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Textarea } from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useProViewer } from "@/components/shell/shell-context";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const PAGE_SIZE = 20;

const TABS: { key: OfferStatus; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "accepted", label: "Accepted" },
  { key: "rejected", label: "Declined" },
  { key: "withdrawn", label: "Withdrawn" },
];

export function OffersClient({
  initialOffers,
  initialTab = "pending",
}: {
  initialOffers: ProfessionalOfferRow[];
  initialTab?: OfferStatus;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { gender, openGenderModal } = useProViewer();
  const { t, pick, translateCategory } = useLanguage();
  const [activeTab, setActiveTab] = useState<OfferStatus>(initialTab);
  const [page, setPage] = useState(1);
  const [wakingUp, setWakingUp] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [editingOffer, setEditingOffer] =
    useState<ProfessionalOfferRow | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [inspectionFeeInput, setInspectionFeeInput] = useState("0");
  const [etaMinutesInput, setEtaMinutesInput] = useState("60");
  const [messageInput, setMessageInput] = useState("");

  const [withdrawingOffer, setWithdrawingOffer] =
    useState<ProfessionalOfferRow | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const handlePrefetch = useCallback(
    (href: string) => {
      if (prefetchedRef.current.has(href)) return;
      const saveData = Boolean(
        (navigator as Navigator & { connection?: { saveData?: boolean } })
          .connection?.saveData
      );
      if (saveData) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [router]
  );

  const tabLabelMap: Record<OfferStatus, string> = useMemo(
    () => ({
      pending: t("status.pending"),
      accepted: t("status.accepted"),
      rejected: pick("Declined", "مسترد"),
      withdrawn: t("status.withdrawn"),
    }),
    [t, pick]
  );

  const tabItems = useMemo(
    () =>
      TABS.map((tab) => ({
        key: tab.key,
        label: tabLabelMap[tab.key],
        count: initialOffers.filter((o) => o.status === tab.key).length,
      })),
    [initialOffers, tabLabelMap]
  );

  const visibleOffers = useMemo(
    () => initialOffers.filter((o) => o.status === activeTab),
    [initialOffers, activeTab]
  );

  const totalPages = Math.max(1, Math.ceil(visibleOffers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = visibleOffers.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  function openEditDialog(offer: ProfessionalOfferRow) {
    setErrorMessage(null);
    setEditingOffer(offer);
    setPriceInput(String(offer.price));
    setInspectionFeeInput(String(offer.inspection_fee));
    setEtaMinutesInput(String(offer.eta_minutes));
    setMessageInput(offer.message ?? "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOffer) return;

    const price = Number(priceInput);
    const inspectionFee =
      inspectionFeeInput.trim() === "" ? 0 : Number(inspectionFeeInput);
    const etaMinutes = Math.round(Number(etaMinutesInput));
    const cleanMessage = messageInput.trim();

    if (!Number.isFinite(price) || price <= 0 || price > 10_000_000) {
      setErrorMessage(
        "Price must be greater than PKR 0 and at most PKR 10,000,000."
      );
      return;
    }
    if (
      !Number.isFinite(inspectionFee) ||
      inspectionFee < 0 ||
      inspectionFee > 100_000
    ) {
      setErrorMessage("Inspection fee must be between PKR 0 and PKR 100,000.");
      return;
    }
    if (
      !Number.isFinite(etaMinutes) ||
      etaMinutes < 1 ||
      etaMinutes > 10_080
    ) {
      setErrorMessage(
        "Arrival time must be at least 1 minute (up to 10,080 minutes)."
      );
      return;
    }
    if (cleanMessage.length > 500) {
      setErrorMessage("Message cannot exceed 500 characters.");
      return;
    }

    setBusyAction(`edit-${editingOffer.id}`);
    setErrorMessage(null);
    try {
      await updateProfessionalOffer(
        editingOffer.id,
        {
          price,
          inspectionFee,
          etaMinutes,
          message: cleanMessage || null,
        },
        { onWakingUp: setWakingUp }
      );
      setEditingOffer(null);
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
    if (!withdrawingOffer) return;
    setBusyAction(`withdraw-${withdrawingOffer.id}`);
    setErrorMessage(null);
    try {
      await withdrawProfessionalOffer(withdrawingOffer.id, {
        onWakingUp: setWakingUp,
      });
      setWithdrawingOffer(null);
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

  const columns: DataTableColumn<ProfessionalOfferRow>[] = [
    {
      key: "job",
      header: pick("Job", "کام"),
      sortable: true,
      sortValue: (o) => o.job_title,
      render: (offer) => {
        const href =
          offer.status === "accepted"
            ? `/pro/jobs/${offer.job_id}`
            : `/pro/opportunities/${offer.job_id}`;
        return (
          <div className="min-w-0 max-w-md space-y-0.5">
            <Link
              href={href}
              prefetch={false}
              onMouseEnter={() => handlePrefetch(href)}
              onFocus={() => handlePrefetch(href)}
              className="font-medium text-[var(--text)] no-underline hover:text-[var(--primary)] hover:no-underline"
            >
              {offer.job_title}
            </Link>
            <p className="truncate text-xs text-[var(--text-muted)]">
              {translateCategory(offer.category_name)} · {offer.area_name}
            </p>
          </div>
        );
      },
    },
    {
      key: "price",
      header: pick("Quote", "کوٹیشن"),
      align: "right",
      sortable: true,
      sortValue: (o) => o.price,
      render: (offer) => (
        <div className="space-y-0.5 text-end">
          <span className="whitespace-nowrap font-medium tabular-nums text-[var(--text)]">
            {formatPkr(offer.price)}
          </span>
          {offer.counter_status === "pending" &&
            offer.counter_price !== null &&
            offer.counter_price !== undefined && (
              <p className="whitespace-nowrap text-[11px] font-medium tabular-nums text-[var(--primary)]">
                {pick("Counter:", "جوابی پیشکش:")} {formatPkr(offer.counter_price)}
              </p>
            )}
        </div>
      ),
    },
    {
      key: "inspection",
      header: pick("Inspection fee", "معائنہ فیس"),
      align: "right",
      render: (offer) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
          {offer.inspection_fee > 0 ? formatPkr(offer.inspection_fee) : t("common.none")}
        </span>
      ),
    },
    {
      key: "eta",
      header: pick("Arrival", "آمد کا وقت"),
      render: (offer) => (
        <span className="whitespace-nowrap text-[var(--text-muted)]">
          {formatEtaMinutes(offer.eta_minutes)}
        </span>
      ),
    },
    {
      key: "jobStatus",
      header: pick("Job status", "کام کی حیثیت"),
      render: (offer) => <StatusChip status={offer.job_status} />,
    },
    {
      key: "offerStatus",
      header: pick("Offer status", "پیشکش کی حیثیت"),
      render: (offer) => (
        <StatusChip
          status={offer.status}
          label={offer.status === "rejected" ? pick("Declined", "مسترد") : undefined}
        />
      ),
    },
    {
      key: "sent",
      header: pick("Sent", "بھیجی گئی"),
      sortable: true,
      sortValue: (o) => o.created_at,
      render: (offer) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {formatKarachiDateTime(offer.created_at)}
        </span>
      ),
    },
  ];

  function rowActions(offer: ProfessionalOfferRow): MenuItem[] {
    const targetHref =
      offer.status === "accepted"
        ? `/pro/jobs/${offer.job_id}`
        : `/pro/opportunities/${offer.job_id}`;
    const canModify =
      offer.status === "pending" &&
      (offer.job_status === "Open" || offer.job_status === "Offers received");

    const items: MenuItem[] = [
      {
        key: "open",
        label: offer.status === "accepted" ? "Open assigned job" : "View job",
        href: targetHref,
        icon: <ExternalLink className="h-4 w-4" />,
      },
    ];

    if (canModify) {
      if (
        offer.counter_status === "pending" &&
        offer.counter_price !== null &&
        offer.counter_price !== undefined
      ) {
        items.push(
          {
            key: "accept-counter",
            label: `Accept counter (${formatPkr(offer.counter_price)})`,
            icon: <CheckCircle2 className="h-4 w-4" />,
            disabled: busyAction !== null,
            onClick: async () => {
              if (!gender) {
                setErrorMessage(t("gender.actionBlockedAccept"));
                openGenderModal();
                return;
              }
              setBusyAction(`counter-accept-${offer.id}`);
              setErrorMessage(null);
              try {
                const res = await respondToCounterOffer(offer.id, true);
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
            },
          },
          {
            key: "decline-counter",
            label: "Decline counter",
            icon: <XCircle className="h-4 w-4" />,
            disabled: busyAction !== null,
            onClick: async () => {
              setBusyAction(`counter-decline-${offer.id}`);
              setErrorMessage(null);
              try {
                await respondToCounterOffer(offer.id, false);
                toast({ title: "Counter offer declined", tone: "info" });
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
            },
          }
        );
      }

      items.push(
        {
          key: "edit",
          label: "Edit offer",
          icon: <Edit3 className="h-4 w-4" />,
          disabled: busyAction !== null,
          onClick: () => openEditDialog(offer),
        },
        {
          key: "withdraw",
          label: "Withdraw offer",
          icon: <Trash2 className="h-4 w-4" />,
          tone: "destructive",
          disabled: busyAction !== null,
          dividerBefore: true,
          onClick: () => setWithdrawingOffer(offer),
        }
      );
    }

    return items;
  }

  return (
    <div className="space-y-4">
      <WakingServerAlert visible={wakingUp} />

      {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

      <Tabs
        items={tabItems}
        value={activeTab}
        ariaLabel="Filter offers by status"
        onChange={(next) => {
          setActiveTab(next);
          setPage(1);
        }}
      />

      <DataTable
        columns={columns}
        rows={pageItems}
        getRowKey={(o) => o.id}
        onRowClick={(offer) => {
          const href =
            offer.status === "accepted"
              ? `/pro/jobs/${offer.job_id}`
              : `/pro/opportunities/${offer.job_id}`;
          router.push(href);
        }}
        rowActions={rowActions}
        emptyState={{
          icon: <FileText className="h-6 w-6" />,
          title: `No ${activeTab === "rejected" ? "declined" : activeTab} offers`,
          description:
            activeTab === "pending"
              ? "Browse open customer jobs in Lahore and send quotes to see them here."
              : "Offers in this status will appear here.",
          action:
            activeTab === "pending" ? (
              <ButtonLink href="/pro/opportunities">
                Browse opportunities
              </ButtonLink>
            ) : undefined,
        }}
        renderMobileCard={(offer) => {
          const targetHref =
            offer.status === "accepted"
              ? `/pro/jobs/${offer.job_id}`
              : `/pro/opportunities/${offer.job_id}`;
          const canModify =
            offer.status === "pending" &&
            (offer.job_status === "Open" ||
              offer.job_status === "Offers received");

          return (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip
                  status={offer.status}
                  label={offer.status === "rejected" ? "Declined" : undefined}
                />
                <StatusChip status={offer.job_status} />
              </div>

              <div>
                <Link
                  href={targetHref}
                  prefetch={false}
                  onMouseEnter={() => handlePrefetch(targetHref)}
                  onFocus={() => handlePrefetch(targetHref)}
                  className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
                >
                  {offer.job_title}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {offer.category_name} · {offer.area_name}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-semibold tabular-nums text-[var(--text)]">
                  {formatPkr(offer.price)}
                </span>
                <span>
                  Arrival {formatEtaMinutes(offer.eta_minutes)} · Fee{" "}
                  {offer.inspection_fee > 0
                    ? formatPkr(offer.inspection_fee)
                    : "None"}
                </span>
              </div>

              {canModify && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => openEditDialog(offer)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => setWithdrawingOffer(offer)}
                    className="text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    Withdraw
                  </Button>
                </div>
              )}
            </div>
          );
        }}
        pagination={{
          page: safePage,
          pageSize: PAGE_SIZE,
          totalCount: visibleOffers.length,
          onPageChange: setPage,
          itemLabel: "offers",
        }}
      />

      {/* Edit Offer Dialog */}
      <Dialog
        open={editingOffer !== null}
        title="Edit pending offer"
        description={
          editingOffer
            ? `Update your quote for "${editingOffer.job_title}".`
            : undefined
        }
        onClose={() => setEditingOffer(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingOffer(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-offer-modal-form"
              loading={Boolean(busyAction?.startsWith("edit-"))}
              disabled={busyAction !== null && !busyAction.startsWith("edit-")}
            >
              {busyAction?.startsWith("edit-") ? "Saving..." : "Save changes"}
            </Button>
          </>
        }
      >
        {editingOffer && (
          <form
            id="edit-offer-modal-form"
            onSubmit={(e) => void handleSaveEdit(e)}
            className="space-y-4"
          >
            <FormField label="Quoted price" required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="number"
                  required
                  min={1}
                  max={10000000}
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Inspection fee" required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="number"
                  required
                  min={0}
                  max={100000}
                  value={inspectionFeeInput}
                  onChange={(e) => setInspectionFeeInput(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Arrival time" required>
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
                />
              )}
            </FormField>

            <FormField
              label="Message"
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
                />
              )}
            </FormField>
          </form>
        )}
      </Dialog>

      {/* Withdraw Offer Dialog */}
      <Dialog
        open={withdrawingOffer !== null}
        title="Withdraw your offer"
        description="Once you withdraw an offer on a job, you cannot submit another offer for the same job."
        onClose={() => setWithdrawingOffer(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setWithdrawingOffer(null)}
            >
              Keep offer
            </Button>
            <Button
              variant="destructive"
              loading={Boolean(busyAction?.startsWith("withdraw-"))}
              disabled={busyAction !== null && !busyAction.startsWith("withdraw-")}
              onClick={() => void handleConfirmWithdraw()}
            >
              {busyAction?.startsWith("withdraw-")
                ? "Withdrawing..."
                : "Withdraw offer"}
            </Button>
          </>
        }
      >
        {withdrawingOffer && (
          <p className="text-sm text-[var(--text-muted)]">
            Withdraw your quote of{" "}
            <strong className="font-semibold text-[var(--text)]">
              {formatPkr(withdrawingOffer.price)}
            </strong>{" "}
            for{" "}
            <strong className="font-semibold text-[var(--text)]">
              {withdrawingOffer.job_title}
            </strong>
            ?
          </p>
        )}
      </Dialog>
    </div>
  );
}
