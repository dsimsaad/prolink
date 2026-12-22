import type { JobImageMetadata, JobImageWithUrl } from "@/lib/jobs/images";

export type { JobImageMetadata, JobImageWithUrl };

export type JobStatus =
  | "Draft"
  | "Open"
  | "Offers received"
  | "Assigned"
  | "In progress"
  | "Completed"
  | "Cancelled"
  | "Expired"
  | "Disputed";

export type JobUrgency = "normal" | "urgent";

export type OfferStatus = "pending" | "accepted" | "rejected" | "withdrawn";

export type OfferSortBy = "price" | "eta" | "rating";

export interface CategoryOption {
  id: number;
  name: string;
  is_active: boolean;
}

export interface AreaOption {
  id: number;
  name: string;
  lat?: number | null;
  lng?: number | null;
}

export interface JobLocationInfo {
  lat: number;
  lng: number;
  address_note: string | null;
}

export interface CustomerJobRow {
  id: string;
  customer_id: string;
  title: string;
  description: string;
  category_id: number;
  area_id: number;
  approx_lat?: number | null;
  approx_lng?: number | null;
  budget_min: number | null;
  budget_max: number | null;
  urgency: JobUrgency;
  status: JobStatus;
  assigned_professional_id: string | null;
  target_professional_id?: string | null;
  target_professional_name?: string | null;
  preferred_date?: string | null;
  expires_at: string | null;
  work_started_at: string | null;
  professional_marked_done_at: string | null;
  created_at: string;
  updated_at: string;
  category_name: string;
  area_name: string;
  offer_count: number;
  pending_offer_count: number;
  has_review: boolean;
  conversation_id?: string | null;
  images?: JobImageWithUrl[];
}

export type CounterOfferStatus = "pending" | "accepted" | "declined";

export interface OfferWithProfessional {
  id: string;
  job_id: string;
  professional_id: string;
  price: number;
  inspection_fee: number;
  eta_minutes: number;
  message: string | null;
  status: OfferStatus;
  created_at: string;
  counter_price?: number | null;
  counter_inspection_fee?: number | null;
  counter_message?: string | null;
  counter_at?: string | null;
  counter_status?: CounterOfferStatus | null;
  professional_name: string;
  years_experience: number;
  rating_count: number;
  avg_rating?: number | null;
  avg_rating_bayes: number;
  verified: boolean;
}

export interface JobEventItem {
  id: string;
  job_id: string;
  from_status: string | null;
  to_status: string;
  actor_id: string | null;
  actor_name: string;
  note: string | null;
  at: string;
}

export interface AssignedProfessionalCardData {
  profile_id: string;
  full_name: string;
  bio: string | null;
  years_experience: number;
  rating_count: number;
  avg_rating?: number | null;
  avg_rating_bayes: number;
  phone: string | null;
}

export interface JobReviewItem {
  id: string;
  job_id: string;
  reviewer_id: string;
  professional_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface CustomerNotificationItem {
  id: string;
  user_id: string;
  type: string;
  target_role?: "customer" | "professional" | null;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export type ProfessionalSortBy =
  | "popular"
  | "rating"
  | "completed"
  | "experience"
  | "reviews"
  | "price_low"
  | "level";

export interface MarketplaceProfessional {
  profile_id: string;
  full_name: string;
  avatar_url?: string | null;
  bio: string | null;
  years_experience: number;
  availability: "available" | "busy" | "offline";
  verified: boolean;
  rating_count: number;
  avg_rating: number | null;
  avg_rating_bayes: number;
  category_ids: number[];
  category_names: string[];
  skill_tags: string[];
  area_ids: number[];
  area_names: string[];
  completed_jobs_count: number;
  xp: number;
  level: number;
  starting_price: number | null;
  popularity_score: number;
  updated_at: string;
  is_self: boolean;
}

export interface MarketplaceProfessionalReview {
  id: string;
  job_id: string;
  job_title: string | null;
  reviewer_first_name: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface MarketplaceProfessionalDetail extends MarketplaceProfessional {
  reviews: MarketplaceProfessionalReview[];
}

export interface PopularPublicJob {
  id: string;
  title: string;
  category_id: number;
  category_name: string;
  area_id: number;
  area_name: string;
  budget_min: number | null;
  budget_max: number | null;
  urgency: JobUrgency;
  status: JobStatus;
  offer_count: number;
  created_at: string;
}
