import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

const PROXY_DEADLINE_MS = 55_000;
const RETRY_DELAYS_MS = [2_000, 4_000] as const;
const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function requireAdminContext(request: NextRequest): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; response: NextResponse }
> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { code: "unauthorized", message: "Authentication required." },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.is_suspended || profile.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { code: "forbidden", message: "Administrator access required." },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headerAuth = request.headers.get("authorization");
  const headerToken =
    headerAuth && headerAuth.toLowerCase().startsWith("bearer ")
      ? headerAuth.slice(7).trim()
      : "";

  const accessToken = session?.access_token || headerToken;
  if (!accessToken) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          code: "unauthorized",
          message: "Session expired or invalid token. Please sign in again.",
        },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { ok: true, accessToken };
}

function resolveCoreEngineBaseUrl(): string {
  const configured =
    process.env.API_URL?.trim() ||
    process.env.CORE_ENGINE_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_CORE_ENGINE_URL?.trim();
  const raw =
    configured && configured.length > 0 ? configured : "http://localhost:5080";
  return raw.replace(/\/+$/, "");
}

export function resolveInsightServiceBaseUrl(): string {
  const configured =
    process.env.INSIGHT_URL?.trim() ||
    process.env.NEXT_PUBLIC_INSIGHT_URL?.trim() ||
    process.env.INSIGHT_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_INSIGHT_API_URL?.trim();
  const raw =
    configured && configured.length > 0 ? configured : "http://localhost:8000";
  return raw.replace(/\/+$/, "");
}

async function forwardWithColdStartRetry(
  url: string,
  init: RequestInit,
  unavailableCode: string,
  unavailableMessage: string
): Promise<NextResponse> {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), PROXY_DEADLINE_MS);

  try {
    let lastResponse: Response | null = null;
    const maxRetries = isLocalhostUrl(url) ? 0 : RETRY_DELAYS_MS.length;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const res = await fetch(url, {
          ...init,
          signal: controller.signal,
          cache: "no-store",
        });

        if (
          !TRANSIENT_GATEWAY_STATUSES.has(res.status) ||
          attempt === maxRetries
        ) {
          lastResponse = res;
          break;
        }
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          attempt === maxRetries
        ) {
          return NextResponse.json(
            { code: unavailableCode, message: unavailableMessage },
            { status: 503, headers: NO_STORE_HEADERS }
          );
        }
      }

      const backoffMs = RETRY_DELAYS_MS[attempt];
      if (backoffMs) {
        await delay(backoffMs, controller.signal);
      }
    }

    if (!lastResponse) {
      return NextResponse.json(
        { code: unavailableCode, message: unavailableMessage },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const headers = new Headers(NO_STORE_HEADERS);
    const retryAfter = lastResponse.headers.get("Retry-After");
    if (retryAfter) {
      headers.set("Retry-After", retryAfter);
    }

    const rawText = await lastResponse.text();
    if (!rawText) {
      return NextResponse.json(
        lastResponse.ok
          ? {}
          : {
              code: unavailableCode,
              message: `Upstream returned status ${lastResponse.status}.`,
            },
        { status: lastResponse.status, headers }
      );
    }

    try {
      const parsed = JSON.parse(rawText) as unknown;
      return NextResponse.json(parsed, {
        status: lastResponse.status,
        headers,
      });
    } catch {
      return NextResponse.json(
        {
          code: lastResponse.ok ? "invalid_response" : unavailableCode,
          message: rawText.slice(0, 300),
        },
        { status: lastResponse.ok ? 502 : lastResponse.status, headers }
      );
    }
  } catch {
    return NextResponse.json(
      { code: unavailableCode, message: unavailableMessage },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  } finally {
    clearTimeout(deadline);
  }
}

export async function proxyAdminCoreEnginePost(
  request: NextRequest,
  upstreamPath: string
): Promise<NextResponse> {
  const auth = await requireAdminContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  const baseUrl = resolveCoreEngineBaseUrl();
  if (process.env.VERCEL === "1" && isLocalhostUrl(baseUrl)) {
    return NextResponse.json(
      {
        code: "api_url_not_configured",
        message:
          "Core Engine API URL (API_URL or NEXT_PUBLIC_API_URL) is not configured in this deployment.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  return forwardWithColdStartRetry(
    `${baseUrl}${upstreamPath}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
    },
    "engine_unavailable",
    "Could not reach the C# Core Engine API. Ensure the backend service is running or waking up."
  );
}

export async function proxyAdminInsightGet(
  request: NextRequest,
  upstreamPath: string
): Promise<NextResponse> {
  const auth = await requireAdminContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  const baseUrl = resolveInsightServiceBaseUrl();
  if (process.env.VERCEL === "1" && isLocalhostUrl(baseUrl)) {
    return NextResponse.json(
      {
        code: "insight_url_not_configured",
        message:
          "Insight service URL (INSIGHT_URL or NEXT_PUBLIC_INSIGHT_URL) is not configured in this deployment.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  return forwardWithColdStartRetry(
    `${baseUrl}${upstreamPath}`,
    { method: "GET" },
    "insight_unavailable",
    "Unable to reach the Insight service. Ensure the service is running or waking up."
  );
}
