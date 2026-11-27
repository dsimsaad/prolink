"use client";

import dynamic from "next/dynamic";
import type { MapPickerProps } from "@/components/map/MapPicker";

export const DynamicMapPicker = dynamic<MapPickerProps>(
  () => import("@/components/map/MapPicker").then((mod) => mod.MapPicker),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-xl border border-[#DCE8E0] bg-[#F8FBF9] text-xs font-medium text-[#4E6357]">
        Loading map...
      </div>
    ),
  }
);
