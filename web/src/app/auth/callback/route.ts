import { NextResponse } from "next/server";
import {
  extractSuspendedUntil,
  formatBanNotice,
  isAccountEffectivelySuspended,
} from "@/lib/admin/ban-durations";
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
  parseLanguageCookie,
} from "@/lib/preferences/cookies";
import { extractUserAccountPreferences } from "@/lib/preferences/server-preferences";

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
    const { data: exchangeData, error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (!exchangeError) {
      const user =
        exchangeData?.user ?? (await supabase.auth.getUser()).data.user;

      if (user) {
        const needsDefaultDest = !(hasExplicit && rawNext !== "/dashboard");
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
            const suspendedMsg = formatBanNotice(
              profile.suspended_reason,
              suspendedUntil
            );
            const suspendedRes = NextResponse.redirect(
              buildTarget(`/sign-in?error=${encodeURIComponent(suspendedMsg)}`)
            );
            suspendedRes.cookies.delete("prolink_oauth_next");
            return suspendedRes;
          }
          try {
            await supabase.rpc("clear_expired_self_suspension");
          } catch {
            // Ignore if migration 045 is not applied yet
          }
        }

        const { preferredLanguage, preferredMode } =
          extractUserAccountPreferences(profile, user);
        const browserLanguage = parseLanguageCookie(
          cookieStore.get(LANG_COOKIE_NAME)?.value
        );
        const effectiveLanguage = browserLanguage ?? preferredLanguage;

        const proStatus = proProfileRes.data?.status;
        const defaultDestination =
          proStatus === "approved" ||
          proStatus === "pending" ||
          proStatus === "rejected"
            ? "/pro"
            : "/dashboard";

        const destination =
          profile?.role === "admin"
            ? "/admin"
            : !needsDefaultDest
              ? explicitDestination
              : defaultDestination;

        const res = NextResponse.redirect(buildTarget(destination));
        res.cookies.delete("prolink_oauth_next");
        if (effectiveLanguage) {
          res.cookies.set(LANG_COOKIE_NAME, effectiveLanguage, {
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
