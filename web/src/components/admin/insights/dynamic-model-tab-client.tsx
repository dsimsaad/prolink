"use client";

import dynamic from "next/dynamic";
import type { ModelCardDto } from "@/lib/admin/types";
import { SkeletonPage } from "@/components/ui/skeleton";

const LazyModelTabClient = dynamic(
  () =>
    import("@/components/admin/insights/model-tab-client").then(
      (m) => m.ModelTabClient
    ),
  {
    ssr: false,
    loading: () => <SkeletonPage />,
  }
);

export function DynamicModelTabClient({
  initialCard,
  initialError,
}: {
  initialCard: ModelCardDto | null;
  initialError: string | null;
}) {
  return (
    <LazyModelTabClient
      initialCard={initialCard}
      initialError={initialError}
    />
  );
}
