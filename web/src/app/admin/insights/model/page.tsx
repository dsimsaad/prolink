import type { ModelCardDto } from "@/lib/admin/types";
import { ModelTabClient } from "@/components/admin/insights/model-tab-client";

export default async function AdminInsightsModelPage() {
  const publicUrl = (process.env.NEXT_PUBLIC_INSIGHT_URL ?? "").trim().replace(/\/+$/, "");
  const serverUrl =
    publicUrl ||
    (process.env.INSIGHT_URL ?? "").trim().replace(/\/+$/, "") ||
    "http://localhost:8000";

  let initialCard: ModelCardDto | null = null;
  let initialError: string | null = null;

  try {
    const res = await fetch(`${serverUrl}/model-info`, {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 300 },
    });

    if (res.status === 404) {
      initialError = "Model card has not been generated yet.";
    } else if (!res.ok) {
      initialError = `Insight service returned status ${res.status}.`;
    } else {
      initialCard = (await res.json()) as ModelCardDto;
    }
  } catch (err) {
    initialError =
      err instanceof Error
        ? err.message
        : "Timed out or unable to reach the Insight service.";
  }

  return (
    <ModelTabClient
      initialCard={initialCard}
      initialError={initialError}
      insightUrl={publicUrl || serverUrl}
    />
  );
}
