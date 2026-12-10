import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerCompletenessProfile } from "@/utils/customer-profile";

/**
 * Fetches the authenticated user's shared completeness fields (`gender`, `phoneNumber`, `address`)
 * on the server via the per-request React.cache() helper.
 */
export async function fetchCustomerCompletenessProfile(
  _supabase: SupabaseClient,
  user: { id: string; user_metadata?: Record<string, unknown> }
): Promise<CustomerCompletenessProfile> {
  const { getCachedCustomerCompleteness } = await import("@/lib/auth/server-viewer");
  return getCachedCustomerCompleteness(user);
}
