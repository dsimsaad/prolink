import { createClient } from "@/utils/supabase/client";
import type { JobStatus, OfferStatus } from "@/lib/customer/types";
import { normalizeGender, type GenderValue } from "@/utils/gender";
import {
  fallbackDisputeProfessionalJob,
  fallbackMarkProfessionalJobDone,
  fallbackPreviewProfessionalLocation,
  fallbackSaveProfessionalLocation,
  fallbackStartProfessionalJob,
  fallbackSubmitProfessionalOffer,
  fallbackUpdateProfessionalOffer,
  fallbackUpdateUserGender,
  fallbackWithdrawProfessionalOffer,
} from "@/lib/pro/engine-fallback";

const REQUEST_TIMEOUT_MS = 60_000;
const WAKING_NOTICE_DELAY_MS = 3_500;

export class ProfessionalApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ProfessionalApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ProfessionalRequestOptions {
  onWakingUp?: (waking: boolean) => void;
}

export interface SubmitOrUpdateOfferInput {
  price: number;
  inspectionFee: number;
  etaMinutes: number;
  message?: string | null;
}

export interface ProfessionalSubmitOfferResponse {
  id: string;
  jobId: string;
  professionalId: string;
  price: number;
  inspectionFee: number;
  etaMinutes: number;
  message: string | null;
  status: OfferStatus;
  createdAt: string;
  jobPreviousStatus: JobStatus;
  jobStatus: JobStatus;
}

export interface ProfessionalOfferDto {
  id: string;
  jobId: string;
  professionalId: string;
  price: number;
  inspectionFee: number;
  etaMinutes: number;
  message: string | null;
  status: OfferStatus;
  createdAt: string;
}

export interface ProfessionalWithdrawOfferResponse {
  id: string;
  jobId: string;
  previousStatus: OfferStatus;
  status: OfferStatus;
  jobStatus: JobStatus;
  updatedAt: string;
}

export interface ProfessionalStartJobResponse {
  id: string;
  previousStatus: JobStatus;
  status: JobStatus;
  workStartedAt: string;
  updatedAt: string;
}

export interface ProfessionalMarkDoneResponse {
  id: string;
  status: JobStatus;
  professionalMarkedDoneAt: string;
  updatedAt: string;
}

export interface ProfessionalDisputeJobResponse {
  id: string;
  previousStatus: JobStatus;
  status: JobStatus;
  updatedAt: string;
}

export interface CoveredAreaDto {
  areaId: number;
  name: string;
  minutes: number;
}

export interface ProLocationCoverageResponse {
  homeArea: {
    id: number;
    name: string;
  };
  covered: CoveredAreaDto[];
  truncated: boolean;
}

function getCoreEngineBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_CORE_ENGINE_URL?.trim();
  const raw =
    configured && configured.length > 0 ? configured : "http://localhost:5080";
  return raw.replace(/\/+$/, "");
}

function toFriendlyProErrorMessage(
  status: number,
  code: string,
  fallback: string
): string {
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (code === "not_approved" || status === 403) {
    return "Only approved, non-suspended professionals can perform this action.";
  }
  if (status === 429 || code === "rate_limit_exceeded") {
    return "You are sending requests too quickly. Please wait a moment and try again.";
  }
  if (code === "own_job") {
    return "You cannot send an offer on a job you posted yourself.";
  }
  if (code === "duplicate_offer") {
    return "You have already submitted an offer for this job.";
  }
  if (code === "category_mismatch") {
    return "This job belongs to a trade category that is not listed on your professional profile. Update your skills in Profile first.";
  }
  if (code === "job_closed") {
    return "This job is no longer open for offers.";
  }
  if (code === "offer_not_pending") {
    return "Only pending offers on open jobs can be edited or withdrawn.";
  }
  if (code === "already_marked_done") {
    return "You have already marked this job as done.";
  }
  if (code === "invalid_location") {
    return fallback || "Please choose a valid location inside our service area.";
  }
  if (code === "outside_service_area") {
    return "That point is outside our current service area.";
  }
  if (code === "invalid_transition") {
    return (
      fallback ||
      "This job's status has changed. Please refresh the page and try again."
    );
  }
  if (code === "gender_required") {
    return (
      fallback ||
      "Please select your gender in your profile before bidding on jobs or starting work."
    );
  }
  return (
    fallback || "Something went wrong while communicating with the server."
  );
}

