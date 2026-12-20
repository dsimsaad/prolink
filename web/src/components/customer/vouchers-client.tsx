"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Ticket } from "lucide-react";
import { formatKarachiDate, formatPkr } from "@/lib/customer/format";
import {
  getEffectiveVoucherStatus,
  type CustomerVoucher,
} from "@/lib/customer/vouchers";
import { cn } from "@/components/ui/cn";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineAlert } from "@/components/ui/inline-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { PageHeader } from "@/components/shell/page-header";
import { useToast } from "@/components/ui/toast";

type VoucherFilter = "active" | "redeemed" | "all";

export function VouchersClient({
  initialVouchers,
  dbReady,
}: {
  initialVouchers: CustomerVoucher[];
  dbReady: boolean;
}) {
  const { toast } = useToast();
  const [filter, setFilter] = useState<VoucherFilter>("active");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enriched = useMemo(
    () =>
      initialVouchers.map((v) => ({
        ...v,
        effectiveStatus: getEffectiveVoucherStatus(v),
      })),
    [initialVouchers]
  );

  const stats = useMemo(() => {
    let availableBalance = 0;
    let availableCount = 0;
    let redeemedCount = 0;
    for (const v of enriched) {
      if (v.effectiveStatus === "active") {
        availableBalance += v.amount_pkr;
        availableCount += 1;
      } else if (v.effectiveStatus === "redeemed") {
        redeemedCount += 1;
      }
    }
    return { availableBalance, availableCount, redeemedCount };
  }, [enriched]);

  const filtered = useMemo(() => {
    if (filter === "all") return enriched;
    return enriched.filter((v) => v.effectiveStatus === filter);
  }, [enriched, filter]);

  async function handleCopyCode(voucher: CustomerVoucher) {
    try {
      await navigator.clipboard.writeText(voucher.code);
      setCopiedId(voucher.id);
      toast({
        title: "Code copied",
        description: voucher.code,
        tone: "success",
      });
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === voucher.id ? null : prev));
      }, 1800);
    } catch {
      toast({
        title: "Copy failed",
        description: voucher.code,
        tone: "error",
      });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vouchers"
        primaryAction={{
          label: "Browse professionals",
          href: "/dashboard/professionals",
        }}
      />

      {!dbReady && (
        <InlineAlert tone="info">
          Run migration <code>046_customer_vouchers.sql</code> in Supabase to
          enable customer vouchers.
        </InlineAlert>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="px-4 py-3.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Available balance
          </p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--brand-deep)]">
            {formatPkr(stats.availableBalance)}
          </p>
        </Card>
        <Card className="px-4 py-3.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Available
          </p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--text)]">
            {stats.availableCount}
          </p>
        </Card>
        <Card className="px-4 py-3.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Used</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--text)]">
            {stats.redeemedCount}
          </p>
        </Card>
      </div>

      {/* Filter pills */}
      <div
        role="group"
        aria-label="Filter vouchers"
        className="inline-flex w-fit items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
      >
        {(
          [
            { key: "active", label: `Available (${stats.availableCount})` },
            { key: "redeemed", label: `Used (${stats.redeemedCount})` },
            { key: "all", label: `All (${enriched.length})` },
          ] as const
        ).map((opt) => {
          const active = filter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(opt.key)}
              className={cn(
                "min-h-[32px] rounded-full px-3.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                active
                  ? "bg-[var(--surface)] font-semibold text-[var(--primary)] shadow-xs"
                  : "font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Ticket className="h-6 w-6" aria-hidden="true" />}
            title={
              filter === "active"
                ? "No available vouchers"
                : filter === "redeemed"
                  ? "No used vouchers"
                  : "No vouchers yet"
            }
            description={
              filter === "active"
                ? "Vouchers awarded to your account will appear here and can be applied when accepting an offer."
                : "No vouchers match this filter."
            }
            action={
              filter === "active" ? (
                <ButtonLink href="/dashboard/jobs" variant="secondary" size="sm">
                  View my jobs
                </ButtonLink>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((voucher) => {
            const isAvailable = voucher.effectiveStatus === "active";
            const isRedeemed = voucher.effectiveStatus === "redeemed";
            const copied = copiedId === voucher.id;

            return (
              <Card
                key={voucher.id}
                className={cn(
                  "flex flex-col justify-between gap-4 p-5",
                  !isAvailable && "opacity-80"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                        isAvailable
                          ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                          : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                      )}
                    >
                      <Ticket className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xl font-bold tabular-nums text-[var(--text)]">
                        {formatPkr(voucher.amount_pkr)}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <code className="rounded bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--text)]">
                          {voucher.code}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(voucher)}
                          aria-label={`Copy voucher code ${voucher.code}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <StatusChip
                    status={
                      isAvailable
                        ? "active"
                        : isRedeemed
                          ? "Completed"
                          : "Expired"
                    }
                    label={
                      isAvailable
                        ? "Available"
                        : isRedeemed
                          ? "Used"
                          : "Expired"
                    }
                  />
                </div>

                {voucher.reason && (
                  <p className="text-sm leading-snug text-[var(--text-muted)]">
                    {voucher.reason}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="text-xs tabular-nums text-[var(--text-muted)]">
                    {isRedeemed && voucher.redeemed_at
                      ? `Used ${formatKarachiDate(voucher.redeemed_at)}`
                      : voucher.expires_at
                        ? `Expires ${formatKarachiDate(voucher.expires_at)}`
                        : `Issued ${formatKarachiDate(voucher.created_at)}`}
                  </span>

                  {isAvailable && (
                    <ButtonLink href="/dashboard/jobs" size="sm" variant="soft">
                      Use on a job
                    </ButtonLink>
                  )}
                  {isRedeemed && voucher.redeemed_job_id && (
                    <ButtonLink
                      href={`/dashboard/jobs/${encodeURIComponent(voucher.redeemed_job_id)}`}
                      size="sm"
                      variant="secondary"
                    >
                      View job
                    </ButtonLink>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
