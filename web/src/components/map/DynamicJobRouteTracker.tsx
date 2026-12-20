"use client";

import dynamic from "next/dynamic";
import type { JobRouteTrackerProps } from "@/components/map/JobRouteTracker";

export const DynamicJobRouteTracker = dynamic<JobRouteTrackerProps>(
  () =>
    import("@/components/map/JobRouteTracker").then(
      (mod) => mod.JobRouteTracker
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] text-xs font-medium text-[var(--muted)]">
        Loading live route tracker...
      </div>
    ),
  }
);
