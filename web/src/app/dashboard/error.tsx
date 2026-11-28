"use client";

import { ErrorState } from "@/components/ui/empty-state";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Unable to load this dashboard view"
      message={error.message || "An unexpected error occurred while loading your data."}
      onRetry={reset}
    />
  );
}
