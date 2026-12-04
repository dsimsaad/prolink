import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  parseModeCookie,
  type LanguagePreference,
  type PortalModePreference,
} from "@/lib/preferences/cookies";

export interface UserAccountPreferences {
  preferredLanguage: LanguagePreference | null;
  preferredMode: PortalModePreference | null;
}

function parseExplicitLanguage(value: unknown): LanguagePreference | null {
  if (value === "en" || value === "ur") {
    return value;
  }
  return null;
}

function parseExplicitMode(value: unknown): PortalModePreference | null {
  return typeof value === "string" ? parseModeCookie(value) : null;
}

/**
 * Reads per-account language and portal mode preferences saved on the user's
 * account (public.profiles first, falling back to auth user_metadata so it
 * works immediately even before migration 030 is applied).
 */
export async function fetchUserAccountPreferences(
  supabase: SupabaseClient,
  user: User
): Promise<UserAccountPreferences> {
  const meta =
    (user.user_metadata as Record<string, unknown> | undefined) ?? {};
  const metaLang = parseExplicitLanguage(meta.preferred_language);
  const metaMode = parseExplicitMode(meta.preferred_mode);

  const { data, error } = await supabase
    .from("profiles")
    .select("preferred_language, preferred_mode")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) {
    return {
      preferredLanguage: metaLang,
      preferredMode: metaMode,
    };
  }

  return {
    preferredLanguage:
      parseExplicitLanguage(data.preferred_language) ?? metaLang,
    preferredMode: parseExplicitMode(data.preferred_mode) ?? metaMode,
  };
}
