import { NextRequest } from "next/server";
import { proxyAdminCoreEnginePost } from "@/lib/admin/insights-proxy";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const rawDays = Number(request.nextUrl.searchParams.get("days") ?? "7");
  const safeDays = Number.isFinite(rawDays)
    ? Math.max(1, Math.min(30, Math.round(rawDays)))
    : 7;

  return proxyAdminCoreEnginePost(
    request,
    `/admin/anomalies/scan?days=${safeDays}`
  );
}
