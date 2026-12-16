"use client";

import dynamic from "next/dynamic";
import type { RouteTrackingMapProps } from "@/components/map/RouteTrackingMap";

export const DynamicRouteTrackingMap = dynamic<RouteTrackingMapProps>(
  () =>
    import("@/components/map/RouteTrackingMap").then(
      (mod) => mod.RouteTrackingMap
    ),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-80 w-full items-center justify-center rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-muted)] sm:h-96"
        aria-busy="true"
      >
        Loading route map...
      </div>
    ),
  }
);
