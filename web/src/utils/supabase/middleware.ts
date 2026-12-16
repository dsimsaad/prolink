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

  // Fast path: verify JWT locally via JWKS when access token is still fresh (> 5m left).
  // Falls back to network getUser() only when missing, invalid, or expiring soon.
  let user: { id: string; email?: string } | null = null;
  if (typeof supabase.auth.getClaims === "function") {
    try {
      const { data, error } = await supabase.auth.getClaims();
      const claims = data?.claims;
      const exp = typeof claims?.exp === "number" ? claims.exp : 0;
      if (
        !error &&
        claims &&
        typeof claims.sub === "string" &&
        claims.sub &&
        exp - Date.now() / 1000 > 300
      ) {
        user = {
          id: claims.sub,
          email: typeof claims.email === "string" ? claims.email : undefined,
        };
      }
    } catch {
      // Fall through to network getUser()
    }
  }

  if (!user) {
    // Refresh the session JWT when missing/expiring and extend the 30-day window
    const {
      data: { user: networkUser },
    } = await supabase.auth.getUser();
    if (networkUser) {
      user = { id: networkUser.id, email: networkUser.email };
    }
  }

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
