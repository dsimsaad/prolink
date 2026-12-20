"use client";

import dynamic from "next/dynamic";
import { SkeletonPage } from "@/components/ui/skeleton";

const LazySegmentsTabClient = dynamic(
  () =>
    import("@/components/admin/insights/segments-tab-client").then(
      (m) => m.SegmentsTabClient
    ),
  {
    ssr: false,
    loading: () => <SkeletonPage />,
  }
);

export function DynamicSegmentsTabClient() {
  return <LazySegmentsTabClient />;
}
