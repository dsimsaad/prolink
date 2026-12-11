"use server";

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import {
  getSignInDestination,
  hasExplicitSignInDestination,
} from "@/utils/auth-destination";
import {
  LANG_COOKIE_NAME,
  MODE_COOKIE_NAME,
  PREFERENCE_COOKIE_MAX_AGE,
  type LanguagePreference,
  type PortalModePreference,
} from "@/lib/preferences/cookies";
import { resolveDefaultPortalDestination } from "@/lib/preferences/server-mode";
import { fetchUserAccountPreferences } from "@/lib/preferences/server-preferences";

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

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_suspended, suspended_reason")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.is_suspended) {
    await supabase.auth.signOut();
    const message = profile.suspended_reason
      ? `Your account has been suspended: ${profile.suspended_reason}`
      : "Your account has been suspended. Please contact support.";
    return {
      status: "suspended",
      message,
    };
  }

  const { preferredLanguage, preferredMode } =
    await fetchUserAccountPreferences(supabase, user);

  if (preferredLanguage) {
    cookieStore.set(LANG_COOKIE_NAME, preferredLanguage, {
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
      preferredLanguage,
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
  if (
    hasExplicitSignInDestination(requestedNext, requestedRole) &&
    requestedNext !== "/dashboard"
  ) {
    return {
      status: "ok",
      destination: getSignInDestination(requestedNext, requestedRole),
      preferredLanguage,
      preferredMode,
    };
  }

  // Default sign-in: professionals default to /pro (Work), customers default to /dashboard (Hire)
  const effectiveMode =
    preferredMode ?? cookieStore.get(MODE_COOKIE_NAME)?.value;
  const defaultDest = await resolveDefaultPortalDestination(
    supabase,
    user.id,
    effectiveMode
  );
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
    preferredLanguage,
    preferredMode: resolvedMode,
  };
}
