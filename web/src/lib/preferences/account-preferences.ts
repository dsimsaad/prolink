"use client";

import {
  hasSupabaseAuthCookieClient,
  type LanguagePreference,
  type PortalModePreference,
} from "@/lib/preferences/cookies";

async function loadSupabaseIfAuthenticated() {
  if (!hasSupabaseAuthCookieClient()) return null;
  const { createClient } = await import("@/utils/supabase/client");
  return createClient();
}

/**
 * Persists language preference on the currently signed-in user's account
 * (Supabase auth user_metadata + profiles.preferred_language).
 *
 * When logged out (e.g. toggling language on the public landing page), this is
 * a no-op so an anonymous browser toggle never overwrites a user's saved account
 * preference.
 */
export async function persistAccountLanguage(
  lang: LanguagePreference
): Promise<void> {
  try {
    const supabase = await loadSupabaseIfAuthenticated();
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user;
    if (!user) return;

    const currentMetaLang = user.user_metadata?.preferred_language;
    if (currentMetaLang !== lang) {
      await supabase.auth.updateUser({
        data: { preferred_language: lang },
      });
    }

    // Best-effort sync to public.profiles (tolerates pre-030 databases).
    await supabase
      .from("profiles")
      .update({ preferred_language: lang })
      .eq("id", user.id);
  } catch {
    // Non-blocking: cookie/localStorage already updated for instant UI response.
  }
}

/**
 * Seeds preferred_language on an already-logged-in account only when it has
 * never been saved yet, without overwriting an existing account preference.
 */
export async function seedAccountLanguageIfUnset(
  lang: LanguagePreference
): Promise<void> {
  try {
    const supabase = await loadSupabaseIfAuthenticated();
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user;
    if (!user) return;

    const existing = user.user_metadata?.preferred_language;
    if (existing === "en" || existing === "ur") return;

    await supabase.auth.updateUser({
      data: { preferred_language: lang },
    });

    await supabase
      .from("profiles")
      .update({ preferred_language: lang })
      .eq("id", user.id);
  } catch {
    // Non-blocking
  }
}

/**
 * Persists the signed-in user's last active portal mode ('hire' | 'work')
 * on their account so it survives sign-out, browser switches, and devices.
 */
export async function persistAccountMode(
  mode: PortalModePreference
): Promise<void> {
  try {
    const supabase = await loadSupabaseIfAuthenticated();
    if (!supabase) return;
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user;
    if (!user) return;

    const currentMetaMode = user.user_metadata?.preferred_mode;
    if (currentMetaMode !== mode) {
      await supabase.auth.updateUser({
        data: { preferred_mode: mode },
      });
    }

    await supabase
      .from("profiles")
      .update({ preferred_mode: mode })
      .eq("id", user.id);
  } catch {
    // Non-blocking: cookie already updated.
  }
}
