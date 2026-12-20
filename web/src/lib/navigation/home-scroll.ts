"use client";

const FORCE_HOME_TOP_KEY = "prolink:force-home-top";

const AUTH_RETURN_PATHS = new Set([
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/become-professional/sign-in",
]);

export function isAuthReturnPath(pathname: string | null): boolean {
  return pathname !== null && AUTH_RETURN_PATHS.has(pathname);
}

/**
 * Scroll immediately to (0, 0), temporarily bypassing `html { scroll-behavior: smooth }`
 * so route transitions never animate or stall halfway down the page.
 */
export function forceScrollWindowToTop(): void {
  if (typeof window === "undefined") return;
  const docEl = document.documentElement;
  const prevBehavior = docEl.style.scrollBehavior;
  docEl.style.scrollBehavior = "auto";
  window.scrollTo(0, 0);
  docEl.scrollTop = 0;
  document.body.scrollTop = 0;
  docEl.style.scrollBehavior = prevBehavior;
}

/**
 * Queue a forced scroll-to-top for the next Landing Page view without
 * jumping the outgoing page before navigation commits.
 */
export function queueForceHomeScrollTop(): void {
  if (typeof window === "undefined") return;
  try {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  } catch {
    // Ignore history API restrictions
  }
  try {
    window.sessionStorage.setItem(FORCE_HOME_TOP_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

/**
 * Mark that the next Landing Page view must open at scroll position 0
 * and prevent the browser from restoring a previous scroll position.
 */
export function markForceHomeScrollTop(): void {
  queueForceHomeScrollTop();
  forceScrollWindowToTop();
}

export function consumeForceHomeScrollTop(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const flagged = window.sessionStorage.getItem(FORCE_HOME_TOP_KEY) === "1";
    if (flagged) {
      window.sessionStorage.removeItem(FORCE_HOME_TOP_KEY);
    }
    return flagged;
  } catch {
    return false;
  }
}
