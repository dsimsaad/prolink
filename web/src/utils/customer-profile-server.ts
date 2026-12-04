import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerCompletenessProfile } from "@/utils/customer-profile";
import { normalizeGender } from "@/utils/gender";

/**
 * Fetches the authenticated user's shared completeness fields (`gender`, `phoneNumber`, `address`)
 * on the server, falling back safely across columns and user_metadata if migrations 028/029
 * have not yet been applied in Supabase.
 */
export async function fetchCustomerCompletenessProfile(
  supabase: SupabaseClient,
  user: { id: string; user_metadata?: Record<string, unknown> }
): Promise<CustomerCompletenessProfile> {
  const [genderRes, addressRes, contactRes, proAddrRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("gender")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("address")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("contact_details")
      .select("phone")
      .eq("profile_id", user.id)
      .maybeSingle(),
    supabase
      .from("professional_profiles")
      .select("residential_address")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);

  const meta = user.user_metadata ?? {};
  const gender =
    (!genderRes.error ? normalizeGender(genderRes.data?.gender) : null) ??
    normalizeGender(meta.gender);

  const phoneNumber =
    typeof contactRes.data?.phone === "string" && contactRes.data.phone.trim()
      ? contactRes.data.phone.trim()
      : null;

  const profileAddress =
    !addressRes.error &&
    typeof addressRes.data?.address === "string" &&
    addressRes.data.address.trim()
      ? addressRes.data.address.trim()
      : null;

  const proAddress =
    !proAddrRes.error &&
    typeof proAddrRes.data?.residential_address === "string" &&
    proAddrRes.data.residential_address.trim()
      ? proAddrRes.data.residential_address.trim()
      : null;

  const metaAddress =
    typeof meta.address === "string" && meta.address.trim()
      ? meta.address.trim()
      : null;

  return {
    gender,
    phoneNumber,
    address: profileAddress ?? proAddress ?? metaAddress ?? null,
  };
}
