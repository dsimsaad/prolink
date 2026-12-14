export const WAKING_NOTICE_DELAY_MS = 3_000;
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;
export const COLD_START_RETRY_DELAY_MS = 1_200;

export const WAKING_SERVER_MESSAGE =
  "The server is waking up. This can take up to a minute.";

export interface ColdStartFetchOptions {
  onWakingUp?: (waking: boolean) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  wakingDelayMs?: number;
  retryOnColdStart?: boolean;
}

const COLD_START_GATEWAY_STATUSES = new Set([502, 503, 504]);

function isLocalhostTarget(url: string): boolean {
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

function delayWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    const onAbort = () => {
      clearTimeout(timerId);
      reject(new DOMException("Aborted", "AbortError"));
    };

    const timerId = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Shared fetch wrapper for sleep-prone Render backends (C# API & Python Insight):
 * surfaces the "waking up" notice after 3 seconds and automatically retries once on
 * cold-start network/502/503/504 errors without blanking the UI.
 */
export async function fetchWithColdStartHandling(
  url: string,
  init: RequestInit = {},
  options: ColdStartFetchOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const wakingDelayMs = options.wakingDelayMs ?? WAKING_NOTICE_DELAY_MS;
  const isLocalTarget = isLocalhostTarget(url);
  const shouldRetry = options.retryOnColdStart ?? !isLocalTarget;

  const controller = new AbortController();
  const externalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", externalAbort, { once: true });
    }
  }

  let notifiedWaking = false;
  const notifyWaking = () => {
    if (!notifiedWaking) {
      notifiedWaking = true;
      options.onWakingUp?.(true);
    }
  };

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const wakingTimerId = setTimeout(notifyWaking, wakingDelayMs);

  try {
    const requestInit: RequestInit = {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    };

    try {
      const firstResponse = await fetch(url, requestInit);
      if (
        !shouldRetry ||
        !COLD_START_GATEWAY_STATUSES.has(firstResponse.status)
      ) {
        return firstResponse;
      }

      notifyWaking();
      await delayWithSignal(COLD_START_RETRY_DELAY_MS, controller.signal);
      return await fetch(url, requestInit);
    } catch (err) {
      if (
        !shouldRetry ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        throw err;
      }

      notifyWaking();
      await delayWithSignal(COLD_START_RETRY_DELAY_MS, controller.signal);
      return await fetch(url, requestInit);
    }
  } finally {
    clearTimeout(timeoutId);
    clearTimeout(wakingTimerId);
    options.onWakingUp?.(false);
    if (options.signal) {
      options.signal.removeEventListener("abort", externalAbort);
    }
  }
}
