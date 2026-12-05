import { formatKarachiDateTime, formatPkr } from "@/lib/customer/format";
import type {
  ActivityDateGroup,
  ActivityDateRange,
  ActivityHistoryItem,
  ActivityHistorySummary,
  ActivityPortal,
} from "@/lib/activity/types";

const KARACHI_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getKarachiCalendarKey(date: Date): string {
  // Returns YYYY-MM-DD in Asia/Karachi timezone
  return KARACHI_DAY_FORMATTER.format(date);
}

function getKarachiDayNumber(date: Date): number {
  const key = getKarachiCalendarKey(date);
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function getActivityDateGroup(
  iso: string,
  now: Date = new Date()
): ActivityDateGroup {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "older";
  }

  const diffDays = getKarachiDayNumber(now) - getKarachiDayNumber(parsed);
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays <= 6) return "this_week";
  return "older";
}

export function matchesDateRange(
  iso: string,
  range: ActivityDateRange,
  now: Date = new Date()
): boolean {
  if (range === "all") return true;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;

  const diffDays = getKarachiDayNumber(now) - getKarachiDayNumber(parsed);
  if (range === "7d") return diffDays <= 7;
  if (range === "30d") return diffDays <= 30;
  return true;
}

export function computeActivitySummary(
  items: ActivityHistoryItem[],
  portal: ActivityPortal
): ActivityHistorySummary {
  let jobsPosted = 0;
  let completed = 0;
  let cancelled = 0;
  let offersCount = 0;
  let offersAccepted = 0;
  let disputesCount = 0;
  let reviewsCount = 0;

  for (const item of items) {
    if (item.kind === "job_created") {
      jobsPosted += 1;
    }
    if (item.toStatus === "Completed") {
      completed += 1;
    }
    if (item.toStatus === "Cancelled") {
      cancelled += 1;
    }
    if (portal === "professional" && item.kind === "offer_submitted") {
      offersCount += 1;
    }
    if (portal === "professional" && item.kind === "offer_accepted") {
      offersAccepted += 1;
    }
    if (item.category === "disputes") {
      disputesCount += 1;
    }
    if (item.category === "reviews") {
      reviewsCount += 1;
    }
  }

  return {
    total: items.length,
    jobsPosted,
    completed,
    cancelled,
    offersCount,
    offersAccepted,
    disputesCount,
    reviewsCount,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildActivityCsv(
  items: ActivityHistoryItem[],
  resolveEventLabel: (item: ActivityHistoryItem) => string,
  resolveActorLabel: (item: ActivityHistoryItem) => string
): string {
  const headers = [
    "Date & Time (PKT)",
    "Category",
    "Activity",
    "Job Title",
    "Trade",
    "Area",
    "Status Transition",
    "Performed By",
    "Counterpart",
    "Amount (PKR)",
    "Rating",
    "Note / Details",
  ];

  const rows = items.map((item) => {
    const transition =
      item.fromStatus && item.toStatus
        ? `${item.fromStatus} -> ${item.toStatus}`
        : item.toStatus ?? "";
    const amountText =
      item.amountPkr !== null
        ? item.inspectionFeePkr
          ? `${formatPkr(item.amountPkr)} (+ ${formatPkr(item.inspectionFeePkr)} inspection)`
          : formatPkr(item.amountPkr)
        : "";

    return [
      formatKarachiDateTime(item.occurredAt),
      item.category,
      resolveEventLabel(item),
      item.jobTitle,
      item.categoryName ?? "",
      item.areaName ?? "",
      transition,
      resolveActorLabel(item),
      item.counterpartName ?? "",
      amountText,
      item.rating !== null ? `${item.rating}/5` : "",
      item.note ?? "",
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  // Prepend UTF-8 BOM so Excel opens English and Urdu characters properly
  return `\uFEFF${[headers.map(escapeCsvCell).join(","), ...rows].join("\r\n")}`;
}

export function getExportFilename(portal: ActivityPortal): string {
  const todayKey = getKarachiCalendarKey(new Date());
  return `prolink-${portal}-activity-${todayKey}.csv`;
}
