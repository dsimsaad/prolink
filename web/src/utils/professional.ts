import type { GenderValue } from "@/utils/gender";

export type ProfessionalState =
  | "logged_out"
  | "none"
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

export interface ProfessionalApplicationMetadata {
  father_name?: string;
  cnic?: string;
  phone_formatted?: string;
  residential_address?: string;
  skill_tags?: string[];
  notification_preference?: "matching_only" | "all_jobs";
}

export interface ProfessionalStateResult {
  state: ProfessionalState;
  reviewNote: string | null;
  user: {
    id: string;
    email?: string;
    applicationMeta?: ProfessionalApplicationMetadata;
  } | null;
  profile: {
    id: string;
    role: "user" | "admin";
    full_name: string;
    gender: GenderValue | null;
  } | null;
  professionalProfile: {
    bio: string | null;
    years_experience: number | null;
    availability?: "available" | "busy" | "offline";
    father_name?: string | null;
    cnic?: string | null;
    residential_address?: string | null;
    notification_preference?: "matching_only" | "all_jobs" | null;
    status: "pending" | "approved" | "rejected" | "suspended";
    verified: boolean;
    applied_at: string;
    reviewed_at: string | null;
    review_note: string | null;
  } | null;
}

/**
 * Server-side helper to inspect the authenticated user's professional application state.
 * Delegates to the per-request React.cache() viewer helper so layouts and pages share one lookup.
 */
export async function getProfessionalState(): Promise<ProfessionalStateResult> {
  const { getCachedProfessionalState } = await import("@/lib/auth/server-viewer");
  return getCachedProfessionalState();
}
