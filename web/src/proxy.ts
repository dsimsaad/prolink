import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@/utils/supabase/middleware";
import {
  AUTH_COOKIE_OPTIONS,
  LAST_ACTIVE_COOKIE_NAME,
  SESSION_IDLE_MAX_AGE_MS,
  SESSION_IDLE_MAX_AGE_SECONDS,
} from "@/utils/supabase/session-config";
import { MODE_COOKIE_NAME } from "@/lib/preferences/cookies";
import { resolveDefaultPortalDestination } from "@/lib/preferences/server-mode";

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

  // Allow server-side sign-out route to clear cookies and redirect to "/" directly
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

  // Protect landing page, customer dashboard, professional dashboard, and become-professional routes against role mismatches
  const isCustomerOrProPath =
    pathname === "/" ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/pro" ||
    pathname.startsWith("/pro/") ||
    pathname === "/user" ||
    pathname.startsWith("/user/") ||
    pathname === "/become-professional" ||
    pathname.startsWith("/become-professional/");

  if (isCustomerOrProPath) {
    if (hasAuthCookie && supabaseUrl && supabaseKey) {
      const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookieOptions: AUTH_COOKIE_OPTIONS,
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll() {},
        },
      });

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        const isAdmin = profile?.role === "admin";

        // Admin must only ever see the admin portal
        if (isAdmin) {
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

        // Standard logged-in user hitting the root landing page
        if (pathname === "/") {
          const url = request.nextUrl.clone();
          url.pathname = await resolveDefaultPortalDestination(
            supabase,
            user.id,
            request.cookies.get(MODE_COOKIE_NAME)?.value
          );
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
      }
    }

    if (pathname === "/") {
      return NextResponse.next();
    }
  }

  // Public UI pages that can be viewed without forced authentication
  if (
    pathname === "/sign-in" ||
    pathname === "/sign-up" ||
    pathname === "/forgot-password" ||
    pathname === "/become-professional/sign-in" ||
    pathname === "/contact" ||
    pathname === "/contact-us" ||
    pathname === "/faqs" ||
    pathname === "/faq" ||
    pathname === "/privacy-policy" ||
    pathname === "/privacy"
  ) {
    return NextResponse.next();
  }

  return await createClient(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
