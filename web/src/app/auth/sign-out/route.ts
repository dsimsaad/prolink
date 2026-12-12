import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { LAST_ACTIVE_COOKIE_NAME } from "@/utils/supabase/session-config";
import { MODE_COOKIE_NAME } from "@/lib/preferences/cookies";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function buildLandingRedirectUrl(request: NextRequest): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const hostname = (forwardedHost || url.hostname)
    .replace(/:\d+$/, "")
    .toLowerCase();
  const isLocalHost =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1" ||
    hostname === "0.0.0.0";

  if (process.env.NODE_ENV === "development" || isLocalHost) {
    const safeOrigin = url.origin.startsWith("http://")
      ? url.origin
      : `http://${forwardedHost || url.host}`;
    return `${safeOrigin}/?signed_out=1`;
  }
  if (forwardedHost) {
    const proto = forwardedProto === "http" ? "http" : "https";
    return `${proto}://${forwardedHost}/?signed_out=1`;
  }
  return `${url.origin}/?signed_out=1`;
}

async function handleSignOutRequest(request: NextRequest) {
  const url = new URL(request.url);
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const isHttps = url.protocol === "https:" || forwardedProto === "https";
  const isFetchSignOut =
    request.method === "POST" &&
    request.headers.get("x-prolink-signout") === "fetch";

  const response = isFetchSignOut
    ? NextResponse.json({ ok: true }, { status: 200 })
    : NextResponse.redirect(buildLandingRedirectUrl(request), { status: 303 });
  response.headers.set("Cache-Control", "no-store, max-age=0");

  if (supabaseUrl && supabaseKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookieOptions: {
          path: "/",
          sameSite: "lax",
        },
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, {
                ...options,
                path: "/",
                maxAge: 0,
                expires: new Date(0),
              });
            });
          },
        },
      });
      await Promise.race([
        supabase.auth.signOut(),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {
      // Ignore remote logout errors; cookies are cleared below regardless.
    }
  }

  // Expire every Supabase auth cookie, idle-tracking cookie, and OAuth/mode cookie
  for (const cookie of request.cookies.getAll()) {
    if (
      cookie.name.startsWith("sb-") ||
      cookie.name === LAST_ACTIVE_COOKIE_NAME ||
      cookie.name === MODE_COOKIE_NAME ||
      cookie.name === "prolink_oauth_next"
    ) {
      response.cookies.set(cookie.name, "", {
        path: "/",
        maxAge: 0,
        expires: new Date(0),
        sameSite: "lax",
        secure: isHttps,
        httpOnly: cookie.name === LAST_ACTIVE_COOKIE_NAME,
      });
    }
  }

  return response;
}

export async function GET(request: NextRequest) {
  return handleSignOutRequest(request);
}

export async function POST(request: NextRequest) {
  return handleSignOutRequest(request);
}
