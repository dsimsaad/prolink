/**
 * 1-month (30-day) sliding inactivity session configuration.
 * - Auth cookies expire 30 days after the user's last visit/refresh.
 * - Middleware tracks `prolink_last_active` and signs out + clears auth cookies
 *   if a user returns after more than 30 days of inactivity.
 */
export const SESSION_IDLE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 2,592,000s (30 days)
export const SESSION_IDLE_MAX_AGE_MS = SESSION_IDLE_MAX_AGE_SECONDS * 1000;
export const LAST_ACTIVE_COOKIE_NAME = "prolink_last_active";

export const AUTH_COOKIE_OPTIONS = {
  maxAge: SESSION_IDLE_MAX_AGE_SECONDS,
  path: "/",
  sameSite: "lax" as const,
};
