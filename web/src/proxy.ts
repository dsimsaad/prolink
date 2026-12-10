import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { refreshSession } from "@/utils/supabase/middleware";
import {
  AUTH_COOKIE_OPTIONS,
  LAST_ACTIVE_COOKIE_NAME,
  SESSION_IDLE_MAX_AGE_MS,
  SESSION_IDLE_MAX_AGE_SECONDS,
} from "@/utils/supabase/session-config";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function clearAllAuthCookies(request: NextRequest, response: NextResponse) {
  for (const cookie of request.cookies.getAll()) {
    if (
      (cookie.name.startsWith("sb-") && cookie.name.includes("auth-token")) ||
      cookie.name === LAST_ACTIVE_COOKIE_NAME
    ) {
      response.cookies.set(cookie.name, "", {
        path: "/",
        maxAge: 0,
      });
    }
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname === "/auth/sign-out") {
    return NextResponse.next();
  }

  const authCookies = request.cookies
    .getAll()
    .filter(
      (cookie) =>
        cookie.name.startsWith("sb-") && cookie.name.includes("auth-token")
    );
  const hasAuthCookie = authCookies.length > 0;

  // Enforce 1-month (30-day) inactivity logout for authenticated sessions
  if (hasAuthCookie) {
    const lastActiveRaw = request.cookies.get(LAST_ACTIVE_COOKIE_NAME)?.value;
    const lastActiveMs = lastActiveRaw ? Number(lastActiveRaw) : NaN;
    const isIdleExpired =
      Number.isFinite(lastActiveMs) &&
      Date.now() - lastActiveMs > SESSION_IDLE_MAX_AGE_MS;

    if (isIdleExpired) {
      if (supabaseUrl && supabaseKey) {
        const supabase = createServerClient(supabaseUrl, supabaseKey, {
          cookieOptions: AUTH_COOKIE_OPTIONS,
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll() {},
          },
        });
        await supabase.auth.signOut().catch(() => {});
      }

      const isProtectedRoute =
        pathname === "/dashboard" ||
        pathname.startsWith("/dashboard/") ||
        pathname === "/pro" ||
        pathname.startsWith("/pro/") ||
        pathname === "/admin" ||
        pathname.startsWith("/admin/") ||
        pathname === "/user" ||
        pathname.startsWith("/user/");

      if (isProtectedRoute) {
        const url = request.nextUrl.clone();
        url.pathname = "/sign-in";
        url.searchParams.set("reason", "session_expired");
        const redirectRes = NextResponse.redirect(url);
        clearAllAuthCookies(request, redirectRes);
        return redirectRes;
      }

      const nextRes = NextResponse.next();
      clearAllAuthCookies(request, nextRes);
      return nextRes;
    }
  }

  // Refresh session once for protected/session-aware routes
  const { response, supabase, user } = await refreshSession(request);

  const isCustomerOrProPath =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/pro" ||
    pathname.startsWith("/pro/") ||
    pathname === "/user" ||
    pathname.startsWith("/user/") ||
    pathname === "/become-professional" ||
    pathname.startsWith("/become-professional/");

  if (isCustomerOrProPath && user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "admin") {
      const url = request.nextUrl.clone();
      url.pathname = "/admin";
      const res = NextResponse.redirect(url);
      res.cookies.set(LAST_ACTIVE_COOKIE_NAME, String(Date.now()), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_IDLE_MAX_AGE_SECONDS,
      });
      return res;
    }

    if (pathname.startsWith("/pro/")) {
      const { data: proProfile } = await supabase
        .from("professional_profiles")
        .select("status")
        .eq("profile_id", user.id)
        .maybeSingle();

      if (proProfile?.status === "pending" || proProfile?.status === "rejected") {
        const url = request.nextUrl.clone();
        url.pathname = "/pro";
        url.search = "";
        return NextResponse.redirect(url);
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/pro/:path*",
    "/admin/:path*",
    "/user/:path*",
    "/onboarding/:path*",
    "/become-professional",
    "/become-professional/submitted",
    "/auth/callback",
  ],
};
