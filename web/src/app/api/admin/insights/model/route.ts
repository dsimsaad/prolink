import { NextRequest } from "next/server";
import { proxyAdminInsightGet } from "@/lib/admin/insights-proxy";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  return proxyAdminInsightGet(request, "/model-info");
}
