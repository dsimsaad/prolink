export type LanguagePreference = "en" | "ur";
export type PortalModePreference = "hire" | "work";

export const LANG_COOKIE_NAME = "prolink_lang";
export const MODE_COOKIE_NAME = "prolink_mode";
export const PREFERENCE_COOKIE_MAX_AGE = 31536000; // 1 year

export function parseModeCookie(
  value: string | null | undefined
): PortalModePreference | null {
  if (value === "hire" || value === "work") {
    return value;
  }
  return null;
}

function readClientCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function parseLanguageCookie(
  value: string | null | undefined
): LanguagePreference | null {
  if (value === "en" || value === "ur") {
    return value;
  }
  return null;
}

export function readLanguageCookieClient(): LanguagePreference | null {
  return parseLanguageCookie(readClientCookie(LANG_COOKIE_NAME));
}

export function readStoredLanguagePreferenceClient(): LanguagePreference | null {
  const cookieLang = readLanguageCookieClient();
  if (cookieLang) {
    return cookieLang;
  }
  if (typeof window === "undefined") return null;
  try {
    return parseLanguageCookie(window.localStorage.getItem(LANG_COOKIE_NAME));
  } catch {
    return null;
  }
}

export function writeLanguageCookie(lang: LanguagePreference): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LANG_COOKIE_NAME}=${encodeURIComponent(lang)}; path=/; max-age=${PREFERENCE_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function writeModeCookie(mode: PortalModePreference): void {
  if (typeof document === "undefined") return;
  document.cookie = `${MODE_COOKIE_NAME}=${encodeURIComponent(mode)}; path=/; max-age=${PREFERENCE_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function hasSupabaseAuthCookieClient(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) return false;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    return (
      val.length > 0 &&
      key.startsWith("sb-") &&
      key.includes("auth-token")
    );
  });
}

/**
 * Clears all client-accessible Supabase auth cookies and browser storage tokens
 * before navigating to `/auth/sign-out` so no stale client session can trigger
 * a bounce back to `/dashboard` -> `/sign-in`.
 *
 * `LANG_COOKIE_NAME` (`prolink_lang`) is intentionally preserved across sign-out.
 */
export function clearClientAuthStorage(): void {
  if (typeof document !== "undefined") {
    const isHttps =
      typeof window !== "undefined" && window.location.protocol === "https:";
    for (const part of document.cookie.split(";")) {
      const key = part.trim().split("=")[0];
      if (
        key &&
        (key.startsWith("sb-") ||
          key === MODE_COOKIE_NAME ||
          key === "prolink_oauth_next")
      ) {
        document.cookie = `${key}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
        if (isHttps) {
          document.cookie = `${key}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax; Secure`;
        }
      }
    }
  }
  if (typeof window !== "undefined") {
    try {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith("sb-")) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
}
