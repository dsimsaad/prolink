import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import {
  isMissingTargetRoleColumnError,
  matchesNotificationRole,
  type NotificationTargetRole,
} from "@/lib/notifications/role-filter";
import {
  isAccountEffectivelySuspended,
  stripSuspendedUntilMarker,
} from "@/lib/admin/ban-durations";
import { normalizeGender, type GenderValue } from "@/utils/gender";
import type { CustomerCompletenessProfile } from "@/utils/customer-profile";
import type {
  ProfessionalApplicationMetadata,
  ProfessionalState,
  ProfessionalStateResult,
} from "@/utils/professional";

export interface ServerViewerUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface CachedProfileRow {
  id: string;
  full_name: string;
  role: "user" | "admin";
  is_suspended: boolean;
  suspended_reason: string | null;
  suspended_until?: string | null;
  area_id: number | null;
  gender: GenderValue | null;
  address: string | null;
}

export interface CachedProProfileRow {
  profile_id: string;
  bio: string | null;
  years_experience: number | null;
  availability: "available" | "busy" | "offline";
  father_name: string | null;
  cnic: string | null;
  residential_address: string | null;
  notification_preference: "matching_only" | "all_jobs" | null;
  status: "pending" | "approved" | "rejected" | "suspended";
  verified: boolean;
  applied_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  rating_count: number;
  rating_sum: number;
  avg_rating_bayes: number;
  avatar_url: string | null;
  xp: number;
  level: number;
  hasDbXp: boolean;
}

export const getServerSupabase = cache(async () => {
  const cookieStore = await cookies();
  return createClient(cookieStore);
});

/**
 * Verifies the caller's JWT claims locally (JWKS for ES256/RS256) to avoid an Auth server RTT
 * on read-only page/layout navigations, falling back to getUser() when needed.
 */
export const getCachedUser = cache(
  async (): Promise<ServerViewerUser | null> => {
    const supabase = await getServerSupabase();

    if (typeof supabase.auth.getClaims === "function") {
      try {
        const { data, error } = await supabase.auth.getClaims();
        const claims = data?.claims;
        if (!error && claims && typeof claims.sub === "string" && claims.sub) {
          const email =
            typeof claims.email === "string" ? claims.email : undefined;
          const userMeta =
            claims.user_metadata &&
            typeof claims.user_metadata === "object" &&
            !Array.isArray(claims.user_metadata)
              ? (claims.user_metadata as Record<string, unknown>)
              : {};
          return {
            id: claims.sub,
            email,
            user_metadata: userMeta,
          };
        }
      } catch {
        // Fall through to getUser()
      }
    }

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }
    return {
      id: user.id,
      email: user.email,
      user_metadata: user.user_metadata ?? {},
    };
  }
);

/**
 * Authoritative Auth server verification — use on admin guards and sensitive actions.
 */
export const getVerifiedUser = cache(
  async (): Promise<ServerViewerUser | null> => {
    const supabase = await getServerSupabase();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }
    return {
      id: user.id,
      email: user.email,
      user_metadata: user.user_metadata ?? {},
    };
  }
);

