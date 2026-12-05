export type ActivityPortal = "customer" | "professional";

export type ActivityCategory =
  | "jobs"
  | "offers"
  | "cancellations"
  | "disputes"
  | "reviews";

export type ActivityFilterKey = "all" | ActivityCategory;

export type ActivityDateRange = "7d" | "30d" | "all";

export type ActivityDateGroup = "today" | "yesterday" | "this_week" | "older";

export type ActivityKind =
  | "job_created"
  | "job_status_changed"
  | "job_completed"
  | "job_cancelled"
  | "job_disputed"
  | "dispute_resolved"
  | "offer_submitted"
  | "offer_received"
  | "offer_accepted"
  | "offer_rejected"
  | "offer_withdrawn"
  | "counter_offer"
  | "review_submitted"
  | "review_received";

export type ActivityActorRole =
  | "you"
  | "customer"
  | "professional"
  | "admin"
  | "system";

export interface ActivityHistoryItem {
  id: string;
  occurredAt: string;
  category: ActivityCategory;
  kind: ActivityKind;
  jobId: string;
  jobTitle: string;
  jobHref: string;
  categoryName: string | null;
  areaName: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  actorRole: ActivityActorRole;
  actorName: string | null;
  counterpartName: string | null;
  amountPkr: number | null;
  inspectionFeePkr: number | null;
  rating: number | null;
}

export interface ActivityHistorySummary {
  total: number;
  jobsPosted: number;
  completed: number;
  cancelled: number;
  offersCount: number;
  offersAccepted: number;
  disputesCount: number;
  reviewsCount: number;
}
