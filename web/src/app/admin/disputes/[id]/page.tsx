"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  BAN_DURATION_OPTIONS,
  computeSuspendedUntilIso,
  getBanDurationOption,
  type BanDurationKey,
} from "@/lib/admin/ban-durations";
import {
  fetchAdminJobDetail,
  reviewProfessionalApplicationRpc,
  setUserSuspendedRpc,
} from "@/lib/admin/queries";
import { issueCustomerVoucherRpc } from "@/lib/customer/vouchers";
import { resolveDisputedJob } from "@/lib/api/admin";
import type {
  AdminChatMessageRow,
  AdminJobEventRow,
  AdminJobRow,
  AdminOfferRow,
} from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { useAdminViewer } from "@/components/shell/shell-context";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/empty-state";
import {
  FormField,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { SkeletonPage } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";

type DisputeResolutionPresetId =
  | "customer_compensate"
  | "customer_ban_pro"
  | "pro_completed"
  | "pro_ban_customer"
  | "mutual_cancel"
  | "mutual_completed";

type DisputeEnforcementAction =
  | "none"
  | "suspend_pro_profile"
  | "ban_pro_account"
  | "ban_customer_account";

interface DisputeResolutionPreset {
  id: DisputeResolutionPresetId;
  title: string;
  jobOutcome: "completed" | "cancelled";
  defaultEnforcement: DisputeEnforcementAction;
  requiresPro?: boolean;
  summaryTag: string;
}

const DISPUTE_RESOLUTION_PRESETS: DisputeResolutionPreset[] = [
  {
    id: "customer_compensate",
    title: "Customer favoured",
    jobOutcome: "cancelled",
    defaultEnforcement: "none",
    summaryTag: "Customer favoured · Cancel",
  },
  {
    id: "customer_ban_pro",
    title: "Customer favoured + ban pro",
    jobOutcome: "cancelled",
    defaultEnforcement: "ban_pro_account",
    requiresPro: true,
    summaryTag: "Customer favoured · Ban pro",
  },
  {
    id: "pro_completed",
    title: "Professional favoured",
    jobOutcome: "completed",
    defaultEnforcement: "none",
    summaryTag: "Pro favoured · Complete",
  },
  {
    id: "pro_ban_customer",
    title: "Pro favoured + ban customer",
    jobOutcome: "completed",
    defaultEnforcement: "ban_customer_account",
    summaryTag: "Pro favoured · Ban customer",
  },
  {
    id: "mutual_cancel",
    title: "Mutual cancel",
    jobOutcome: "cancelled",
    defaultEnforcement: "none",
    summaryTag: "Mutual cancel",
  },
  {
    id: "mutual_completed",
    title: "Mutual complete",
    jobOutcome: "completed",
    defaultEnforcement: "none",
    summaryTag: "Mutual complete",
  },
];

const ENFORCEMENT_LABELS: Record<DisputeEnforcementAction, string> = {
  none: "No suspension",
  suspend_pro_profile: "Pro profile suspended",
  ban_pro_account: "Pro account banned",
  ban_customer_account: "Customer account banned",
};

function buildResolutionPrefix(
  preset: DisputeResolutionPreset,
  enforcement: DisputeEnforcementAction,
  voucherAmount: number | null,
  banDuration: BanDurationKey
): string {
  const parts: string[] = [preset.summaryTag];
  if (voucherAmount !== null && voucherAmount > 0) {
    parts.push(`Voucher: PKR ${voucherAmount.toLocaleString()}`);
  }
  if (enforcement !== "none") {
    const isAccountBan =
      enforcement === "ban_pro_account" ||
      enforcement === "ban_customer_account";
    const enforcementText = isAccountBan
      ? `${ENFORCEMENT_LABELS[enforcement]} (${getBanDurationOption(banDuration).shortLabel})`
      : ENFORCEMENT_LABELS[enforcement];
    parts.push(enforcementText);
  }
  return `[Ruling: ${parts.join(" | ")}] `;
}

export default function AdminDisputeDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { toast } = useToast();
  const { refreshOpenDisputes } = useAdminViewer();

  const [job, setJob] = useState<AdminJobRow | null>(null);
  const [offers, setOffers] = useState<AdminOfferRow[]>([]);
  const [events, setEvents] = useState<AdminJobEventRow[]>([]);
  const [messages, setMessages] = useState<AdminChatMessageRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const [presetId, setPresetId] =
    useState<DisputeResolutionPresetId>("customer_compensate");
  const [enforcement, setEnforcement] =
    useState<DisputeEnforcementAction>("none");
  const [banDuration, setBanDuration] = useState<BanDurationKey>("1d");
  const [voucherPkr, setVoucherPkr] = useState("");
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

  const selectedPreset =
    DISPUTE_RESOLUTION_PRESETS.find((p) => p.id === presetId) ??
    DISPUTE_RESOLUTION_PRESETS[0];
  const hasAssignedPro = Boolean(job?.assigned_professional_id);

  const parsedVoucherPreview =
    voucherPkr.trim() !== "" &&
    Number.isFinite(Number(voucherPkr)) &&
    Number(voucherPkr) >= 0
      ? Math.round(Number(voucherPkr))
      : null;

  const isAccountBan =
    enforcement === "ban_pro_account" ||
    enforcement === "ban_customer_account";
  const selectedBanOption = getBanDurationOption(banDuration);

  const previewPrefix = buildResolutionPrefix(
    selectedPreset,
    enforcement,
    parsedVoucherPreview,
    banDuration
  );
  const maxNoteChars = Math.max(50, 500 - previewPrefix.length);

  function handleSelectPreset(preset: DisputeResolutionPreset) {
    if (preset.requiresPro && !hasAssignedPro) return;
    setPresetId(preset.id);
    if (
      (preset.defaultEnforcement === "suspend_pro_profile" ||
        preset.defaultEnforcement === "ban_pro_account") &&
      !hasAssignedPro
    ) {
      setEnforcement("none");
    } else {
      setEnforcement(preset.defaultEnforcement);
    }
    setResolveError(null);
  }

  async function handleConfirmResolve() {
    if (!job) return;
    const rawVoucher = voucherPkr.trim();
    let voucherAmount: number | null = null;
    if (rawVoucher !== "") {
      const numeric = Number(rawVoucher);
      if (!Number.isFinite(numeric) || numeric < 0 || numeric > 500000) {
        setResolveError("Voucher amount must be between 0 and 500,000 PKR.");
        return;
      }
      voucherAmount = Math.round(numeric);
    }

    const trimmed = note.trim();
    if (trimmed.length < 10) {
      setResolveError("Resolution note must be at least 10 characters.");
      return;
    }

    const prefix = buildResolutionPrefix(
      selectedPreset,
      enforcement,
      voucherAmount,
      banDuration
    );
    const formattedNote = `${prefix}${trimmed}`;
    if (formattedNote.length > 500) {
      setResolveError(
        `Note too long (${formattedNote.length}/500 characters).`
      );
      return;
    }

    if (
      (enforcement === "suspend_pro_profile" ||
        enforcement === "ban_pro_account") &&
      !job.assigned_professional_id
    ) {
      setResolveError("No assigned professional to apply suspension or ban to.");
      return;
    }

    const suspendedUntilIso = isAccountBan
      ? computeSuspendedUntilIso(banDuration)
      : null;

    setResolving(true);
    setResolveError(null);
    try {
      const res = await resolveDisputedJob(
        jobId,
        selectedPreset.jobOutcome,
        formattedNote
      );

      const supabase = createClient();
      const followUpErrors: string[] = [];
      let issuedCode: string | null = null;

      if (voucherAmount !== null && voucherAmount > 0) {
        try {
          const voucher = await issueCustomerVoucherRpc(supabase, {
            customerId: job.customer_id,
            amountPkr: voucherAmount,
            sourceJobId: job.id,
            reason: `Dispute resolution for "${job.title}"`,
          });
          issuedCode = voucher.code;
        } catch (vErr) {
          followUpErrors.push(
            `Voucher failed: ${vErr instanceof Error ? vErr.message : "unknown error"}`
          );
        }
      }

      if (enforcement !== "none") {
        const durationTag = isAccountBan ? ` (${selectedBanOption.label})` : "";
        const enforcementReason = `Dispute resolution${durationTag} for "${job.title}": ${trimmed}`.slice(
          0,
          420
        );
        try {
          if (
            enforcement === "suspend_pro_profile" &&
            job.assigned_professional_id
          ) {
            await reviewProfessionalApplicationRpc(
              supabase,
              job.assigned_professional_id,
              "suspended",
              enforcementReason
            );
          } else if (
            enforcement === "ban_pro_account" &&
            job.assigned_professional_id
          ) {
            await setUserSuspendedRpc(
              supabase,
              job.assigned_professional_id,
              true,
              enforcementReason,
              suspendedUntilIso
            );
            if (banDuration === "permanent") {
              try {
                await reviewProfessionalApplicationRpc(
                  supabase,
                  job.assigned_professional_id,
                  "suspended",
                  enforcementReason
                );
              } catch {
                // Best-effort profile suspension if already suspended or unavailable
              }
            }
          } else if (enforcement === "ban_customer_account") {
            await setUserSuspendedRpc(
              supabase,
              job.customer_id,
              true,
              enforcementReason,
              suspendedUntilIso
            );
          }
        } catch (enfErr) {
          followUpErrors.push(
            `Enforcement failed: ${enfErr instanceof Error ? enfErr.message : "unknown error"}`
          );
        }
      }

      refreshOpenDisputes();
      setResolveModalOpen(false);
      await loadDispute();

      if (followUpErrors.length > 0) {
        toast({
          title: "Dispute resolved with warnings",
          description: `Job moved to ${res.newStatus}. ${followUpErrors.join(" · ")}`,
          tone: "error",
        });
      } else {
        const summaryParts = [
          `${res.previousStatus} → ${res.newStatus}`,
          issuedCode && voucherAmount
            ? `Voucher ${issuedCode} (PKR ${voucherAmount.toLocaleString()}) issued`
            : null,
          enforcement !== "none"
            ? isAccountBan
              ? `${ENFORCEMENT_LABELS[enforcement]} (${selectedBanOption.shortLabel})`
              : ENFORCEMENT_LABELS[enforcement]
            : null,
        ].filter(Boolean);
        toast({
          title: "Dispute resolved",
          description: summaryParts.join(" · "),
          tone: "success",
        });
      }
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
                  setPresetId("customer_compensate");
                  setEnforcement("none");
                  setBanDuration("1d");
                  setVoucherPkr("");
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
        maxWidth="lg"
        title="Resolve dispute"
        onClose={() => setResolveModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={resolving}
              onClick={() => setResolveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant={enforcement !== "none" ? "destructive" : "primary"}
              loading={resolving}
              onClick={() => void handleConfirmResolve()}
            >
              {resolving ? "Resolving..." : "Confirm"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {DISPUTE_RESOLUTION_PRESETS.map((preset) => {
              const selected = preset.id === presetId;
              const disabled = Boolean(preset.requiresPro && !hasAssignedPro);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => handleSelectPreset(preset)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                    selected
                      ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 ring-1 ring-[var(--primary)]/20"
                      : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]",
                    disabled && "cursor-not-allowed opacity-50"
                  )}
                >
                  <span className="text-[13px] font-semibold text-[var(--text)]">
                    {preset.title}
                  </span>
                  <StatusChip
                    status={
                      preset.jobOutcome === "completed"
                        ? "Completed"
                        : "Cancelled"
                    }
                  />
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Account action">
              {({ id, describedBy }) => (
                <Select
                  id={id}
                  aria-describedby={describedBy}
                  value={enforcement}
                  onChange={(e) =>
                    setEnforcement(e.target.value as DisputeEnforcementAction)
                  }
                >
                  <option value="none">None</option>
                  <option value="suspend_pro_profile" disabled={!hasAssignedPro}>
                    Suspend pro profile
                  </option>
                  <option value="ban_pro_account" disabled={!hasAssignedPro}>
                    Ban pro account
                  </option>
                  <option value="ban_customer_account">
                    Ban customer account
                  </option>
                </Select>
              )}
            </FormField>

            <FormField label="Customer voucher (PKR)">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="number"
                  min={0}
                  max={500000}
                  step={1}
                  value={voucherPkr}
                  onChange={(e) => setVoucherPkr(e.target.value)}
                  placeholder="e.g. 500"
                />
              )}
            </FormField>
          </div>

          {isAccountBan && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-muted)]">
                Ban duration
              </p>
              <div
                role="group"
                aria-label="Ban duration"
                className="grid grid-cols-3 gap-2 sm:grid-cols-6"
              >
                {BAN_DURATION_OPTIONS.map((opt) => {
                  const active = banDuration === opt.key;
                  const isPerm = opt.key === "permanent";
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBanDuration(opt.key)}
                      className={cn(
                        "min-h-[34px] rounded-[var(--radius-control)] border px-2 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                        active
                          ? isPerm
                            ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger-fg-hover)] ring-1 ring-[var(--danger)]/25"
                            : "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] ring-1 ring-[var(--primary)]/20"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
                      )}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {enforcement !== "none" && (
            <InlineAlert tone="danger">
              <span className="inline-flex items-center gap-2 text-xs font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {enforcement === "suspend_pro_profile" && (
                    <>
                      Will suspend{" "}
                      <strong>
                        {job.assigned_professional_name || "professional"}
                      </strong>
                      &apos;s profile.
                    </>
                  )}
                  {enforcement === "ban_pro_account" && (
                    <>
                      Will ban{" "}
                      <strong>
                        {job.assigned_professional_name || "professional"}
                      </strong>{" "}
                      {banDuration === "permanent"
                        ? "permanently."
                        : `for ${selectedBanOption.label}.`}
                    </>
                  )}
                  {enforcement === "ban_customer_account" && (
                    <>
                      Will ban <strong>{job.customer_name}</strong>{" "}
                      {banDuration === "permanent"
                        ? "permanently."
                        : `for ${selectedBanOption.label}.`}
                    </>
                  )}
                </span>
              </span>
            </InlineAlert>
          )}

          <FormField
            label="Resolution note"
            rightSlot={
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                {note.trim().length}/{maxNoteChars}
              </span>
            }
            required
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                maxLength={maxNoteChars}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Brief reason for this ruling..."
              />
            )}
          </FormField>

          {resolveError && <InlineAlert tone="danger">{resolveError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
