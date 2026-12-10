export type LanguagePreference = "en" | "ur";
export type PortalModePreference = "hire" | "work";

export const LANG_COOKIE_NAME = "prolink_lang";
export const MODE_COOKIE_NAME = "prolink_mode";
export const PREFERENCE_COOKIE_MAX_AGE = 31536000; // 1 year

export function parseLanguageCookie(
  value: string | null | undefined
): LanguagePreference {
  return value === "ur" ? "ur" : "en";
}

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

export function readLanguageCookieClient(): LanguagePreference | null {
  const raw = readClientCookie(LANG_COOKIE_NAME);
  if (raw === "en" || raw === "ur") {
    return raw;
  }
  return null;
}

export function readModeCookieClient(): PortalModePreference | null {
  return parseModeCookie(readClientCookie(MODE_COOKIE_NAME));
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
    const key = part.trim().split("=")[0];
    return key.startsWith("sb-") && key.includes("auth-token");
  });
}
