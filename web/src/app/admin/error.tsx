"use client";

import { ErrorState } from "@/components/ui/empty-state";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Unable to load admin view"
      message={
        error.message || "An unexpected error occurred while loading this page."
      }
      onRetry={reset}
      showWakingHint
    />
  );
}
