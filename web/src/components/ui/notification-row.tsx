"use client";

import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { formatKarachiDateTime, formatPkr } from "@/lib/customer/format";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import { cn } from "@/components/ui/cn";
import { Button, ButtonLink } from "@/components/ui/button";

export function formatNotificationContent(
  item: CustomerNotificationItem,
  mode: "customer" | "professional"
): {
  title: string;
  body: string;
  href: string | null;
  ctaLabel: string;
} {
  const payload = item.payload ?? {};
  const rawJobId =
    typeof payload.job_id === "string"
      ? payload.job_id
      : typeof payload.jobId === "string"
        ? payload.jobId
        : null;
  const jobTitle =
    typeof payload.title === "string" && payload.title.trim().length > 0
      ? payload.title.trim()
      : "your job";
  const statusText =
    typeof payload.status === "string" && payload.status.trim().length > 0
      ? payload.status.trim()
      : null;
  const priceVal =
    typeof payload.price === "number"
      ? payload.price
      : typeof payload.price === "string" && !Number.isNaN(Number(payload.price))
        ? Number(payload.price)
        : null;
  const ratingVal =
    typeof payload.rating === "number"
      ? payload.rating
      : typeof payload.rating === "string" && !Number.isNaN(Number(payload.rating))
        ? Number(payload.rating)
        : null;

  const customerJobHref = rawJobId ? `/dashboard/jobs/${rawJobId}` : null;
  const proJobHref = rawJobId ? `/pro/jobs/${rawJobId}` : null;
  const proOpportunityHref = rawJobId ? `/pro/opportunities/${rawJobId}` : null;

  switch (item.type) {
    case "direct_job_request":
      return {
        title: "Direct job request received",
        body: `A customer sent a direct job request to you: "${jobTitle}".`,
        href: mode === "professional" ? proOpportunityHref : customerJobHref,
        ctaLabel: mode === "professional" ? "Review request" : "Open job",
      };
    case "new_job_match":
      return {
        title: "New matching job posted",
        body: `A new job matching your trade and area was posted: "${jobTitle}".`,
        href: mode === "professional" ? proOpportunityHref : customerJobHref,
        ctaLabel: mode === "professional" ? "View opportunity" : "Open job",
      };
    case "offer_received":
      return {
        title: "New offer received",
        body:
          priceVal !== null
            ? `A professional sent a quote of ${formatPkr(priceVal)} for "${jobTitle}".`
            : `You received a new offer from a professional for "${jobTitle}".`,
        href: customerJobHref,
        ctaLabel: "Open job",
      };
    case "offer_accepted":
      return {
        title: "Offer accepted",
        body:
          mode === "professional"
            ? `Your offer for "${jobTitle}" was accepted. Customer contact details are now available.`
            : `Offer accepted for "${jobTitle}". Contact details are now available on the job page.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    case "offer_rejected":
      return {
        title: "Offer declined",
        body: `The customer selected another professional for "${jobTitle}".`,
        href: mode === "professional" ? "/pro/offers?tab=rejected" : customerJobHref,
        ctaLabel: mode === "professional" ? "View offers" : "Open job",
      };
    case "job_started":
      return {
        title: "Work started",
        body: `Work has started on "${jobTitle}".`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    case "work_marked_done":
      return {
        title: "Work marked as done",
        body:
          mode === "professional"
            ? `You marked "${jobTitle}" as done. Waiting for customer confirmation.`
            : `Your professional marked "${jobTitle}" as done. Please confirm if you are satisfied.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    case "job_status_changed":
      return {
        title: "Job status updated",
        body: statusText
          ? `"${jobTitle}" moved to status: ${statusText}.`
          : `The status of "${jobTitle}" was updated.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    case "review_received":
      return {
        title: "New customer review received",
        body:
          ratingVal !== null
            ? `You received a ${ratingVal}-star review for "${jobTitle}".`
            : `A customer left a review for "${jobTitle}".`,
        href: mode === "professional" ? "/pro/reviews" : customerJobHref,
        ctaLabel: mode === "professional" ? "View reviews" : "Open job",
      };
    case "professional_application_reviewed":
    case "application_reviewed":
      return {
        title: "Professional application update",
        body:
          typeof payload.note === "string" && payload.note.trim().length > 0
            ? `Your professional application status changed (${String(payload.decision ?? "updated")}): ${payload.note}`
            : "Your professional application status was updated.",
        href: mode === "professional" ? "/pro/profile" : null,
        ctaLabel: "View profile",
      };
    default:
      return {
        title: "Account notification",
        body:
          jobTitle !== "your job"
            ? `Update regarding "${jobTitle}".`
            : "You have a new update on your ProLink account.",
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
  }
}

export function NotificationRow({
  item,
  mode,
  compact = false,
  busy = false,
  onMarkRead,
  onNavigate,
}: {
  item: CustomerNotificationItem;
  mode: "customer" | "professional";
  compact?: boolean;
  busy?: boolean;
  onMarkRead?: (id: string) => void;
  onNavigate?: () => void;
}) {
  const isUnread = !item.read_at;
  const formatted = formatNotificationContent(item, mode);

  if (compact) {
    return (
      <div
        className={cn(
          "flex items-start gap-2.5 px-3 py-2.5 text-sm transition-colors duration-150",
          isUnread ? "bg-[var(--primary-soft)]/50" : "hover:bg-[var(--surface-muted)]"
        )}
      >
        <span
          className={cn(
            "mt-1.5 h-2 w-2 shrink-0 rounded-full",
            isUnread ? "bg-[var(--primary)]" : "bg-transparent"
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          {formatted.href ? (
            <Link
              href={formatted.href}
              onClick={() => {
                if (isUnread) onMarkRead?.(item.id);
                onNavigate?.();
              }}
              className="block font-medium text-[var(--text)] hover:text-[var(--primary)]"
            >
              {formatted.title}
            </Link>
          ) : (
            <p className="font-medium text-[var(--text)]">{formatted.title}</p>
          )}
          <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-muted)]">
            {formatted.body}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-[var(--text-muted)]">
            {formatKarachiDateTime(item.created_at)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <article
      className={cn(
        "flex flex-col justify-between gap-3 px-4 py-4 sm:flex-row sm:items-start",
        isUnread ? "bg-[var(--primary-soft)]/40" : ""
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          {isUnread && (
            <span
              aria-label="Unread"
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]"
            />
          )}
          <h2 className="text-sm font-semibold text-[var(--text)]">
            {formatted.title}
          </h2>
        </div>
        <p className="text-sm text-[var(--text-muted)]">{formatted.body}</p>
        <p className="text-xs tabular-nums text-[var(--text-muted)]">
          {formatKarachiDateTime(item.created_at)}
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {formatted.href && (
          <ButtonLink
            href={formatted.href}
            variant="secondary"
            size="sm"
            icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {formatted.ctaLabel}
          </ButtonLink>
        )}

        {isUnread && onMarkRead && (
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => onMarkRead(item.id)}
            icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Mark read
          </Button>
        )}
      </div>
    </article>
  );
}
