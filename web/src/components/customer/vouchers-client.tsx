"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  BadgePercent,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Search,
  Ticket,
  X,
} from "lucide-react";
import { formatPkr } from "@/lib/customer/format";
import type {
  CustomerVoucher,
  CustomerVoucherStatus,
} from "@/lib/customer/vouchers";
import { useLanguage, type Language } from "@/lib/i18n/LanguageContext";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineAlert } from "@/components/ui/inline-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

type VoucherFilter = "active" | "redeemed" | "expired" | "all";

const DATE_FORMATTERS: Record<Language, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
  }),
  ur: new Intl.DateTimeFormat("ur-PK", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
  }),
};

function formatLocalizedDate(
  iso: string | null | undefined,
  lang: Language
): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return DATE_FORMATTERS[lang].format(parsed);
}

function getEffectiveStatusAt(
  voucher: CustomerVoucher,
  referenceMs: number
): CustomerVoucherStatus {
  if (voucher.status === "redeemed") return "redeemed";
  if (voucher.status !== "active") return "expired";
  if (!voucher.expires_at) return "active";
  const expiresMs = Date.parse(voucher.expires_at);
  if (Number.isNaN(expiresMs)) return "active";
  return expiresMs > referenceMs ? "active" : "expired";
}

function daysUntilExpiry(
  expiresAt: string | null | undefined,
  referenceMs: number
): number | null {
  if (!expiresAt) return null;
  const expiresMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresMs)) return null;
  const diffMs = expiresMs - referenceMs;
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / 86_400_000);
}

