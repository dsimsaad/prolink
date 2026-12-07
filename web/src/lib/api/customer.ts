import { createClient } from "@/utils/supabase/client";
import type { JobStatus, JobUrgency } from "@/lib/customer/types";
import type { JobImageMetadata } from "@/lib/jobs/images";
import {
  fallbackAcceptJobOffer,
  fallbackCancelCustomerJob,
  fallbackCompleteCustomerJob,
  fallbackCreateCustomerJob,
  fallbackCreateJobReview,
  fallbackDeleteCustomerJob,
  fallbackDisputeCustomerJob,
  fallbackPublishCustomerJob,
  fallbackSuggestJobCategory,
  fallbackUpdateDraftJob,
} from "@/lib/customer/engine-fallback";

const REQUEST_TIMEOUT_MS = 60_000;
const WAKING_NOTICE_DELAY_MS = 3_500;

export class CustomerApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly missingFields?: string[];

  constructor(
    status: number,
    code: string,
    message: string,
    missingFields?: string[]
  ) {
    super(message);
    this.name = "CustomerApiError";
    this.status = status;
    this.code = code;
    this.missingFields = missingFields;
  }
}

export interface CustomerRequestOptions {
  onWakingUp?: (waking: boolean) => void;
}

export interface JobLocationPayload {
  lat: number;
  lng: number;
  addressNote: string | null;
}

export interface CreateOrUpdateJobInput {
  title: string;
  description: string;
  categoryId: number;
  areaId: number;
  budgetMin: number | null;
  budgetMax: number | null;
  urgency: JobUrgency;
  publish?: boolean;
  location?: JobLocationPayload | null;
  targetProfessionalId?: string | null;
  preferredDate?: string | null;
  images?: JobImageMetadata[];
}

export interface CustomerJobMutationResponse {
  id: string;
  customerId: string;
  title: string;
  description: string;
  categoryId: number;
  areaId: number;
  areaName?: string | null;
  approxLat?: number | null;
  approxLng?: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  urgency: JobUrgency;
  status: JobStatus;
  assignedProfessionalId: string | null;
  targetProfessionalId?: string | null;
  preferredDate?: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  matchedProfessionals?: number | null;
  images?: JobImageMetadata[];
}

export interface PublishJobResponse {
  id: string;
  previousStatus: JobStatus;
  status: JobStatus;
  expiresAt: string | null;
  matchedProfessionals: number;
  updatedAt: string;
}

export interface JobStatusChangeResponse {
  id: string;
  previousStatus: JobStatus;
  status: JobStatus;
  updatedAt: string;
}

export interface AcceptOfferResponse {
  jobId: string;
  previousStatus: JobStatus;
  status: JobStatus;
  acceptedOfferId: string;
  assignedProfessionalId: string;
  conversationId: string;
  updatedAt: string;
}

export interface CreateReviewResponse {
  id: string;
  jobId: string;
  reviewerId: string;
  professionalId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface CategorySuggestionResponse {
  suggestedCategoryId: number | null;
  suggestedCategoryName: string | null;
  confidence: number;
}

function getCoreEngineBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_CORE_ENGINE_URL?.trim();
  const raw = configured && configured.length > 0 ? configured : "http://localhost:5080";
  return raw.replace(/\/+$/, "");
}

function toFriendlyErrorMessage(status: number, code: string, fallback: string): string {
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    return "Your account is currently restricted from performing this action.";
  }
  if (status === 429 || code === "rate_limit_exceeded") {
    return "You are sending requests too quickly. Please wait a moment and try again.";
  }
  if (code === "duplicate_review") {
    return "You have already submitted a review for this job.";
  }
  if (code === "offer_not_pending") {
    return "This offer is no longer available to accept. Please refresh the page.";
  }
  if (code === "invalid_location") {
    return fallback || "Please check your map pin and address note.";
  }
  if (code === "outside_service_area") {
    return "That point is outside our current service area.";
  }
  if (code === "PROFILE_INCOMPLETE") {
    return (
      fallback ||
      "Please complete your profile (gender, phone number, and address) before posting a job or hiring."
    );
  }
  if (code === "invalid_transition") {
    return fallback || "This job's status has changed. Please refresh the page and try again.";
  }
  return fallback || "Something went wrong while communicating with the server.";
}

