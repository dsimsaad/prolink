"use client";

import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { formatKarachiDateTime, formatPkr } from "@/lib/customer/format";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import type { CustomerNotificationItem } from "@/lib/customer/types";
import { cn } from "@/components/ui/cn";
import { Button, ButtonLink } from "@/components/ui/button";
import { useLanguage, type Language } from "@/lib/i18n/LanguageContext";

export function formatNotificationContent(
  item: CustomerNotificationItem,
  mode: "customer" | "professional",
  lang: Language = "en"
): {
  title: string;
  body: string;
  href: string | null;
  ctaLabel: string;
} {
  const isUr = lang === "ur";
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
        title: isUr
          ? `${senderName ?? "صارف"} کی جانب سے نیا پیغام`
          : `New message from ${senderName ?? "participant"}`,
        body: isUr
          ? "پیغام پڑھنے اور جواب دینے کے لیے گفتگو کھولیں۔"
          : "Open the conversation to read and reply.",
        href: chatHref,
        ctaLabel: isUr ? "چیٹ کھولیں" : "Open chat",
      };
    case "counter_offer":
      return {
        title: isUr ? `${jobTitle} پر جوابی پیشکش` : `Counter offer on ${jobTitle}`,
        body: isUr
          ? "صارف نے آپ کی پیشکش پر نئی قیمت تجویز کی ہے۔"
          : "The customer proposed a new price on your offer.",
        href: proOpportunityHref ?? "/pro/offers",
        ctaLabel: isUr ? "جوابی پیشکش دیکھیں" : "Review counter",
      };
    case "counter_offer_accepted":
      return {
        title: isUr
          ? `${jobTitle} پر جوابی پیشکش منظور ہو گئی`
          : `Counter offer accepted on ${jobTitle}`,
        body: isUr
          ? "پروفیشنل نے آپ کی جوابی پیشکش منظور کر لی ہے۔ اب کام تفویض ہو چکا ہے۔"
          : "The professional accepted your counter offer. The job is now assigned.",
        href: customerJobHref ?? "/dashboard/jobs",
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "counter_offer_declined":
      return {
        title: isUr
          ? `${jobTitle} پر جوابی پیشکش مسترد ہو گئی`
          : `Counter offer declined on ${jobTitle}`,
        body: isUr
          ? "پروفیشنل نے آپ کی جوابی پیشکش مسترد کر دی۔ ان کی اصل پیشکش ابھی کھلی ہے۔"
          : "The professional declined your counter offer. Their original offer remains open.",
        href: customerJobHref ?? "/dashboard/jobs",
        ctaLabel: isUr ? "پیشکشیں دیکھیں" : "View offers",
      };
    case "direct_job_request":
      return {
        title: isUr ? "براہِ راست کام کی درخواست موصول ہوئی" : "Direct job request received",
        body: isUr
          ? `ایک صارف نے آپ کو براہِ راست کام کی درخواست بھیجی ہے: "${jobTitle}"۔`
          : `A customer sent a direct job request to you: "${jobTitle}".`,
        href: mode === "professional" ? proOpportunityHref : customerJobHref,
        ctaLabel:
          mode === "professional"
            ? isUr
              ? "درخواست دیکھیں"
              : "Review request"
            : isUr
              ? "کام کھولیں"
              : "Open job",
      };
    case "new_job_match": {
      const isUrgent = payload.urgency === "urgent";
      const matchTitle = isUrgent
        ? isUr
          ? "فوری نیا موقع"
          : "Urgent new opportunity"
        : isUr
          ? "نیا موقع"
          : "New opportunity";
      let matchBody: string;
      if (isUr) {
        matchBody =
          categoryName || areaName
            ? `${areaName ? `${areaName} میں ` : ""}${categoryName ?? "کام"} کا نیا موقع: "${jobTitle}"۔`
            : `آپ کی مہارت کے مطابق نیا کام پوسٹ ہوا ہے: "${jobTitle}"۔`;
      } else if (categoryName || areaName) {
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
        ctaLabel:
          mode === "professional"
            ? isUr
              ? "موقع دیکھیں"
              : "View opportunity"
            : isUr
              ? "کام کھولیں"
              : "Open job",
      };
    }
    case "offer_received":
      return {
        title: isUr ? "نئی پیشکش موصول ہوئی" : "New offer received",
        body: isUr
          ? priceVal !== null
            ? `${professionalName ?? "ایک پروفیشنل"} نے "${jobTitle}" کے لیے ${formatPkr(priceVal)} کی پیشکش بھیجی ہے۔`
            : `آپ کو "${jobTitle}" کے لیے ${professionalName ?? "ایک پروفیشنل"} کی نئی پیشکش موصول ہوئی ہے۔`
          : priceVal !== null
            ? `${professionalName ?? "A professional"} sent a quote of ${formatPkr(priceVal)} for "${jobTitle}".`
            : `You received a new quote from ${professionalName ?? "a professional"} for "${jobTitle}".`,
        href: customerJobHref,
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "offer_accepted":
      return {
        title: isUr ? "پیشکش منظور ہو گئی" : "Offer accepted",
        body: isUr
          ? mode === "professional"
            ? `"${jobTitle}" کے لیے آپ کی پیشکش منظور ہو گئی ہے۔ اب صارف کا رابطہ دستیاب ہے۔`
            : `"${jobTitle}" کے لیے پیشکش منظور ہو گئی ہے۔ اب رابطے کی تفصیلات کام کے صفحے پر دستیاب ہیں۔`
          : mode === "professional"
            ? `Your offer for "${jobTitle}" was accepted. Customer contact details are now available.`
            : `Offer accepted for "${jobTitle}". Contact details are now available on the job page.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "offer_rejected":
      return {
        title: isUr ? "پیشکش مسترد ہو گئی" : "Offer declined",
        body: isUr
          ? `صارف نے "${jobTitle}" کے لیے کسی دوسرے ماہر کا انتخاب کیا ہے۔`
          : `The customer selected another professional for "${jobTitle}".`,
        href: mode === "professional" ? "/pro/offers?tab=rejected" : customerJobHref,
        ctaLabel:
          mode === "professional"
            ? isUr
              ? "پیشکشیں دیکھیں"
              : "View offers"
            : isUr
              ? "کام کھولیں"
              : "Open job",
      };
    case "job_started":
      return {
        title: isUr ? "کام شروع ہو گیا" : "Work started",
        body: isUr
          ? `"${jobTitle}" پر کام شروع ہو چکا ہے۔`
          : `Work has started on "${jobTitle}".`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "work_marked_done":
      return {
        title: isUr ? "کام مکمل نشان زد ہو گیا" : "Work marked as done",
        body: isUr
          ? mode === "professional"
            ? `آپ نے "${jobTitle}" کو مکمل نشان زد کیا ہے۔ صارف کی تصدیق کا انتظار ہے۔`
            : `پروفیشنل نے "${jobTitle}" کو مکمل نشان زد کیا ہے۔ مطمئن ہونے پر براہ کرم تصدیق کریں۔`
          : mode === "professional"
            ? `You marked "${jobTitle}" as done. Waiting for customer confirmation.`
            : `Your professional marked "${jobTitle}" as done. Please confirm if you are satisfied.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "job_status_changed":
      return {
        title: isUr ? "کام کی حیثیت اپڈیٹ ہوئی" : "Job status updated",
        body: isUr
          ? statusText
            ? `"${jobTitle}" کی نئی حیثیت: ${statusText}۔`
            : `"${jobTitle}" کی حیثیت اپڈیٹ ہو گئی ہے۔`
          : statusText
            ? `"${jobTitle}" moved to status: ${statusText}.`
            : `The status of "${jobTitle}" was updated.`,
        href: mode === "professional" ? proJobHref : customerJobHref,
        ctaLabel: isUr ? "کام کھولیں" : "Open job",
      };
    case "review_received": {
      const xpDeltaVal =
        typeof payload.xp_delta === "number" && payload.xp_delta !== 0
          ? payload.xp_delta
          : null;
      const xpSuffix =
        xpDeltaVal !== null
          ? ` (${xpDeltaVal > 0 ? `+${xpDeltaVal}` : xpDeltaVal} XP)`
          : "";
      return {
        title: isUr ? "صارف کا نیا ریویو موصول ہوا" : "New customer review received",
        body: isUr
          ? ratingVal !== null
            ? `آپ کو "${jobTitle}" پر ${ratingVal} اسٹار ریویو ملا ہے۔${xpSuffix}`
            : `صارف نے "${jobTitle}" پر ریویو دیا ہے۔${xpSuffix}`
          : ratingVal !== null
            ? `You received a ${ratingVal}-star review for "${jobTitle}".${xpSuffix}`
            : `A customer left a review for "${jobTitle}".${xpSuffix}`,
        href: mode === "professional" ? "/pro/reviews" : customerJobHref,
        ctaLabel:
          mode === "professional"
            ? isUr
              ? "ریویوز دیکھیں"
              : "View reviews"
            : isUr
              ? "کام کھولیں"
              : "Open job",
      };
    }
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
  const { lang, pick } = useLanguage();
  const isUnread = !item.read_at;
  const formatted = formatNotificationContent(item, mode, lang);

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
                {pick("Mark read", "پڑھا ہوا نشان زد کریں")}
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
              aria-label={pick("Unread", "غیر پڑھا")}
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
            {pick("Mark read", "پڑھا ہوا نشان زد کریں")}
          </Button>
        )}
      </div>
    </article>
  );
}
