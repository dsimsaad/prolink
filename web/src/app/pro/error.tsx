"use client";

import { ErrorState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";

export default function ProfessionalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Could not load professional workspace"
      message={
        error.message || "An unexpected error occurred while loading this page."
      }
      onRetry={reset}
      secondaryAction={
        <ButtonLink href="/pro" variant="secondary" size="sm">
          Back to overview
        </ButtonLink>
      }
    />
  );
}
