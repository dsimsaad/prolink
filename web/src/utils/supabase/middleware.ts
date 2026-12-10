import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_OPTIONS,
  LAST_ACTIVE_COOKIE_NAME,
  SESSION_IDLE_MAX_AGE_SECONDS,
} from "@/utils/supabase/session-config";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const refreshSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, {
            ...options,
            maxAge: options?.maxAge === 0 ? 0 : AUTH_COOKIE_OPTIONS.maxAge,
          })
        );
      },
    },
  });

  // Refresh the session JWT and extend the 30-day sliding inactivity window
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    supabaseResponse.cookies.set(LAST_ACTIVE_COOKIE_NAME, String(Date.now()), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_IDLE_MAX_AGE_SECONDS,
    });
  }

  return { response: supabaseResponse, supabase, user };
};

export const createClient = async (request: NextRequest) => {
  const { response } = await refreshSession(request);
  return response;
};
