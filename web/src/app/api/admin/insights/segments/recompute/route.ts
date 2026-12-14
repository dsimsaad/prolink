import { NextRequest } from "next/server";
import { proxyAdminCoreEnginePost } from "@/lib/admin/insights-proxy";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  return proxyAdminCoreEnginePost(request, "/admin/segments/recompute");
}
