import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Safely resolves the default post-login destination for a non-admin user.
 *
 * - If the user has a professional profile (`approved`, `pending`, or `rejected`),
 *   their Professional (Work) portal (`"/pro"`) opens by default.
 * - Otherwise safely defaults to `"/dashboard"` (Customer / Hire portal).
 */
export async function resolveDefaultPortalDestination(
  supabase: SupabaseClient,
  userId: string,
  _rawModeCookie?: string | null | undefined
): Promise<"/pro" | "/dashboard"> {
  void _rawModeCookie;

  const { data: proProfile } = await supabase
    .from("professional_profiles")
    .select("status")
    .eq("profile_id", userId)
    .maybeSingle();

  if (
    proProfile?.status === "approved" ||
    proProfile?.status === "pending" ||
    proProfile?.status === "rejected"
  ) {
    return "/pro";
  }

  return "/dashboard";
}
