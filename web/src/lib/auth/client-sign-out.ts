import {
  clearClientAuthStorage,
  LANG_COOKIE_NAME,
  readStoredLanguagePreferenceClient,
  writeLanguageCookie,
} from "@/lib/preferences/cookies";
import { clearOAuthDestination } from "@/utils/oauth-navigation";

const SIGNING_OUT_STORAGE_KEY = "prolink:signing-out";
const SIGNING_OUT_TTL_MS = 15_000;

let signingOutFlag = false;
let signOutInFlight = false;

/**
 * Marks the current browser tab as actively signing out so background
 * Realtime / XP refresh listeners and landing redirects stand down.
 */
export function markSigningOutClient(): void {
  signingOutFlag = true;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SIGNING_OUT_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage access errors
  }
}

export function clearSigningOutClient(): void {
  signingOutFlag = false;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SIGNING_OUT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function isSigningOutClient(): boolean {
  if (signingOutFlag) return true;
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(SIGNING_OUT_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp) || Date.now() - timestamp > SIGNING_OUT_TTL_MS) {
      window.sessionStorage.removeItem(SIGNING_OUT_STORAGE_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve();
      }
    );
  });
}

/**
 * Performs a clean, race-free sign-out:
 * 1. Marks signing-out state so portal listeners don't trigger /sign-in redirects.
 * 2. Calls POST /auth/sign-out (fetch) so the server revokes the session and expires
 *    all cookies (including httpOnly prolink_last_active) before navigating.
 * 3. Clears client-side Supabase cookies, localStorage tokens, and local auth state.
 * 4. Navigates directly to the landing page (`/?signed_out=1`).
 */
export async function performClientSignOut(): Promise<void> {
  if (signOutInFlight) return;
  signOutInFlight = true;

  const preservedLang = readStoredLanguagePreferenceClient();
  markSigningOutClient();
  clearOAuthDestination();

  await raceTimeout(
    fetch("/auth/sign-out", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "x-prolink-signout": "fetch",
      },
    }),
    2500
  );

  clearClientAuthStorage();

  await raceTimeout(
    import("@/utils/supabase/client").then(({ createClient }) =>
      createClient().auth.signOut({ scope: "local" })
    ),
    400
  );

  if (preservedLang) {
    writeLanguageCookie(preservedLang);
    try {
      window.localStorage.setItem(LANG_COOKIE_NAME, preservedLang);
    } catch {
      // Ignore storage write errors
    }
  }

  if (typeof window !== "undefined") {
    window.location.replace("/?signed_out=1");
  }
}
