import type { SupabaseClient } from "@supabase/supabase-js";
import { parseModeCookie } from "@/lib/preferences/cookies";

/**
 * Safely resolves the default post-login destination for a non-admin user
 * using the `prolink_mode` cookie.
 *
 * - If `prolink_mode === "work"` AND the user has an approved professional profile,
 *   returns `"/pro"`.
 * - Otherwise safely defaults to `"/dashboard"` (Customer / Hire portal).
 */
export async function resolveDefaultPortalDestination(
  supabase: SupabaseClient,
  userId: string,
  rawModeCookie: string | null | undefined
): Promise<"/pro" | "/dashboard"> {
  const preferredMode = parseModeCookie(rawModeCookie);
  if (preferredMode !== "work") {
    return "/dashboard";
  }

  const { data: proProfile } = await supabase
    .from("professional_profiles")
    .select("status")
    .eq("profile_id", userId)
    .maybeSingle();

  if (proProfile?.status === "approved") {
    return "/pro";
  }

  return "/dashboard";
}