async function customerRequest<T>(
  path: string,
  init: RequestInit = {},
  options?: CustomerRequestOptions
): Promise<T> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const accessToken = session?.access_token;
  if (!accessToken) {
    throw new CustomerApiError(401, "unauthenticated", "Please sign in to continue.");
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
          ? (parsed as {
              code?: string;
              message?: string;
              missingFields?: unknown;
            })
          : null;
      const code = errObj?.code ?? `http_${response.status}`;
      const rawMessage = errObj?.message ?? `Request failed (${response.status}).`;
      const missingFields = Array.isArray(errObj?.missingFields)
        ? errObj.missingFields.map((f) => String(f))
        : undefined;
      throw new CustomerApiError(
        response.status,
        code,
        toFriendlyErrorMessage(response.status, code, rawMessage),
        missingFields
      );
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof CustomerApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new CustomerApiError(
        504,
        "timeout",
        "The server is waking up and took longer than 60 seconds to respond. Please try again."
      );
    }
    throw new CustomerApiError(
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

function shouldUseFallback(err: unknown): boolean {
  if (err instanceof CustomerApiError) {
    return (
      err.status === 503 ||
      err.status === 504 ||
      err.status === 500 ||
      err.code === "network_error"
    );
  }
  return true;
}

export async function createCustomerJob(
  input: CreateOrUpdateJobInput,
  options?: CustomerRequestOptions
): Promise<CustomerJobMutationResponse> {
  const payload: Record<string, unknown> = {
    title: input.title,
    description: input.description,
    categoryId: input.categoryId,
    areaId: input.areaId,
    budgetMin: input.budgetMin,
    budgetMax: input.budgetMax,
    urgency: input.urgency,
    publish: Boolean(input.publish),
  };
  if (input.location !== undefined) {
    payload.location = input.location;
  }
  if (input.targetProfessionalId) {
    payload.targetProfessionalId = input.targetProfessionalId;
  }
  if (input.preferredDate) {
    payload.preferredDate = input.preferredDate;
  }
  if (input.images !== undefined) {
    payload.images = input.images;
  }

  try {
    return await customerRequest<CustomerJobMutationResponse>(
      "/jobs",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackCreateCustomerJob(input);
    }
    throw err;
  }
}

export async function updateDraftJob(
  jobId: string,
  input: Omit<CreateOrUpdateJobInput, "publish">,
  options?: CustomerRequestOptions
): Promise<CustomerJobMutationResponse> {
  const payload: Record<string, unknown> = {
    title: input.title,
    description: input.description,
    categoryId: input.categoryId,
    areaId: input.areaId,
    budgetMin: input.budgetMin,
    budgetMax: input.budgetMax,
    urgency: input.urgency,
  };
  if (input.location !== undefined) {
    payload.location = input.location;
  }
  if (input.targetProfessionalId) {
    payload.targetProfessionalId = input.targetProfessionalId;
  }
  if (input.preferredDate) {
    payload.preferredDate = input.preferredDate;
  }
  if (input.images !== undefined) {
    payload.images = input.images;
  }

  try {
    return await customerRequest<CustomerJobMutationResponse>(
      `/jobs/${encodeURIComponent(jobId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackUpdateDraftJob(jobId, input);
    }
    throw err;
  }
}

export async function publishCustomerJob(
  jobId: string,
  options?: CustomerRequestOptions
): Promise<PublishJobResponse> {
  try {
    return await customerRequest<PublishJobResponse>(
      `/jobs/${encodeURIComponent(jobId)}/publish`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackPublishCustomerJob(jobId);
    }
    throw err;
  }
}

export async function cancelCustomerJob(
  jobId: string,
  reason?: string,
  options?: CustomerRequestOptions
): Promise<JobStatusChangeResponse> {
  try {
    return await customerRequest<JobStatusChangeResponse>(
      `/jobs/${encodeURIComponent(jobId)}/cancel`,
      {
        method: "POST",
        body: JSON.stringify({ reason: reason?.trim() || null }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackCancelCustomerJob(jobId, reason);
    }
    throw err;
  }
}

export async function deleteCustomerJob(
  jobId: string,
  options?: CustomerRequestOptions
): Promise<{ id: string; deleted: boolean }> {
  try {
    return await customerRequest<{ id: string; deleted: boolean }>(
      `/jobs/${encodeURIComponent(jobId)}`,
      { method: "DELETE" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackDeleteCustomerJob(jobId);
    }
    throw err;
  }
}

export async function acceptJobOffer(
  jobId: string,
  offerId: string,
  options?: CustomerRequestOptions
): Promise<AcceptOfferResponse> {
  try {
    return await customerRequest<AcceptOfferResponse>(
      `/jobs/${encodeURIComponent(jobId)}/offers/${encodeURIComponent(offerId)}/accept`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackAcceptJobOffer(jobId, offerId);
    }
    throw err;
  }
}

export async function completeCustomerJob(
  jobId: string,
  options?: CustomerRequestOptions
): Promise<JobStatusChangeResponse> {
  try {
    return await customerRequest<JobStatusChangeResponse>(
      `/jobs/${encodeURIComponent(jobId)}/complete`,
      { method: "POST" },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackCompleteCustomerJob(jobId);
    }
    throw err;
  }
}

export async function disputeCustomerJob(
  jobId: string,
  reason: string,
  options?: CustomerRequestOptions
): Promise<JobStatusChangeResponse> {
  try {
    return await customerRequest<JobStatusChangeResponse>(
      `/jobs/${encodeURIComponent(jobId)}/dispute`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackDisputeCustomerJob(jobId, reason);
    }
    throw err;
  }
}

export async function createJobReview(
  jobId: string,
  rating: number,
  comment?: string,
  options?: CustomerRequestOptions
): Promise<CreateReviewResponse> {
  try {
    return await customerRequest<CreateReviewResponse>(
      `/jobs/${encodeURIComponent(jobId)}/review`,
      {
        method: "POST",
        body: JSON.stringify({
          rating,
          comment: comment?.trim() || null,
        }),
      },
      options
    );
  } catch (err) {
    if (shouldUseFallback(err)) {
      return await fallbackCreateJobReview(jobId, rating, comment);
    }
    throw err;
  }
}

export async function suggestJobCategory(
  text: string
): Promise<CategorySuggestionResponse> {
  const trimmed = text.trim();
  if (trimmed.length < 10) {
    return {
      suggestedCategoryId: null,
      suggestedCategoryName: null,
      confidence: 0,
    };
  }

  try {
    return await customerRequest<CategorySuggestionResponse>(
      `/jobs/suggest-category?text=${encodeURIComponent(trimmed)}`,
      { method: "GET" }
    );
  } catch {
    return await fallbackSuggestJobCategory(trimmed);
  }
}

export async function getCustomerJobOfferTravelHints(
  jobId: string
): Promise<Record<string, number>> {
  try {
    const res = await customerRequest<Record<string, unknown>>(
      `/jobs/${encodeURIComponent(jobId)}/offers/travel-hints`,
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

export async function sendCustomerCounterOffer(input: {
  offerId: string;
  counterPrice: number;
  counterInspectionFee?: number | null;
  counterMessage?: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc("customer_counter_offer", {
    p_offer_id: input.offerId,
    p_counter_price: input.counterPrice,
    p_counter_inspection_fee: input.counterInspectionFee ?? null,
    p_counter_message: input.counterMessage?.trim() || null,
  });
  if (error) {
    throw new Error(error.message || "Could not send counter offer.");
  }
}
