"use client";

import dynamic from "next/dynamic";
import type { MarketplaceInsightsPayload } from "@/lib/insights/types";
import { SkeletonPage } from "@/components/ui/skeleton";

const LazyInsightsView = dynamic(
  () =>
    import("@/components/insights/insights-view").then((m) => m.InsightsView),
  {
    ssr: false,
    loading: () => <SkeletonPage />,
  }
);

export function DynamicInsightsView({
  payload,
}: {
  payload: MarketplaceInsightsPayload;
}) {
  return <LazyInsightsView payload={payload} />;
}