export const getCachedProfileRow = cache(
  async (userId: string): Promise<CachedProfileRow | null> => {
    const supabase = await getServerSupabase();
    const res = await supabase
      .from("profiles")
      .select(
        "id, full_name, role, is_suspended, suspended_reason, suspended_until, area_id, gender, address"
      )
      .eq("id", userId)
      .maybeSingle();

    if (!res.error) {
      if (!res.data) return null;
      const d = res.data as Record<string, unknown>;
      const rawSuspended = Boolean(d.is_suspended);
      const suspendedReason =
        typeof d.suspended_reason === "string" ? d.suspended_reason : null;
      const suspendedUntil =
        typeof d.suspended_until === "string" ? d.suspended_until : null;
      const effectivelySuspended = isAccountEffectivelySuspended(
        rawSuspended,
        suspendedUntil,
        suspendedReason
      );
      if (rawSuspended && !effectivelySuspended) {
        void supabase.rpc("clear_expired_self_suspension");
      }
      return {
        id: String(d.id),
        full_name: String(d.full_name ?? ""),
        role: d.role === "admin" ? "admin" : "user",
        is_suspended: effectivelySuspended,
        suspended_reason: effectivelySuspended
          ? stripSuspendedUntilMarker(suspendedReason) || null
          : null,
        suspended_until: effectivelySuspended ? suspendedUntil : null,
        area_id:
          d.area_id !== null && d.area_id !== undefined
            ? Number(d.area_id)
            : null,
        gender: normalizeGender(d.gender),
        address:
          typeof d.address === "string" && d.address.trim()
            ? d.address.trim()
            : null,
      };
    }

    // Fallback when optional columns (suspended_until, gender, address) are absent in older schemas.
    const fallback = await supabase
      .from("profiles")
      .select("id, full_name, role, is_suspended, suspended_reason, area_id")
      .eq("id", userId)
      .maybeSingle();

    if (fallback.error || !fallback.data) return null;
    const d = fallback.data as Record<string, unknown>;
    const rawSuspended = Boolean(d.is_suspended);
    const suspendedReason =
      typeof d.suspended_reason === "string" ? d.suspended_reason : null;
    const effectivelySuspended = isAccountEffectivelySuspended(
      rawSuspended,
      null,
      suspendedReason
    );
    if (rawSuspended && !effectivelySuspended) {
      void supabase.rpc("clear_expired_self_suspension");
    }
    return {
      id: String(d.id),
      full_name: String(d.full_name ?? ""),
      role: d.role === "admin" ? "admin" : "user",
      is_suspended: effectivelySuspended,
      suspended_reason: effectivelySuspended
        ? stripSuspendedUntilMarker(suspendedReason) || null
        : null,
      suspended_until: null,
      area_id:
        d.area_id !== null && d.area_id !== undefined
          ? Number(d.area_id)
          : null,
      gender: null,
      address: null,
    };
  }
);

export const getCachedContactPhone = cache(
  async (userId: string): Promise<string | null> => {
    const supabase = await getServerSupabase();
    const { data, error } = await supabase
      .from("contact_details")
      .select("phone")
      .eq("profile_id", userId)
      .maybeSingle();

    if (error || typeof data?.phone !== "string") return null;
    const trimmed = data.phone.trim();
    return trimmed || null;
  }
);

function mapProProfileRow(row: Record<string, unknown>): CachedProProfileRow {
  const rawAvail = row.availability;
  const availability: "available" | "busy" | "offline" =
    rawAvail === "busy" || rawAvail === "offline" ? rawAvail : "available";
  const rawStatus = row.status;
  const status: "pending" | "approved" | "rejected" | "suspended" =
    rawStatus === "approved" ||
    rawStatus === "rejected" ||
    rawStatus === "suspended"
      ? rawStatus
      : "pending";
  const rawPref = row.notification_preference;
  const notification_preference: "matching_only" | "all_jobs" | null =
    rawPref === "all_jobs" || rawPref === "matching_only" ? rawPref : null;

  return {
    profile_id: String(row.profile_id ?? ""),
    bio: typeof row.bio === "string" ? row.bio : null,
    years_experience:
      row.years_experience !== null && row.years_experience !== undefined
        ? Number(row.years_experience)
        : null,
    availability,
    father_name: typeof row.father_name === "string" ? row.father_name : null,
    cnic: typeof row.cnic === "string" ? row.cnic : null,
    residential_address:
      typeof row.residential_address === "string"
        ? row.residential_address
        : null,
    notification_preference,
    status,
    verified: Boolean(row.verified),
    applied_at: String(row.applied_at ?? ""),
    reviewed_at: typeof row.reviewed_at === "string" ? row.reviewed_at : null,
    review_note: typeof row.review_note === "string" ? row.review_note : null,
    rating_count: Number(row.rating_count ?? 0),
    rating_sum: Number(row.rating_sum ?? 0),
    avg_rating_bayes: Number(row.avg_rating_bayes ?? 0),
    avatar_url: typeof row.avatar_url === "string" ? row.avatar_url : null,
    xp: Math.max(0, Number(row.xp ?? 0)),
    level: Math.max(1, Number(row.level ?? 1)),
    hasDbXp: row.xp !== undefined && row.xp !== null,
  };
}

