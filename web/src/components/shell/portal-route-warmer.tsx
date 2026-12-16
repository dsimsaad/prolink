"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PortalId } from "@/components/shell/portal-config";

const PORTAL_WARM_ROUTES: Record<PortalId, readonly string[]> = {
  customer: [
    "/dashboard/jobs",
    "/dashboard/professionals",
    "/dashboard/messages",
    "/dashboard/jobs/new",
  ],
  professional: [
    "/pro/opportunities",
    "/pro/jobs",
    "/pro/offers",
    "/pro/messages",
  ],
  admin: [
    "/admin/applications",
    "/admin/jobs",
    "/admin/users",
    "/admin/analytics",
  ],
};

const warmedRoutes = new Set<string>();

interface NetworkInfo {
  saveData?: boolean;
  effectiveType?: string;
}

function shouldSkipBackgroundWarmup(): boolean {
  if (typeof document !== "undefined" && document.visibilityState !== "visible") {
    return true;
  }
  if (typeof navigator === "undefined") return true;
  const conn = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  if (conn?.saveData) return true;
  if (conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") {
    return true;
  }
  return false;
}

/**
 * Quietly pre-warms the most likely sibling portal routes in the background
 * after the user settles on a page, skipping Save-Data and slow 2G connections.
 */
export function PortalRouteWarmer({ portal }: { portal: PortalId }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (shouldSkipBackgroundWarmup()) return;

    const candidates = PORTAL_WARM_ROUTES[portal].filter(
      (href) => href !== pathname && !warmedRoutes.has(href)
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    let index = 0;
    let stepTimer: number | null = null;
    let idleId: number | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled || index >= candidates.length) return;
      stepTimer = window.setTimeout(() => {
        if (cancelled || shouldSkipBackgroundWarmup()) return;
        const nextHref = candidates[index];
        index += 1;

        const runWarm = () => {
          if (cancelled || shouldSkipBackgroundWarmup()) return;
          if (!warmedRoutes.has(nextHref)) {
            warmedRoutes.add(nextHref);
            router.prefetch(nextHref);
          }
          scheduleNext(600);
        };

        if (typeof window.requestIdleCallback === "function") {
          idleId = window.requestIdleCallback(runWarm, { timeout: 1500 });
        } else {
          runWarm();
        }
      }, delayMs);
    };

    scheduleNext(1800);

    return () => {
      cancelled = true;
      if (stepTimer !== null) window.clearTimeout(stepTimer);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [portal, pathname, router]);

  return null;
}