async function professionalRequest<T>(
  path: string,
  init: RequestInit = {},
  options?: ProfessionalRequestOptions
): Promise<T> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new ProfessionalApiError(
      401,
      "unauthenticated",
      "Please sign in to continue."
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const wakingTimerId = setTimeout(() => {
    options?.onWakingUp?.(true);
  }, WAKING_NOTICE_DELAY_MS);

  try {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${getCoreEngineBaseUrl()}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errObj =
        parsed && typeof parsed === "object"
          ? (parsed as { code?: string; message?: string })
          : null;
      const code = errObj?.code ?? `http_${response.status}`;
      const rawMessage =
        errObj?.message ?? `Request failed (${response.status}).`;
      throw new ProfessionalApiError(
        response.status,
        code,
        toFriendlyProErrorMessage(response.status, code, rawMessage)
      );
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof ProfessionalApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ProfessionalApiError(
        504,
        "timeout",
        "The server is waking up and took longer than 60 seconds to respond. Please try again."
      );
    }
    throw new ProfessionalApiError(
      503,
      "network_error",
      "Could not reach the ProLink API server. It may still be waking up—please try again in a few seconds."
    );
  } finally {
    clearTimeout(timeoutId);
    clearTimeout(wakingTimerId);
    options?.onWakingUp?.(false);
  }
}

