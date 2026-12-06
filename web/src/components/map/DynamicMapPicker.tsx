"use client";

import dynamic from "next/dynamic";
import type { MapPickerProps } from "@/components/map/MapPicker";

export const DynamicMapPicker = dynamic<MapPickerProps>(
  () => import("@/components/map/MapPicker").then((mod) => mod.MapPicker),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] text-xs font-medium text-[var(--muted)]">
        Loading map...
      </div>
    ),
  }
);
