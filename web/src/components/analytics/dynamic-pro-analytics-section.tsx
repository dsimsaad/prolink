"use client";

import dynamic from "next/dynamic";
import type { ProAnalyticsData } from "@/lib/analytics/types";
import { SkeletonPage } from "@/components/ui/skeleton";

const LazyProAnalyticsSection = dynamic(
  () =>
    import("@/components/analytics/pro-analytics-section").then(
      (m) => m.ProAnalyticsSection
    ),
  {
    ssr: false,
    loading: () => <SkeletonPage />,
  }
);

export function DynamicProAnalyticsSection({
  data,
  variant = "full",
}: {
  data: ProAnalyticsData;
  variant?: "overview" | "full";
}) {
  return <LazyProAnalyticsSection data={data} variant={variant} />;
}
