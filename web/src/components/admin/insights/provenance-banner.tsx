"use client";

import { InlineAlert } from "@/components/ui/inline-alert";

export function isSyntheticProvenance(
  source: string | null | undefined,
  syntheticFlag?: boolean
): boolean {
  if (syntheticFlag === true) return true;
  const clean = (source ?? "").trim().toLowerCase();
  return (
    clean === "synthetic" ||
    clean === "demo" ||
    clean === "synthetic_injected" ||
    clean === "mixed"
  );
}

export function ProvenanceBanner({
  source,
  synthetic,
  detail,
}: {
  source: string | null | undefined;
  synthetic?: boolean;
  detail?: string;
}) {
  const showSynthetic = isSyntheticProvenance(source, synthetic);
  if (showSynthetic) {
    return (
      <InlineAlert tone="warning" role="status" title={`Data source: ${source ?? "synthetic"}`}>
        Based on synthetic demo data. Do not treat these numbers as real-world results.
        {detail ? ` ${detail}` : ""}
      </InlineAlert>
    );
  }

  return (
    <InlineAlert tone="info" role="status" title={`Data source: ${source || "live"}`}>
      {detail ?? "Computed from non-personal marketplace records."}
    </InlineAlert>
  );
}