export async function submitProfessionalOffer(
  jobId: string,
  input: SubmitOrUpdateOfferInput,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalSubmitOfferResponse> {
  try {
    return await professionalRequest<ProfessionalSubmitOfferResponse>(
      `/pro/jobs/${encodeURIComponent(jobId)}/offers`,
      {
        method: "POST",
        body: JSON.stringify({
          price: input.price,
          inspectionFee: input.inspectionFee,
          etaMinutes: input.etaMinutes,
          message: input.message?.trim() || null,
        }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackSubmitProfessionalOffer(jobId, input);
    }
    throw err;
  }
}

function shouldUseFallback(err: unknown): boolean {
  if (err instanceof ProfessionalApiError) {
    return (
      err.status === 503 ||
      err.status === 504 ||
      err.status === 500 ||
      (err.status === 404 && err.code === "http_404") ||
      err.code === "network_error" ||
      err.code === "timeout"
    );
  }
  return true;
}

export async function updateProfessionalOffer(
  offerId: string,
  input: SubmitOrUpdateOfferInput,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalOfferDto> {
  try {
    return await professionalRequest<ProfessionalOfferDto>(
      `/pro/offers/${encodeURIComponent(offerId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          price: input.price,
          inspectionFee: input.inspectionFee,
          etaMinutes: input.etaMinutes,
          message: input.message?.trim() || null,
        }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackUpdateProfessionalOffer(offerId, input);
    }
    throw err;
  }
}

export async function withdrawProfessionalOffer(
  offerId: string,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalWithdrawOfferResponse> {
  try {
    return await professionalRequest<ProfessionalWithdrawOfferResponse>(
      `/pro/offers/${encodeURIComponent(offerId)}/withdraw`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackWithdrawProfessionalOffer(offerId);
    }
    throw err;
  }
}

export async function startProfessionalJob(
  jobId: string,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalStartJobResponse> {
  try {
    return await professionalRequest<ProfessionalStartJobResponse>(
      `/pro/jobs/${encodeURIComponent(jobId)}/start`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackStartProfessionalJob(jobId);
    }
    throw err;
  }
}

export async function markProfessionalJobDone(
  jobId: string,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalMarkDoneResponse> {
  try {
    return await professionalRequest<ProfessionalMarkDoneResponse>(
      `/pro/jobs/${encodeURIComponent(jobId)}/mark-done`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackMarkProfessionalJobDone(jobId);
    }
    throw err;
  }
}

export async function disputeProfessionalJob(
  jobId: string,
  reason: string,
  options?: ProfessionalRequestOptions
): Promise<ProfessionalDisputeJobResponse> {
  try {
    return await professionalRequest<ProfessionalDisputeJobResponse>(
      `/pro/jobs/${encodeURIComponent(jobId)}/dispute`,
      {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackDisputeProfessionalJob(jobId, reason);
    }
    throw err;
  }
}

export async function previewProfessionalLocation(
  input: { lat: number; lng: number; travelMinutes: number },
  options?: ProfessionalRequestOptions
): Promise<ProLocationCoverageResponse> {
  try {
    return await professionalRequest<ProLocationCoverageResponse>(
      "/pro/location/preview",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackPreviewProfessionalLocation(input);
    }
    throw err;
  }
}

export async function saveProfessionalLocation(
  input: { lat: number; lng: number; travelMinutes: number },
  options?: ProfessionalRequestOptions
): Promise<ProLocationCoverageResponse> {
  try {
    return await professionalRequest<ProLocationCoverageResponse>(
      "/pro/location",
      {
        method: "PUT",
        body: JSON.stringify(input),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackSaveProfessionalLocation(input);
    }
    throw err;
  }
}

export async function getOpportunityTravelHints(
  jobIds: string[]
): Promise<Record<string, number>> {
  const unique = Array.from(new Set(jobIds)).slice(0, 50);
  if (unique.length === 0) {
    return {};
  }

  try {
    const query = encodeURIComponent(unique.join(","));
    const res = await professionalRequest<Record<string, unknown>>(
      `/pro/opportunities/travel-hints?jobIds=${query}`,
      { method: "GET" }
    );
    const out: Record<string, number> = {};
    if (res && typeof res === "object") {
      for (const [k, v] of Object.entries(res)) {
        if (typeof v === "number" && Number.isFinite(v)) {
          out[k] = v;
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function respondToCounterOffer(
  offerId: string,
  accept: boolean
): Promise<{ accepted: boolean; job_id: string }> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("pro_respond_counter_offer", {
    p_offer_id: offerId,
    p_accept: accept,
  });
  if (error) {
    throw new Error(error.message || "Could not respond to counter offer.");
  }
  const parsed = (data ?? {}) as { accepted?: boolean; job_id?: string };
  return {
    accepted: Boolean(parsed.accepted),
    job_id: String(parsed.job_id ?? ""),
  };
}

export async function cancelProfessionalJob(
  jobId: string,
  reason: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc("pro_cancel_job", {
    p_job_id: jobId,
    p_reason: reason.trim(),
  });
  if (error) {
    throw new Error(error.message || "Could not cancel this job.");
  }
}

export async function updateUserGender(
  gender: GenderValue,
  options?: ProfessionalRequestOptions
): Promise<{ gender: GenderValue }> {
  const normalized = normalizeGender(gender);
  if (!normalized) {
    throw new ProfessionalApiError(
      400,
      "validation_error",
      "Please select a valid gender option."
    );
  }

  try {
    const res = await professionalRequest<{ gender: string }>(
      "/profile/gender",
      {
        method: "PUT",
        body: JSON.stringify({ gender: normalized }),
      },
      options
    );
    // Keep Supabase auth user_metadata synced as well for graceful fallback reads
    const supabase = createClient();
    await supabase.auth.updateUser({ data: { gender: normalized } });
    return { gender: normalizeGender(res?.gender) ?? normalized };
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackUpdateUserGender(normalized);
    }
    throw err;
  }
}
