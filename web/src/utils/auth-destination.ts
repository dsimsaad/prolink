/** Returns true when the caller explicitly requested a trusted portal or deep-link route. */
export function hasExplicitSignInDestination(
  next: string | null,
  role: string | null = null
): boolean {
  if (role === "admin" || role === "professional") {
    return true;
  }
  if (!next) {
    return false;
  }
  return (
    next === "/admin" ||
    next.startsWith("/admin/") ||
    next === "/become-professional" ||
    next.startsWith("/become-professional/") ||
    next === "/pro" ||
    next.startsWith("/pro/") ||
    next === "/dashboard" ||
    next.startsWith("/dashboard/")
  );
}

/** Shared destination rules for password and OAuth sign-in. */
export function getSignInDestination(
  next: string | null,
  role: string | null = null,
  defaultDestination: "/dashboard" | "/pro" = "/dashboard"
): string {
  if (role === "admin" || next === "/admin" || next?.startsWith("/admin/")) {
    return next && next.startsWith("/admin") ? next : "/admin";
  }
  if (
    role === "professional" ||
    next === "/become-professional" ||
    next?.startsWith("/become-professional/")
  ) {
    return "/become-professional";
  }
  if (next === "/pro" || next?.startsWith("/pro/")) {
    return next;
  }
  if (next === "/dashboard" || next?.startsWith("/dashboard/")) {
    return next;
  }
  // Missing, legacy landing-page, and untrusted destinations use the resolved default portal.
  return defaultDestination;
}
