import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { cookies } from "next/headers";
import {
  getSignInDestination,
  hasExplicitSignInDestination,
} from "@/utils/auth-destination";
import {
  LANG_COOKIE_NAME,
  MODE_COOKIE_NAME,
  PREFERENCE_COOKIE_MAX_AGE,
} from "@/lib/preferences/cookies";
import { resolveDefaultPortalDestination } from "@/lib/preferences/server-mode";
import { fetchUserAccountPreferences } from "@/lib/preferences/server-preferences";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const cookieStore = await cookies();
  const cookieNext = cookieStore.get("prolink_oauth_next")?.value;
  const rawNext = searchParams.get("next") || cookieNext || null;
  const rawRole = searchParams.get("role");

  const hasExplicit = hasExplicitSignInDestination(rawNext, rawRole);
  const explicitDestination = getSignInDestination(rawNext, rawRole);

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const requestHostname = (forwardedHost || new URL(request.url).hostname)
    .replace(/:\d+$/, "")
    .toLowerCase();
  const isLocalHost =
    requestHostname === "localhost" ||
    requestHostname === "127.0.0.1" ||
    requestHostname === "[::1]" ||
    requestHostname === "::1" ||
    requestHostname === "0.0.0.0";
  const isLocalEnv = process.env.NODE_ENV === "development";

  function buildTarget(path: string): string {
    if (isLocalEnv || isLocalHost) {
      const safeLocalOrigin = origin.startsWith("http://")
        ? origin
        : `http://${forwardedHost || new URL(request.url).host}`;
      return `${safeLocalOrigin}${path}`;
    }
    if (forwardedHost) {
      const proto = forwardedProto === "http" ? "http" : "https";
      return `${proto}://${forwardedHost}${path}`;
    }
    return `${origin}${path}`;
  }

  if (code) {
    const supabase = createClient(cookieStore);
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (!exchangeError) {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (!userError && user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role, is_suspended, suspended_reason")
          .eq("id", user.id)
          .maybeSingle();

        if (profile?.is_suspended) {
          await supabase.auth.signOut();
          const suspendedMsg = profile.suspended_reason
            ? `Your account has been suspended: ${profile.suspended_reason}`
            : "Your account has been suspended. Please contact support.";
          const suspendedRes = NextResponse.redirect(
            buildTarget(`/sign-in?error=${encodeURIComponent(suspendedMsg)}`)
          );
          suspendedRes.cookies.delete("prolink_oauth_next");
          return suspendedRes;
        }

        const { preferredLanguage, preferredMode } =
          await fetchUserAccountPreferences(supabase, user);

        const effectiveMode =
          preferredMode ?? cookieStore.get(MODE_COOKIE_NAME)?.value;

        const destination =
          profile?.role === "admin"
            ? "/admin"
            : hasExplicit && rawNext !== "/dashboard"
              ? explicitDestination
              : await resolveDefaultPortalDestination(
                  supabase,
                  user.id,
                  effectiveMode
                );

        const res = NextResponse.redirect(buildTarget(destination));
        res.cookies.delete("prolink_oauth_next");
        if (preferredLanguage) {
          res.cookies.set(LANG_COOKIE_NAME, preferredLanguage, {
            path: "/",
            maxAge: PREFERENCE_COOKIE_MAX_AGE,
            sameSite: "lax",
          });
        }
        const resolvedCookieMode =
          destination === "/pro" || destination.startsWith("/pro/")
            ? "work"
            : preferredMode;
        if (profile?.role !== "admin" && resolvedCookieMode) {
          res.cookies.set(MODE_COOKIE_NAME, resolvedCookieMode, {
            path: "/",
            maxAge: PREFERENCE_COOKIE_MAX_AGE,
            sameSite: "lax",
          });
        }
        return res;
      }
    }
  }

  const res = NextResponse.redirect(
    buildTarget("/sign-in?error=Could+not+authenticate+user")
  );
  res.cookies.delete("prolink_oauth_next");
  return res;
}
