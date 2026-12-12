import type { GenderValue } from "@/utils/gender";
import type { ProfessionalXpEvent } from "@/lib/levels/xp";
import type { JobImageWithUrl } from "@/lib/jobs/images";
import type {
  AreaOption,
  CategoryOption,
  CustomerNotificationItem,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  JobStatus,
  JobUrgency,
  OfferStatus,
} from "@/lib/customer/types";

export type {
  AreaOption,
  CategoryOption,
  CustomerNotificationItem,
  JobEventItem,
  JobImageWithUrl,
  JobLocationInfo,
  JobReviewItem,
  JobStatus,
  JobUrgency,
  OfferStatus,
};

export interface ProfessionalBaseLocation {
  lat: number;
  lng: number;
  base_area_id: number;
  travel_minutes: number;
}

export type ProfessionalAvailability = "available" | "busy" | "offline";

export interface OpportunityJobRow {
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
  target_professional_id?: string | null;
  preferred_date?: string | null;
  is_direct_request?: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  category_name: string;
  area_name: string;
  customer_first_name: string;
  active_offer_count: number;
  my_offer: ProfessionalOfferRow | null;
  images?: JobImageWithUrl[];
}

export type CounterOfferStatus = "pending" | "accepted" | "declined";

export interface ProfessionalOfferRow {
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
  job_title: string;
  job_status: JobStatus;
  job_urgency: JobUrgency;
  category_name: string;
  area_name: string;
}

export interface ProfessionalAssignedJobRow {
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
  assigned_professional_id: string;
  expires_at: string | null;
  work_started_at: string | null;
  professional_marked_done_at: string | null;
  created_at: string;
  updated_at: string;
  category_name: string;
  area_name: string;
  customer_name: string;
  agreed_price: number | null;
  agreed_inspection_fee: number | null;
  agreed_eta_minutes: number | null;
  has_review: boolean;
  conversation_id?: string | null;
  images?: JobImageWithUrl[];
}

export interface ProfessionalReviewRow {
  id: string;
  is_anonymous: boolean;
  job_id: string | null;
  job_title: string | null;
  reviewer_id: string | null;
  reviewer_name: string;
  professional_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface WeeklyOfferBucket {
  week_start: string;
  count: number;
}

export interface ProfessionalStatsData {
  offers_sent: number;
  offers_accepted: number;
  offers_pending: number;
  offers_rejected: number;
  offers_withdrawn: number;
  jobs_active: number;
  jobs_completed: number;
  reviews_count: number;
  avg_rating: number | null;
  completed_agreed_value: number;
  weekly_offers: WeeklyOfferBucket[];
}

export interface ProfessionalProfileFullData {
  profile_id: string;
  full_name: string;
  gender: GenderValue | null;
  address: string;
  email: string;
  avatar_url?: string | null;
  phone: string;
  bio: string;
  years_experience: number;
  availability: ProfessionalAvailability;
  verified: boolean;
  status: "pending" | "approved" | "rejected" | "suspended";
  applied_at?: string | null;
  reviewed_at: string | null;
  rating_count: number;
  avg_rating?: number | null;
  avg_rating_bayes: number;
  xp: number;
  level: number;
  recent_xp_events?: ProfessionalXpEvent[];
  category_ids: number[];
  area_ids: number[];
  default_area_id?: number | null;
  base_location?: ProfessionalBaseLocation | null;
}
