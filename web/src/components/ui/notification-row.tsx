"use client";

import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { formatKarachiDateTime, formatPkr } from "@/lib/customer/format";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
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
  const noteText =
    typeof payload.note === "string" && payload.note.trim().length > 0
      ? payload.note.trim()
      : null;
  const reasonText =
    typeof payload.reason === "string" && payload.reason.trim().length > 0
      ? payload.reason.trim()
      : null;
  const decisionText =
    typeof payload.decision === "string" && payload.decision.trim().length > 0
      ? payload.decision.trim().toLowerCase()
      : null;
  const outcomeText =
    typeof payload.outcome === "string" && payload.outcome.trim().length > 0
      ? payload.outcome.trim().toLowerCase()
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
  const categoryName =
    typeof payload.category_name === "string" &&
    payload.category_name.trim().length > 0
      ? payload.category_name.trim()
      : null;
  const rawAreaName =
    typeof payload.area_name === "string" && payload.area_name.trim().length > 0
      ? payload.area_name.trim()
      : null;
  const areaName = rawAreaName ? formatAreaDisplayName(rawAreaName) : null;
  const messageText =
    typeof payload.message === "string" && payload.message.trim().length > 0
      ? payload.message.trim()
      : null;
  const professionalName =
    typeof payload.professional_name === "string" &&
    payload.professional_name.trim().length > 0
      ? payload.professional_name.trim()
      : null;
  const senderName =
    typeof payload.sender_name === "string" &&
    payload.sender_name.trim().length > 0
      ? payload.sender_name.trim()
      : null;
  const conversationId =
    typeof payload.conversation_id === "string" &&
    payload.conversation_id.trim().length > 0
      ? payload.conversation_id.trim()
      : null;

  const customerJobHref = rawJobId ? `/dashboard/jobs/${rawJobId}` : null;
  const proJobHref = rawJobId ? `/pro/jobs/${rawJobId}` : null;
  const proOpportunityHref = rawJobId ? `/pro/opportunities/${rawJobId}` : null;
  const chatHref = conversationId
    ? `${mode === "professional" ? "/pro/messages" : "/dashboard/messages"}/${encodeURIComponent(conversationId)}`
    : mode === "professional"
      ? "/pro/messages"
      : "/dashboard/messages";

  switch (item.type) {
    case "new_message":
      return {
        title: `New message from ${senderName ?? "participant"}`,
        body: "Open the conversation to read and reply.",
        href: chatHref,
        ctaLabel: "Open chat",
      };
    case "counter_offer":
      return {
        title: `Counter offer on ${jobTitle}`,
        body: "The customer proposed a new price on your offer.",
        href: proOpportunityHref ?? "/pro/offers",
        ctaLabel: "Review counter",
      };
    case "counter_offer_accepted":
      return {
        title: `Counter offer accepted on ${jobTitle}`,
        body: "The professional accepted your counter offer. The job is now assigned.",
        href: customerJobHref ?? "/dashboard/jobs",
        ctaLabel: "Open job",
      };
    case "counter_offer_declined":
      return {
        title: `Counter offer declined on ${jobTitle}`,
        body: "The professional declined your counter offer. Their original offer remains open.",
        href: customerJobHref ?? "/dashboard/jobs",
        ctaLabel: "View offers",
      };
    case "direct_job_request":
      return {
        title: "Direct job request received",
        body: `A customer sent a direct job request to you: "${jobTitle}".`,
        href: mode === "professional" ? proOpportunityHref : customerJobHref,
        ctaLabel: mode === "professional" ? "Review request" : "Open job",
      };
    case "new_job_match": {
      const isUrgent = payload.urgency === "urgent";
      const matchTitle = isUrgent ? "Urgent new opportunity" : "New opportunity";
      let matchBody: string;
      if (categoryName || areaName) {
        const scope = categoryName
          ? `${categoryName} opportunity`
          : "opportunity";
        const place = areaName ? ` in ${areaName}` : "";
        matchBody = `New ${scope}${place}: "${jobTitle}".`;
      } else {
        matchBody = `A new job opportunity matching your skills was posted: "${jobTitle}".`;
      }
      return {
        title: matchTitle,
        body: matchBody,
        href: mode === "professional" ? proOpportunityHref : customerJobHref,
        ctaLabel: mode === "professional" ? "View opportunity" : "Open job",
      };
    }
    case "offer_received":
      return {
        title: "New offer received",
        body:
          priceVal !== null
            ? `${professionalName ?? "A professional"} sent a quote of ${formatPkr(priceVal)} for "${jobTitle}".`
            : `You received a new quote from ${professionalName ?? "a professional"} for "${jobTitle}".`,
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
    case "application_reviewed": {
      const appTitle =
        decisionText === "approved"
          ? "Professional application approved"
          : decisionText === "rejected"
            ? "Professional application rejected"
            : decisionText === "suspended"
              ? "Professional access suspended"
              : "Professional application update";

      const appBody =
        decisionText === "approved"
          ? noteText
            ? `Your professional application was approved: ${noteText}`
            : "Your professional application was approved. You can now switch to the Work workspace and send offers."
          : decisionText === "rejected"
            ? noteText
              ? `Your professional application needs updates: ${noteText}`
              : "Your professional application was not approved. Review your application details and resubmit."
            : decisionText === "suspended"
              ? noteText
                ? `Your professional access was suspended: ${noteText}`
                : "Your professional access was suspended by an administrator."
              : noteText
                ? `Your professional application status changed (${decisionText ?? "updated"}): ${noteText}`
                : "Your professional application status was updated.";

      const appHref =
        decisionText === "approved"
          ? mode === "professional"
            ? "/pro/profile"
            : "/pro"
          : "/become-professional";

      return {
        title: appTitle,
        body: appBody,
        href: appHref,
        ctaLabel:
          decisionText === "approved"
            ? mode === "professional"
              ? "View profile"
              : "Open Work workspace"
            : "View application",
      };
    }
    case "job_force_cancelled": {
      const detail = reasonText ?? noteText;
      return {
        title: "Job cancelled by admin",
        body: detail
          ? `"${jobTitle}" was cancelled by an administrator: ${detail}`
          : `"${jobTitle}" was cancelled by an administrator.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    }
    case "dispute_resolved": {
      const title =
        outcomeText === "completed"
          ? "Dispute resolved — Job completed"
          : outcomeText === "cancelled"
            ? "Dispute resolved — Job cancelled"
            : "Dispute resolved";
      return {
        title,
        body: noteText
          ? `An administrator resolved the dispute for "${jobTitle}"${
              outcomeText ? ` (${outcomeText})` : ""
            }: ${noteText}`
          : `An administrator resolved the dispute for "${jobTitle}"${
              outcomeText ? ` as ${outcomeText}` : ""
            }.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: "Open job",
      };
    }
    case "account_suspension_updated": {
      const isSuspended = payload.suspended === true;
      const detail = reasonText ?? noteText;
      return {
        title: isSuspended ? "Account suspended" : "Account access restored",
        body: isSuspended
          ? detail
            ? `Your account was suspended by an administrator: ${detail}`
            : "Your account was suspended by an administrator."
          : detail
            ? `Your account suspension was lifted: ${detail}`
            : "Your account suspension was lifted and normal platform access has been restored.",
        href: mode === "professional" ? "/pro/profile" : "/dashboard/profile",
        ctaLabel: "View profile",
      };
    }
    case "report_updated": {
      const reportStatus = statusText?.toLowerCase() ?? "updated";
      const title =
        reportStatus === "reviewing"
          ? "Report under review"
          : reportStatus === "resolved"
            ? "Report resolved"
            : reportStatus === "dismissed"
              ? "Report dismissed"
              : "Report status updated";
      const subject = reasonText
        ? `Your report ("${reasonText}")`
        : "Your report";
      return {
        title,
        body: noteText
          ? `${subject} was marked ${reportStatus}: ${noteText}`
          : `${subject} status changed to ${reportStatus}.`,
        href: rawJobId
          ? mode === "professional"
            ? proJobHref
            : customerJobHref
          : null,
        ctaLabel: "Open job",
      };
    }
    case "admin_announcement": {
      const rawTitle =
        typeof payload.title === "string" && payload.title.trim().length > 0
          ? payload.title.trim()
          : "";
      const announcementTitle = rawTitle
        ? /^announcement\b/i.test(rawTitle)
          ? rawTitle
          : `Announcement: ${rawTitle}`
        : "Platform announcement";
      return {
        title: announcementTitle,
        body:
          messageText ??
          "You received a new announcement from ProLink Admin.",
        href: null,
        ctaLabel: "",
      };
    }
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
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
              {formatKarachiDateTime(item.created_at)}
            </p>
            {isUnread && onMarkRead && !formatted.href && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onMarkRead(item.id)}
                className="text-[11px] font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
              >
                Mark read
              </button>
            )}
          </div>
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
