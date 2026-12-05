import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  AUTH_COOKIE_OPTIONS,
  LAST_ACTIVE_COOKIE_NAME,
} from "@/utils/supabase/session-config";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function handleSignOutRequest(request: NextRequest) {
  const redirectUrl = new URL("/", request.url);
  const response = NextResponse.redirect(redirectUrl, { status: 303 });
  response.headers.set("Cache-Control", "no-store, max-age=0");

  if (supabaseUrl && supabaseKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookieOptions: AUTH_COOKIE_OPTIONS,
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, {
                ...options,
                path: "/",
              });
            });
          },
        },
      });
      await supabase.auth.signOut();
    } catch {
      // Ignore remote logout errors; cookies are cleared below regardless.
    }
  }

  // Ensure every Supabase auth cookie and the httpOnly idle-tracking cookie are expired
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

  return response;
}

export async function GET(request: NextRequest) {
  return handleSignOutRequest(request);
}

export async function POST(request: NextRequest) {
  return handleSignOutRequest(request);
}