export function VouchersClient({
  initialVouchers,
  dbReady,
  renderedAtIso,
}: {
  initialVouchers: CustomerVoucher[];
  dbReady: boolean;
  renderedAtIso: string;
}) {
  const { t, lang } = useLanguage();
  const { toast } = useToast();
  const [filter, setFilter] = useState<VoucherFilter>("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const referenceMs = useMemo(() => {
    const parsed = Date.parse(renderedAtIso);
    return Number.isNaN(parsed) ? 0 : parsed;
  }, [renderedAtIso]);

  const enriched = useMemo(
    () =>
      initialVouchers.map((v) => {
        const effectiveStatus = getEffectiveStatusAt(v, referenceMs);
        const daysLeft =
          effectiveStatus === "active"
            ? daysUntilExpiry(v.expires_at, referenceMs)
            : null;
        return {
          ...v,
          effectiveStatus,
          daysLeft,
        };
      }),
    [initialVouchers, referenceMs]
  );

  const stats = useMemo(() => {
    let availableBalance = 0;
    let availableCount = 0;
    let redeemedCount = 0;
    let redeemedTotal = 0;
    let expiredCount = 0;
    for (const v of enriched) {
      if (v.effectiveStatus === "active") {
        availableBalance += v.amount_pkr;
        availableCount += 1;
      } else if (v.effectiveStatus === "redeemed") {
        redeemedCount += 1;
        redeemedTotal += v.amount_pkr;
      } else {
        expiredCount += 1;
      }
    }
    return {
      availableBalance,
      availableCount,
      redeemedCount,
      redeemedTotal,
      expiredCount,
    };
  }, [enriched]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = useMemo(() => {
    return enriched.filter((v) => {
      if (filter !== "all" && v.effectiveStatus !== filter) return false;
      if (!normalizedQuery) return true;
      const inCode = v.code.toLowerCase().includes(normalizedQuery);
      const inReason = (v.reason ?? "").toLowerCase().includes(normalizedQuery);
      return inCode || inReason;
    });
  }, [enriched, filter, normalizedQuery]);

  async function handleCopyCode(voucher: CustomerVoucher) {
    try {
      await navigator.clipboard.writeText(voucher.code);
      setCopiedId(voucher.id);
      toast({
        title: t("vouchers.toastCopied"),
        description: voucher.code,
        tone: "success",
      });
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === voucher.id ? null : prev));
      }, 1800);
    } catch {
      toast({
        title: t("vouchers.toastCopyFailed"),
        description: voucher.code,
        tone: "error",
      });
    }
  }

  const filterOptions: Array<{
    key: VoucherFilter;
    label: string;
    count: number;
  }> = [
    {
      key: "active",
      label: t("vouchers.filterAvailable"),
      count: stats.availableCount,
    },
    {
      key: "redeemed",
      label: t("vouchers.filterUsed"),
      count: stats.redeemedCount,
    },
    {
      key: "expired",
      label: t("vouchers.filterExpired"),
      count: stats.expiredCount,
    },
    {
      key: "all",
      label: t("vouchers.filterAll"),
      count: enriched.length,
    },
  ];

  const isSearching = normalizedQuery.length > 0;
  const heroCtaHref =
    stats.availableCount > 0 ? "/dashboard/jobs" : "/dashboard/jobs/new";
  const heroCtaLabel =
    stats.availableCount > 0
      ? t("vouchers.useOnJob")
      : t("vouchers.postJob");

  const emptyTitle = isSearching
    ? t("vouchers.emptySearchTitle")
    : filter === "active"
      ? t("vouchers.emptyAvailableTitle")
      : filter === "redeemed"
        ? t("vouchers.emptyUsedTitle")
        : filter === "expired"
          ? t("vouchers.emptyExpiredTitle")
          : t("vouchers.emptyAllTitle");

  const emptyDescription = isSearching
    ? t("vouchers.emptyFilterDesc")
    : filter === "active"
      ? t("vouchers.emptyAvailableDesc")
      : t("vouchers.emptyFilterDesc");

  const steps = [
    {
      key: "earn",
      icon: Ticket,
      iconClass: "bg-[var(--brand-soft)] text-[var(--brand)]",
      title: t("vouchers.step1Title"),
      description: t("vouchers.step1Desc"),
    },
    {
      key: "apply",
      icon: CheckCircle2,
      iconClass: "bg-[var(--accent-soft)] text-[var(--accent-ink)]",
      title: t("vouchers.step2Title"),
      description: t("vouchers.step2Desc"),
    },
    {
      key: "save",
      icon: BadgePercent,
      iconClass: "bg-[var(--success-soft)] text-[var(--success)]",
      title: t("vouchers.step3Title"),
      description: t("vouchers.step3Desc"),
    },
  ];

  return (
    <div className="space-y-6 pb-8">
      <PageHeader title={t("vouchers.title")} />

      {!dbReady && (
        <InlineAlert tone="info">{t("vouchers.dbNotice")}</InlineAlert>
      )}

      {/* Digital Voucher Wallet Hero */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[var(--brand-deep)] via-[var(--brand)] to-[var(--brand-highlight)] p-5 text-[var(--on-dark)] shadow-[var(--shadow-card-hover)] sm:p-7">
        {/* Decorative ambient glow shapes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-16 -top-16 h-60 w-60 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 start-1/3 h-52 w-52 rounded-full bg-[var(--accent)]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 end-8 hidden h-28 w-28 rotate-12 rounded-3xl border border-white/10 bg-white/5 lg:flex lg:items-center lg:justify-center"
        >
          <Ticket className="h-12 w-12 text-white/25" />
        </div>

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-[var(--on-dark-muted)] sm:text-sm">
                {t("vouchers.availableBalance")}
              </p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-white sm:text-4xl lg:text-[42px]">
                {formatPkr(stats.availableBalance)}
              </p>
              <p className="mt-1.5 text-sm text-[var(--on-dark-muted)]">
                {stats.availableCount === 0
                  ? t("vouchers.noneReadyHint")
                  : stats.availableCount === 1
                    ? t("vouchers.readySingular")
                    : t("vouchers.readyPlural", { count: stats.availableCount })}
              </p>
            </div>

            <div className="pt-1">
              <Link
                href={heroCtaHref}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[var(--brand-deep)] shadow-sm transition-all duration-150 hover:bg-[var(--surface-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98]"
              >
                <span>{heroCtaLabel}</span>
                <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:max-w-md lg:w-[340px] lg:shrink-0">
            <div className="rounded-2xl border border-white/15 bg-white/12 p-4 backdrop-blur-sm">
              <p className="text-xs font-medium text-[var(--on-dark-muted)]">
                {t("vouchers.statReady")}
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-white">
                {stats.availableCount}
              </p>
              <p className="mt-1 text-[11px] font-medium text-white/80">
                {t("vouchers.statusAvailable")}
              </p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/12 p-4 backdrop-blur-sm">
              <p className="text-xs font-medium text-[var(--on-dark-muted)]">
                {t("vouchers.statSaved")}
              </p>
              <p className="mt-1.5 truncate text-xl font-bold tabular-nums text-white sm:text-2xl">
                {formatPkr(stats.redeemedTotal)}
              </p>
              <p className="mt-1 text-[11px] font-medium tabular-nums text-white/80">
                {t("vouchers.statRedeemedCount", { count: stats.redeemedCount })}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Compact 3-Step How Vouchers Work Strip */}
      <section
        aria-label={t("vouchers.howTitle")}
        className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {steps.map((step, index) => {
            const StepIcon = step.icon;
            return (
              <div
                key={step.key}
                className={cn(
                  "flex items-start gap-3",
                  index > 0 &&
                    "border-t border-[var(--border)] pt-4 md:border-s md:border-t-0 md:ps-5 md:pt-0"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    step.iconClass
                  )}
                >
                  <StepIcon className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text)]">
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                    {step.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label={t("vouchers.filterAria")}
          className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-1"
        >
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(opt.key)}
                className={cn(
                  "inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                  active
                    ? "bg-[var(--surface)] font-semibold text-[var(--primary)] shadow-xs"
                    : "font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                )}
              >
                <span>{opt.label}</span>
                <span
                  className={cn(
                    "inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                    active
                      ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                      : "bg-[var(--surface)]/70 text-[var(--text-muted)]"
                  )}
                >
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        {enriched.length > 0 && (
          <div className="relative w-full sm:w-64 lg:w-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("vouchers.searchPlaceholder")}
              aria-label={t("vouchers.searchPlaceholder")}
              className="h-10 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] pe-9 ps-10 text-sm text-[var(--text)] placeholder:text-[var(--text-placeholder)] transition-colors focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("vouchers.clearSearch")}
                className="absolute end-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Voucher Cards Grid / Empty State */}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Ticket className="h-6 w-6" aria-hidden="true" />}
            title={emptyTitle}
            description={emptyDescription}
            action={
              isSearching ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSearchQuery("")}
                >
                  {t("vouchers.clearSearch")}
                </Button>
              ) : filter !== "all" && enriched.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilter("all")}
                >
                  {t("vouchers.showAll")}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((voucher) => {
            const isAvailable = voucher.effectiveStatus === "active";
            const isRedeemed = voucher.effectiveStatus === "redeemed";
            const copied = copiedId === voucher.id;
            const expiringSoon =
              isAvailable && voucher.daysLeft !== null && voucher.daysLeft <= 7;

            const statusChipValue = isAvailable
              ? "active"
              : isRedeemed
                ? "Completed"
                : "Expired";
            const statusLabel = isAvailable
              ? t("vouchers.statusAvailable")
              : isRedeemed
                ? t("vouchers.statusUsed")
                : t("vouchers.statusExpired");

            const dateLabel =
              isRedeemed && voucher.redeemed_at
                ? t("vouchers.usedOn", {
                    date: formatLocalizedDate(voucher.redeemed_at, lang),
                  })
                : voucher.expires_at
                  ? isAvailable
                    ? t("vouchers.validUntil", {
                        date: formatLocalizedDate(voucher.expires_at, lang),
                      })
                    : t("vouchers.expiredOn", {
                        date: formatLocalizedDate(voucher.expires_at, lang),
                      })
                  : t("vouchers.issuedOn", {
                      date: formatLocalizedDate(voucher.created_at, lang),
                    });

            return (
              <article
                key={voucher.id}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-[20px] border bg-[var(--surface)] shadow-[0_8px_24px_-12px_color-mix(in_srgb,_var(--ink)_10%,_transparent)] transition-all duration-200",
                  isAvailable
                    ? "border-[var(--brand-soft-border)] hover:-translate-y-0.5 hover:border-[var(--brand-highlight)] hover:shadow-[var(--shadow-card-hover)]"
                    : "border-[var(--border)] opacity-85"
                )}
              >
                {/* Top accent bar */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-full",
                    isAvailable
                      ? "bg-gradient-to-r from-[var(--brand)] via-[var(--brand-highlight)] to-[var(--accent)]"
                      : isRedeemed
                        ? "bg-[var(--success)]/60"
                        : "bg-[var(--neutral)]/35"
                  )}
                />

                {/* Upper ticket body */}
                <div className="flex flex-1 flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
                          isAvailable
                            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                            : isRedeemed
                              ? "bg-[var(--success-soft)] text-[var(--success)]"
                              : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                        )}
                      >
                        <Ticket className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                          {t("vouchers.creditLabel")}
                        </p>
                        <p
                          className={cn(
                            "text-2xl font-extrabold tracking-tight tabular-nums sm:text-[28px]",
                            isAvailable
                              ? "text-[var(--brand-deep)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          {formatPkr(voucher.amount_pkr)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {expiringSoon && (
                        <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent-badge-fg)]">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {voucher.daysLeft === 0
                              ? t("vouchers.expiresToday")
                              : t("vouchers.expiresInDays", {
                                  days: voucher.daysLeft ?? 1,
                                })}
                          </span>
                        </span>
                      )}
                      <StatusChip status={statusChipValue} label={statusLabel} />
                    </div>
                  </div>

                  {voucher.reason && (
                    <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                      {voucher.reason}
                    </p>
                  )}

                  {/* Dashed voucher code box */}
                  <div
                    className={cn(
                      "mt-auto flex items-center justify-between gap-2 rounded-xl border border-dashed px-3.5 py-2.5",
                      isAvailable
                        ? "border-[var(--brand-soft-border)] bg-[var(--surface-tint)]"
                        : "border-[var(--border)] bg-[var(--surface-muted)]/70"
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium text-[var(--text-muted)]">
                        {t("vouchers.codeLabel")}
                      </p>
                      <code
                        dir="ltr"
                        className="block truncate font-mono text-sm font-bold tracking-wider text-[var(--text)]"
                      >
                        {voucher.code}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopyCode(voucher)}
                      aria-label={t("vouchers.copyAria", { code: voucher.code })}
                      className={cn(
                        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] active:scale-[0.97]",
                        copied
                          ? "border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--brand-soft-border)] hover:text-[var(--primary)]"
                      )}
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copied ? t("vouchers.copied") : t("vouchers.copy")}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Perforated ticket divider with side notches */}
                <div className="relative flex items-center" aria-hidden="true">
                  <span
                    className={cn(
                      "absolute -start-2.5 h-5 w-5 rounded-full border bg-[var(--bg)]",
                      isAvailable
                        ? "border-[var(--brand-soft-border)]"
                        : "border-[var(--border)]"
                    )}
                  />
                  <div className="mx-3 w-full border-t border-dashed border-[var(--border)]" />
                  <span
                    className={cn(
                      "absolute -end-2.5 h-5 w-5 rounded-full border bg-[var(--bg)]",
                      isAvailable
                        ? "border-[var(--brand-soft-border)]"
                        : "border-[var(--border)]"
                    )}
                  />
                </div>

                {/* Lower stub footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-muted)]/35 px-5 py-3.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-[var(--text-muted)]">
                    <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{dateLabel}</span>
                  </span>

                  {isAvailable && (
                    <ButtonLink
                      href="/dashboard/jobs"
                      size="sm"
                      variant="soft"
                    >
                      {t("vouchers.useOnJob")}
                    </ButtonLink>
                  )}
                  {isRedeemed && voucher.redeemed_job_id && (
                    <ButtonLink
                      href={`/dashboard/jobs/${encodeURIComponent(voucher.redeemed_job_id)}`}
                      size="sm"
                      variant="secondary"
                    >
                      {t("vouchers.viewJob")}
                    </ButtonLink>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
