import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { normalizeGender, type GenderValue } from "@/utils/gender";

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
 * Queries only the current user's own profile and professional_profiles row (guaranteed by RLS).
 */
export async function getProfessionalState(): Promise<ProfessionalStateResult> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      state: "logged_out",
      reviewNote: null,
      user: null,
      profile: null,
      professionalProfile: null,
    };
  }

  const applicationMeta = (user.user_metadata?.professional_application ??
    undefined) as ProfessionalApplicationMetadata | undefined;

  // Fetch base user profile (role: user | admin) + gender safely
  const [{ data: profile }, { data: genderRow, error: genderColErr }, { data: proProfile }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, role, full_name")
        .eq("id", user.id)
        .single(),
      supabase
        .from("profiles")
        .select("gender")
        .eq("id", user.id)
        .maybeSingle(),
      // Fetch current user's professional profile extension (using * so it works both before and after migration 007)
      supabase
        .from("professional_profiles")
        .select("*")
        .eq("profile_id", user.id)
        .maybeSingle(),
    ]);

  const resolvedGender: GenderValue | null =
    (!genderColErr ? normalizeGender(genderRow?.gender) : null) ??
    normalizeGender(user.user_metadata?.gender);

  const normalizedProfile = profile
    ? {
        ...(profile as { id: string; role: "user" | "admin"; full_name: string }),
        gender: resolvedGender,
      }
    : null;

  if (!proProfile) {
    return {
      state: "none",
      reviewNote: null,
      user: { id: user.id, email: user.email, applicationMeta },
      profile: normalizedProfile,
      professionalProfile: null,
    };
  }

  const status = proProfile.status as
    | "pending"
    | "approved"
    | "rejected"
    | "suspended";

  return {
    state: status,
    reviewNote: proProfile.review_note ?? null,
    user: { id: user.id, email: user.email, applicationMeta },
    profile: normalizedProfile,
    professionalProfile: proProfile,
  };
}
