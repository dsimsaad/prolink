"use server";

import { cookies } from "next/headers";
import {
  extractSuspendedUntil,
  formatBanNotice,
  isAccountEffectivelySuspended,
} from "@/lib/admin/ban-durations";
import { createClient } from "@/utils/supabase/server";
import {
  getSignInDestination,
  hasExplicitSignInDestination,
} from "@/utils/auth-destination";
import {
  LANG_COOKIE_NAME,
  MODE_COOKIE_NAME,
  PREFERENCE_COOKIE_MAX_AGE,
  parseLanguageCookie,
  type LanguagePreference,
  type PortalModePreference,
} from "@/lib/preferences/cookies";
import { extractUserAccountPreferences } from "@/lib/preferences/server-preferences";

export type PostLoginCheckResult =
  | { status: "suspended"; message: string }
  | {
      status: "ok";
      destination: string;
      preferredLanguage: LanguagePreference | null;
      preferredMode: PortalModePreference | null;
    };

// Server-side post-login verification.
// Checks profiles.is_suspended, profiles.role, and restores the user's saved
// account language and portal mode preferences before redirecting.
export async function resolvePostLoginAction(
  requestedNext: string | null,
  requestedRole: string | null = null
): Promise<PostLoginCheckResult> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      status: "ok",
      destination: getSignInDestination(requestedNext, requestedRole),
      preferredLanguage: null,
      preferredMode: null,
    };
  }

  const needsDefaultDest = !(
    hasExplicitSignInDestination(requestedNext, requestedRole) &&
    requestedNext !== "/dashboard"
  );

  const [initialProfileRes, proProfileRes] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "role, is_suspended, suspended_reason, suspended_until, preferred_language, preferred_mode"
      )
      .eq("id", user.id)
      .maybeSingle(),
    needsDefaultDest
      ? supabase
          .from("professional_profiles")
          .select("status")
          .eq("profile_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  let profile: {
    role?: string | null;
    is_suspended?: boolean | null;
    suspended_reason?: string | null;
    suspended_until?: string | null;
    preferred_language?: unknown;
    preferred_mode?: unknown;
  } | null = initialProfileRes.data;

  if (initialProfileRes.error?.code === "42703") {
    const fallbackProfileRes = await supabase
      .from("profiles")
      .select("role, is_suspended, suspended_reason")
      .eq("id", user.id)
      .maybeSingle();
    profile = fallbackProfileRes.data;
  }

  if (profile?.is_suspended) {
    const suspendedUntil = extractSuspendedUntil(
      profile.suspended_until,
      profile.suspended_reason
    );
    if (
      isAccountEffectivelySuspended(
        profile.is_suspended,
        suspendedUntil,
        profile.suspended_reason
      )
    ) {
      await supabase.auth.signOut();
      return {
        status: "suspended",
        message: formatBanNotice(profile.suspended_reason, suspendedUntil),
      };
    }
    try {
      await supabase.rpc("clear_expired_self_suspension");
    } catch {
      // Ignore if migration 045 is not applied yet
    }
  }

  const { preferredLanguage, preferredMode } = extractUserAccountPreferences(
    profile,
    user
  );
  const browserLanguage = parseLanguageCookie(
    cookieStore.get(LANG_COOKIE_NAME)?.value
  );
  const effectiveLanguage = browserLanguage ?? preferredLanguage;

  if (effectiveLanguage) {
    cookieStore.set(LANG_COOKIE_NAME, effectiveLanguage, {
      path: "/",
      maxAge: PREFERENCE_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
  }

  // Never redirect Admin users away from the Admin portal
  if (profile?.role === "admin") {
    return {
      status: "ok",
      destination: "/admin",
      preferredLanguage: effectiveLanguage,
      preferredMode: null,
    };
  }

  if (preferredMode) {
    cookieStore.set(MODE_COOKIE_NAME, preferredMode, {
      path: "/",
      maxAge: PREFERENCE_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
  }

  // Respect explicit deep links (e.g. /dashboard/jobs/new or /pro/offers),
  // but treat a generic /dashboard destination as default so professionals still land on /pro.
  if (!needsDefaultDest) {
    return {
      status: "ok",
      destination: getSignInDestination(requestedNext, requestedRole),
      preferredLanguage: effectiveLanguage,
      preferredMode,
    };
  }

  // Default sign-in: professionals default to /pro (Work), customers default to /dashboard (Hire)
  const proStatus = proProfileRes.data?.status;
  const defaultDest =
    proStatus === "approved" ||
    proStatus === "pending" ||
    proStatus === "rejected"
      ? "/pro"
      : "/dashboard";
  const resolvedMode: PortalModePreference | null =
    defaultDest === "/pro" ? "work" : preferredMode;

  if (resolvedMode) {
    cookieStore.set(MODE_COOKIE_NAME, resolvedMode, {
      path: "/",
      maxAge: PREFERENCE_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
  }

  return {
    status: "ok",
    destination: defaultDest,
    preferredLanguage: effectiveLanguage,
    preferredMode: resolvedMode,
  };
}