export const getCachedProProfileRow = cache(
  async (userId: string): Promise<CachedProProfileRow | null> => {
    const supabase = await getServerSupabase();
    const res = await supabase
      .from("professional_profiles")
      .select(
        "profile_id, bio, years_experience, availability, father_name, cnic, residential_address, notification_preference, status, verified, applied_at, reviewed_at, review_note, rating_count, rating_sum, avg_rating_bayes, avatar_url, xp, level"
      )
      .eq("profile_id", userId)
      .maybeSingle();

    if (!res.error) {
      return res.data
        ? mapProProfileRow(res.data as Record<string, unknown>)
        : null;
    }

    const fallbackWithXp = await supabase
      .from("professional_profiles")
      .select(
        "profile_id, bio, years_experience, availability, status, verified, applied_at, reviewed_at, review_note, rating_count, rating_sum, avg_rating_bayes, xp, level"
      )
      .eq("profile_id", userId)
      .maybeSingle();

    if (!fallbackWithXp.error) {
      return fallbackWithXp.data
        ? mapProProfileRow(fallbackWithXp.data as Record<string, unknown>)
        : null;
    }

    const fallback = await supabase
      .from("professional_profiles")
      .select(
        "profile_id, bio, years_experience, availability, status, verified, applied_at, reviewed_at, review_note, rating_count, rating_sum, avg_rating_bayes"
      )
      .eq("profile_id", userId)
      .maybeSingle();

    if (fallback.error || !fallback.data) return null;
    return mapProProfileRow(fallback.data as Record<string, unknown>);
  }
);

export const getCachedProfessionalState = cache(
  async (): Promise<ProfessionalStateResult> => {
    const user = await getCachedUser();
    if (!user) {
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

    const [profileRow, proRow] = await Promise.all([
      getCachedProfileRow(user.id),
      getCachedProProfileRow(user.id),
    ]);

    const resolvedGender: GenderValue | null =
      profileRow?.gender ?? normalizeGender(user.user_metadata?.gender);

    const normalizedProfile = profileRow
      ? {
          id: profileRow.id,
          role: profileRow.role,
          full_name: profileRow.full_name,
          gender: resolvedGender,
        }
      : null;

    if (!proRow) {
      return {
        state: "none",
        reviewNote: null,
        user: { id: user.id, email: user.email, applicationMeta },
        profile: normalizedProfile,
        professionalProfile: null,
      };
    }

    const status = proRow.status as ProfessionalState;

    return {
      state: status,
      reviewNote: proRow.review_note ?? null,
      user: { id: user.id, email: user.email, applicationMeta },
      profile: normalizedProfile,
      professionalProfile: {
        bio: proRow.bio,
        years_experience: proRow.years_experience,
        availability: proRow.availability,
        father_name: proRow.father_name,
        cnic: proRow.cnic,
        residential_address: proRow.residential_address,
        notification_preference: proRow.notification_preference,
        status: proRow.status,
        verified: proRow.verified,
        applied_at: proRow.applied_at,
        reviewed_at: proRow.reviewed_at,
        review_note: proRow.review_note,
      },
    };
  }
);

export const getCachedCustomerCompleteness = cache(
  async (
    user: { id: string; user_metadata?: Record<string, unknown> }
  ): Promise<CustomerCompletenessProfile> => {
    const [profileRow, phoneNumber, proRow] = await Promise.all([
      getCachedProfileRow(user.id),
      getCachedContactPhone(user.id),
      getCachedProProfileRow(user.id),
    ]);

    const meta = user.user_metadata ?? {};
    const gender = profileRow?.gender ?? normalizeGender(meta.gender);
    const proAddress =
      typeof proRow?.residential_address === "string" &&
      proRow.residential_address.trim()
        ? proRow.residential_address.trim()
        : null;
    const metaAddress =
      typeof meta.address === "string" && meta.address.trim()
        ? meta.address.trim()
        : null;

    return {
      gender,
      phoneNumber,
      address: profileRow?.address ?? proAddress ?? metaAddress ?? null,
    };
  }
);

export const getCachedUnreadNotificationsCount = cache(
  async (
    userId: string,
    targetRole?: NotificationTargetRole
  ): Promise<number> => {
    const supabase = await getServerSupabase();
    let query = supabase
      .from("notifications")
      .select("id", { count: "estimated", head: true })
      .eq("user_id", userId)
      .is("read_at", null)
      .neq("type", "review_received")
      .neq("type", "review");

    if (targetRole) {
      query = query.eq("target_role", targetRole);
    }

    const { count, error } = await query;
    if (!error) {
      return count ?? 0;
    }

    if (targetRole && isMissingTargetRoleColumnError(error)) {
      const { data } = await supabase
        .from("notifications")
        .select("type, payload")
        .eq("user_id", userId)
        .is("read_at", null)
        .neq("type", "review_received")
        .neq("type", "review")
        .limit(200);
      return (data ?? []).filter((n) =>
        matchesNotificationRole(
          {
            type: String(n.type ?? ""),
            payload:
              n.payload && typeof n.payload === "object"
                ? (n.payload as Record<string, unknown>)
                : {},
          },
          targetRole
        )
      ).length;
    }

    return 0;
  }
);
